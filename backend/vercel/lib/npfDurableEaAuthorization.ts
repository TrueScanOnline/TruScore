/**
 * Durable NPF contribution authorisation (Instruction 004 C7).
 *
 * Issued only while the eligible contributor is authenticated. Grants permission
 * to process ONE exact reviewed contribution — not a general credential.
 * Does not mint anonymous contributors or bypass MVP policy.
 */

import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import type { Pool } from 'pg';
import { hashContributorId } from './npfSubmissionContext';

export const NPF_DURABLE_AUTH_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_durable_ea_authorizations (
  authorization_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  contributor_id_hash TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  canonical_gtin TEXT NOT NULL,
  evidence_fingerprint TEXT NOT NULL,
  permitted_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  permitted_operation TEXT NOT NULL,
  authority_env TEXT NOT NULL,
  backend_origin TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ,
  last_admission_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_durable_auth_receipt
  ON rveel_npf_durable_ea_authorizations (receipt_id, contributor_id_hash);
ALTER TABLE rveel_npf_durable_ea_authorizations
  ADD COLUMN IF NOT EXISTS reviewed_units_fingerprint TEXT;
ALTER TABLE rveel_npf_durable_ea_authorizations
  ADD COLUMN IF NOT EXISTS contributor_id TEXT;
`;

export type NpfDurableEaAuthorization = {
  authorizationId: string;
  tokenHash: string;
  contributorIdHash: string;
  /** Original verified contributor identity for worker redeem — not an EA credential. */
  contributorId: string | null;
  receiptId: string;
  canonicalGtin: string;
  evidenceFingerprint: string;
  permittedDomains: string[];
  permittedOperation: string;
  authorityEnv: string;
  backendOrigin: string;
  expiresAt: Date;
  revokedAt: Date | null;
  consumedAt: Date | null;
  lastAdmissionKey: string | null;
};

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function safeEqualHex(left: string, right: string): boolean {
  return (
    /^[a-f0-9]{64}$/.test(left) &&
    /^[a-f0-9]{64}$/.test(right) &&
    timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'))
  );
}

export async function ensureNpfDurableEaAuthSchema(db: Pick<Pool, 'query'>): Promise<void> {
  await db.query(NPF_DURABLE_AUTH_DDL);
}

/**
 * Issue while contributorAuthenticated === true. Returns plaintext token once.
 */
export async function issueNpfDurableEaAuthorization(
  pool: Pool,
  input: {
    contributorAuthenticated: true;
    contributorId: string;
    receiptId: string;
    canonicalGtin: string;
    evidenceFingerprint: string;
    permittedDomains: string[];
    permittedOperation: 'submit_reviewed_units';
    authorityEnv: string;
    backendOrigin: string;
    /** Default 7 days — pipeline must not require 15-minute live device. */
    ttlMs?: number;
    now?: Date;
  }
): Promise<{ authorizationId: string; token: string; expiresAt: Date }> {
  if (input.contributorAuthenticated !== true) throw new Error('npf_durable_auth_unauthenticated');
  if (
    !input.contributorId.trim() ||
    !/^pir_[a-f0-9]{24}$/.test(input.receiptId) ||
    !/^\d{8,14}$/.test(input.canonicalGtin) ||
    !/^[a-f0-9]{64}$/.test(input.evidenceFingerprint) ||
    !input.permittedDomains.length
  ) {
    throw new Error('npf_durable_auth_invalid');
  }
  const now = input.now ?? new Date();
  const ttlMs = input.ttlMs ?? 7 * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs);
  const authorizationId = `npfa_${randomBytes(12).toString('hex')}`;
  const token = randomBytes(32).toString('base64url');
  await ensureNpfDurableEaAuthSchema(pool);
  const contributorIdHash = hashContributorId(input.contributorId);
  await pool.query(
    `INSERT INTO rveel_npf_durable_ea_authorizations (
       authorization_id, token_hash, contributor_id_hash, contributor_id, receipt_id, canonical_gtin,
       evidence_fingerprint, permitted_domains, permitted_operation, authority_env,
       backend_origin, expires_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)`,
    [
      authorizationId,
      hash(`npf-durable-ea:${token}`),
      contributorIdHash,
      input.contributorId.trim(),
      input.receiptId,
      input.canonicalGtin,
      input.evidenceFingerprint,
      JSON.stringify(input.permittedDomains),
      input.permittedOperation,
      input.authorityEnv,
      input.backendOrigin,
      expiresAt.toISOString(),
    ]
  );
  return { authorizationId, token, expiresAt };
}

export async function revokeNpfDurableEaAuthorization(
  pool: Pool,
  authorizationId: string,
  now = new Date()
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE rveel_npf_durable_ea_authorizations
        SET revoked_at = $2
      WHERE authorization_id = $1 AND revoked_at IS NULL AND consumed_at IS NULL`,
    [authorizationId, now.toISOString()]
  );
  return result.rowCount === 1;
}

/**
 * Verify binding without consuming. Used before EA submit.
 */
export async function verifyNpfDurableEaAuthorization(
  pool: Pool,
  input: {
    token: string;
    contributorId: string;
    receiptId: string;
    canonicalGtin: string;
    evidenceFingerprint: string;
    authorityEnv: string;
    backendOrigin: string;
    now?: Date;
  }
): Promise<NpfDurableEaAuthorization | null> {
  await ensureNpfDurableEaAuthSchema(pool);
  const tokenHash = hash(`npf-durable-ea:${input.token}`);
  const { rows } = await pool.query(
    `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE token_hash = $1`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) return null;
  const now = input.now ?? new Date();
  if (row.revoked_at || new Date(row.expires_at).getTime() <= now.getTime()) return null;
  const mapped = mapAuth(row);
  if (
    !safeEqualHex(mapped.contributorIdHash, hashContributorId(input.contributorId)) ||
    mapped.receiptId !== input.receiptId ||
    mapped.canonicalGtin !== input.canonicalGtin ||
    mapped.evidenceFingerprint !== input.evidenceFingerprint ||
    mapped.authorityEnv !== input.authorityEnv ||
    mapped.backendOrigin !== input.backendOrigin
  ) {
    return null;
  }
  return mapped;
}

/**
 * Worker lookup — no client token required after device disconnect.
 * Matches original contributor hash + exact receipt/GTIN/fingerprint/env.
 */
export async function findActiveNpfDurableEaAuthorizationForReceipt(
  pool: Pool,
  input: {
    receiptId: string;
    contributorIdHash: string;
    canonicalGtin: string;
    evidenceFingerprint: string;
    authorityEnv: string;
    backendOrigin: string;
    includeConsumed?: boolean;
    now?: Date;
  }
): Promise<NpfDurableEaAuthorization | null> {
  await ensureNpfDurableEaAuthSchema(pool);
  const now = input.now ?? new Date();
  const { rows } = await pool.query(
    `SELECT * FROM rveel_npf_durable_ea_authorizations
      WHERE receipt_id = $1
        AND contributor_id_hash = $2
        AND canonical_gtin = $3
        AND evidence_fingerprint = $4
        AND authority_env = $5
        AND backend_origin = $6
        AND revoked_at IS NULL
        AND expires_at > $7
        AND ($8::boolean OR consumed_at IS NULL)
      ORDER BY created_at DESC
      LIMIT 1`,
    [
      input.receiptId,
      input.contributorIdHash,
      input.canonicalGtin,
      input.evidenceFingerprint,
      input.authorityEnv,
      input.backendOrigin,
      now.toISOString(),
      Boolean(input.includeConsumed),
    ]
  );
  return rows[0] ? mapAuth(rows[0]) : null;
}

/**
 * Mark consumed only after successful EA admission (idempotent via admissionKey).
 * Failed admissions must NOT call this — so the auth remains redeemable.
 */
export async function markNpfDurableEaAuthorizationConsumed(
  pool: Pool,
  input: { authorizationId: string; admissionKey: string; now?: Date }
): Promise<boolean> {
  const now = input.now ?? new Date();
  const result = await pool.query(
    `UPDATE rveel_npf_durable_ea_authorizations
        SET consumed_at = COALESCE(consumed_at, $3),
            last_admission_key = COALESCE(last_admission_key, $2)
      WHERE authorization_id = $1
        AND revoked_at IS NULL
        AND expires_at > $3
        AND (consumed_at IS NULL OR last_admission_key = $2)`,
    [input.authorizationId, input.admissionKey, now.toISOString()]
  );
  return result.rowCount === 1;
}

function mapAuth(row: any): NpfDurableEaAuthorization {
  return {
    authorizationId: row.authorization_id,
    tokenHash: row.token_hash,
    contributorIdHash: row.contributor_id_hash,
    contributorId: typeof row.contributor_id === 'string' ? row.contributor_id : null,
    receiptId: row.receipt_id,
    canonicalGtin: row.canonical_gtin,
    evidenceFingerprint: row.evidence_fingerprint,
    permittedDomains: Array.isArray(row.permitted_domains) ? row.permitted_domains : [],
    permittedOperation: row.permitted_operation,
    authorityEnv: row.authority_env,
    backendOrigin: row.backend_origin,
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    consumedAt: row.consumed_at ? new Date(row.consumed_at) : null,
    lastAdmissionKey: row.last_admission_key || null,
  };
}
