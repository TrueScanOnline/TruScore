/**
 * Segregated Postgres storage for native product-intake candidates.
 * Never writes evidence_responses, canonical products, or EA tables.
 */

import type { Pool, PoolClient } from 'pg';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

export type IntakeStatus =
  | 'received'
  | 'under_review'
  | 'needs_more_information'
  | 'accepted_candidate'
  | 'rejected'
  | 'published';

export type IntakeLifecycleStatus =
  | 'pending_evidence'
  | 'received'
  | 'processing'
  | 'more_info'
  | 'delayed'
  | 'available'
  | 'complete'
  | 'rejected';

export type IntakeRecord = {
  receiptId: string;
  receiptTokenHash: string;
  /** Capability secret for status reads / idempotent replay. Never a public URL. */
  receiptToken: string;
  receiptTokenCiphertext: string | null;
  barcode: string;
  productName: string | null;
  brand: string | null;
  brandUnknown: boolean;
  ingredientsText: string | null;
  nutritionText: string | null;
  originsText: string | null;
  claimsText: string | null;
  certificationsText: string | null;
  photoMeta: unknown;
  /** Legacy front copy; all image kinds live in the NPF evidence table. */
  photoBytes: Buffer | null;
  status: IntakeStatus;
  idempotencyKey: string;
  payloadFingerprint: string | null;
  submissionId: string | null;
  contributorIdHash: string | null;
  authorityEnv: string | null;
  lifecycleStatus: IntakeLifecycleStatus;
  /** Legacy diagnostic only. IP is never replay authorization. */
  clientKey: string | null;
  receivedAt: Date;
};

const DDL = `
CREATE TABLE IF NOT EXISTS rveel_product_intake_candidates (
  receipt_id TEXT PRIMARY KEY,
  receipt_token_hash TEXT NOT NULL,
  receipt_token TEXT NOT NULL DEFAULT '',
  receipt_token_ciphertext TEXT,
  barcode TEXT NOT NULL,
  product_name TEXT,
  brand TEXT,
  brand_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  ingredients_text TEXT,
  nutrition_text TEXT,
  origins_text TEXT,
  claims_text TEXT,
  certifications_text TEXT,
  photo_meta JSONB NOT NULL DEFAULT '[]'::jsonb,
  photo_bytes BYTEA,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  client_key TEXT,
  payload_fingerprint TEXT,
  submission_id TEXT,
  contributor_id_hash TEXT,
  authority_env TEXT,
  lifecycle_status TEXT NOT NULL DEFAULT 'received',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_barcode ON rveel_product_intake_candidates (barcode);
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_received ON rveel_product_intake_candidates (received_at DESC);
`;

const MIGRATION_DDL = `
ALTER TABLE rveel_product_intake_candidates ADD COLUMN IF NOT EXISTS payload_fingerprint TEXT;
ALTER TABLE rveel_product_intake_candidates ADD COLUMN IF NOT EXISTS submission_id TEXT;
ALTER TABLE rveel_product_intake_candidates ADD COLUMN IF NOT EXISTS contributor_id_hash TEXT;
ALTER TABLE rveel_product_intake_candidates ADD COLUMN IF NOT EXISTS authority_env TEXT;
ALTER TABLE rveel_product_intake_candidates ADD COLUMN IF NOT EXISTS receipt_token_ciphertext TEXT;
ALTER TABLE rveel_product_intake_candidates
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'received';
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_submission
  ON rveel_product_intake_candidates (submission_id);
`;

const RATE_DDL = `
CREATE TABLE IF NOT EXISTS rveel_product_intake_rate (
  client_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0
);
`;

export function hashReceiptToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newReceiptPair(): {
  receiptId: string;
  receiptToken: string;
  receiptTokenHash: string;
} {
  const receiptId = `pir_${randomBytes(12).toString('hex')}`;
  const receiptToken = randomBytes(24).toString('base64url');
  return { receiptId, receiptToken, receiptTokenHash: hashReceiptToken(receiptToken) };
}

function receiptTokenKek(raw = process.env.NPF_RECEIPT_TOKEN_KEK): Buffer {
  const secret = String(raw || '').trim();
  if (secret.length < 32) throw new Error('npf_receipt_token_kek_unconfigured');
  return createHash('sha256').update(`npf-receipt-token-kek:v1:${secret}`).digest();
}

export function encryptReceiptToken(token: string, rawKek?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', receiptTokenKek(rawKek), iv);
  const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join(
    '.'
  );
}

export function decryptReceiptToken(value: string, rawKek?: string): string {
  const [version, ivText, tagText, ciphertextText] = value.split('.');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText) {
    throw new Error('npf_receipt_token_ciphertext_invalid');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    receiptTokenKek(rawKek),
    Buffer.from(ivText, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export async function ensureProductIntakeSchema(pool: Pool): Promise<void> {
  await pool.query(DDL);
  await pool.query(MIGRATION_DDL);
  await pool.query(RATE_DDL);
}

export async function checkIntakeRateLimit(
  pool: Pool,
  clientKey: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<boolean> {
  const now = new Date();
  const { rows } = await pool.query(
    `SELECT window_start, hit_count FROM rveel_product_intake_rate WHERE client_key = $1`,
    [clientKey]
  );
  if (!rows[0]) {
    await pool.query(
      `INSERT INTO rveel_product_intake_rate (client_key, window_start, hit_count) VALUES ($1, $2, 1)
       ON CONFLICT (client_key) DO UPDATE SET window_start = EXCLUDED.window_start, hit_count = 1`,
      [clientKey, now.toISOString()]
    );
    return true;
  }
  const start = new Date(rows[0].window_start);
  if (now.getTime() - start.getTime() > windowMs) {
    await pool.query(
      `UPDATE rveel_product_intake_rate SET window_start = $2, hit_count = 1 WHERE client_key = $1`,
      [clientKey, now.toISOString()]
    );
    return true;
  }
  if (Number(rows[0].hit_count) >= limit) return false;
  await pool.query(
    `UPDATE rveel_product_intake_rate SET hit_count = hit_count + 1 WHERE client_key = $1`,
    [clientKey]
  );
  return true;
}

type IntakeQuery = Pick<Pool | PoolClient, 'query'>;

export async function findByIdempotency(
  pool: IntakeQuery,
  idempotencyKey: string
): Promise<IntakeRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, receipt_token_hash, receipt_token, receipt_token_ciphertext,
            barcode, product_name, brand, brand_unknown,
            ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
            photo_meta, photo_bytes, status, idempotency_key, client_key,
            payload_fingerprint, submission_id, contributor_id_hash, authority_env,
            lifecycle_status, received_at
     FROM rveel_product_intake_candidates WHERE idempotency_key = $1`,
    [idempotencyKey]
  );
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function insertIntakeCandidate(
  pool: IntakeQuery,
  record: Omit<IntakeRecord, 'receivedAt'> & { clientKey: string | null }
): Promise<IntakeRecord> {
  const { rows } = await pool.query(
    `INSERT INTO rveel_product_intake_candidates (
      receipt_id, receipt_token_hash, receipt_token, receipt_token_ciphertext,
      barcode, product_name, brand, brand_unknown,
      ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
      photo_meta, photo_bytes, status, idempotency_key, client_key,
      payload_fingerprint, submission_id, contributor_id_hash, authority_env, lifecycle_status
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22,$23
    )
    RETURNING receipt_id, receipt_token_hash, receipt_token, receipt_token_ciphertext,
              barcode, product_name, brand, brand_unknown,
              ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
              photo_meta, photo_bytes, status, idempotency_key, client_key,
              payload_fingerprint, submission_id, contributor_id_hash, authority_env,
              lifecycle_status, received_at`,
    [
      record.receiptId,
      record.receiptTokenHash,
      record.receiptToken,
      record.receiptTokenCiphertext,
      record.barcode,
      record.productName,
      record.brand,
      record.brandUnknown,
      record.ingredientsText,
      record.nutritionText,
      record.originsText,
      record.claimsText,
      record.certificationsText,
      JSON.stringify(record.photoMeta ?? []),
      record.photoBytes,
      record.status,
      record.idempotencyKey,
      record.clientKey,
      record.payloadFingerprint,
      record.submissionId,
      record.contributorIdHash,
      record.authorityEnv,
      record.lifecycleStatus,
    ]
  );
  return mapRow(rows[0]);
}

export async function getIntakeByReceipt(
  pool: IntakeQuery,
  receiptId: string,
  receiptToken: string
): Promise<IntakeRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, receipt_token_hash, receipt_token, receipt_token_ciphertext,
            barcode, product_name, brand, brand_unknown,
            ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
            photo_meta, photo_bytes, status, idempotency_key, client_key,
            payload_fingerprint, submission_id, contributor_id_hash, authority_env,
            lifecycle_status, received_at
     FROM rveel_product_intake_candidates WHERE receipt_id = $1`,
    [receiptId]
  );
  if (!rows[0]) return null;
  const hash = hashReceiptToken(receiptToken);
  if (rows[0].receipt_token_hash !== hash) return null;
  return mapRow(rows[0]);
}

export async function getIntakeByReceiptForReview(
  pool: IntakeQuery,
  receiptId: string
): Promise<IntakeRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, receipt_token_hash, receipt_token, receipt_token_ciphertext,
            barcode, product_name, brand, brand_unknown,
            ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
            photo_meta, photo_bytes, status, idempotency_key, client_key,
            payload_fingerprint, submission_id, contributor_id_hash, authority_env,
            lifecycle_status, received_at
       FROM rveel_product_intake_candidates
      WHERE receipt_id = $1`,
    [receiptId]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function updateIntakeLifecycle(
  pool: IntakeQuery,
  receiptId: string,
  lifecycleStatus: IntakeLifecycleStatus,
  status: IntakeStatus = 'received'
): Promise<void> {
  await pool.query(
    `UPDATE rveel_product_intake_candidates
        SET lifecycle_status = $2, status = $3, updated_at = NOW()
      WHERE receipt_id = $1`,
    [receiptId, lifecycleStatus, status]
  );
}

function mapRow(row: any): IntakeRecord {
  const ciphertext =
    typeof row.receipt_token_ciphertext === 'string' && row.receipt_token_ciphertext
      ? row.receipt_token_ciphertext
      : null;
  let receiptToken = typeof row.receipt_token === 'string' ? row.receipt_token : '';
  if (!receiptToken && ciphertext) {
    receiptToken = decryptReceiptToken(ciphertext);
  }
  return {
    receiptId: row.receipt_id,
    receiptTokenHash: row.receipt_token_hash,
    receiptToken,
    receiptTokenCiphertext: ciphertext,
    barcode: row.barcode,
    productName: row.product_name,
    brand: row.brand,
    brandUnknown: row.brand_unknown === true,
    ingredientsText: row.ingredients_text,
    nutritionText: row.nutrition_text,
    originsText: row.origins_text,
    claimsText: row.claims_text,
    certificationsText: row.certifications_text,
    photoMeta: row.photo_meta,
    photoBytes: row.photo_bytes ?? null,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    payloadFingerprint:
      typeof row.payload_fingerprint === 'string' ? row.payload_fingerprint : null,
    submissionId: typeof row.submission_id === 'string' ? row.submission_id : null,
    contributorIdHash: typeof row.contributor_id_hash === 'string' ? row.contributor_id_hash : null,
    authorityEnv: typeof row.authority_env === 'string' ? row.authority_env : null,
    lifecycleStatus: typeof row.lifecycle_status === 'string' ? row.lifecycle_status : 'received',
    clientKey: typeof row.client_key === 'string' ? row.client_key : null,
    receivedAt: new Date(row.received_at),
  };
}
