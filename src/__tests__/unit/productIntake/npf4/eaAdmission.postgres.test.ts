/** @jest-environment node */

/**
 * Real Postgres EA admission + durable auth consumption (Instruction 006).
 */

import { createHash, randomBytes } from 'crypto';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../../../../../backend/vercel/lib/npfDurableEaAuthorization';
import { performNpfGovernedEaAdmission } from '../../../../../backend/vercel/lib/npfEaGovernedAdmission';
import { hashContributorId } from '../../../../../backend/vercel/lib/npfSubmissionContext';

const connectionString =
  process.env.DATABASE_URL_NPF4_TEST?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  '';
const postgresDescribe = connectionString ? describe : describe.skip;

if (!connectionString) {
  console.warn('[npf4-ea-admission-skipped] DATABASE_URL_NPF4_TEST / DATABASE_URL required');
}

postgresDescribe('NPF governed EA admission (real Postgres)', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
    max: 4,
  });

  const previousMvp = process.env.RVEEL_MVP_PRESELECTED_ONLY;
  const previousAuthEnv = process.env.RVEEL_EVIDENCE_AUTHORITY_ENV;

  beforeAll(async () => {
    process.env.RVEEL_MVP_PRESELECTED_ONLY = '0';
    process.env.RVEEL_EVIDENCE_AUTHORITY_ENV = 'uat';
    await ensureNpfDurableEaAuthSchema(pool);
  });

  afterAll(async () => {
    if (previousMvp === undefined) delete process.env.RVEEL_MVP_PRESELECTED_ONLY;
    else process.env.RVEEL_MVP_PRESELECTED_ONLY = previousMvp;
    if (previousAuthEnv === undefined) delete process.env.RVEEL_EVIDENCE_AUTHORITY_ENV;
    else process.env.RVEEL_EVIDENCE_AUTHORITY_ENV = previousAuthEnv;
    await pool.end();
  });

  it('admits reviewed ingredients/nutrition and verifies independent snapshot', async () => {
    const contributorId = `npf_test_contributor_${randomBytes(8).toString('hex')}`;
    const barcode = `94${String(Date.now()).slice(-11)}`;
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:fixture`).digest('hex');
    const issued = await issueNpfDurableEaAuthorization(pool, {
      contributorAuthenticated: true,
      contributorId,
      receiptId,
      canonicalGtin: barcode,
      evidenceFingerprint: fingerprint,
      permittedDomains: [
        'ingredients_nutrition',
        'origins',
        'packet_claims',
        'certifications',
      ],
      permittedOperation: 'submit_reviewed_units',
      authorityEnv: 'uat',
      backendOrigin: 'https://truscoreapi-npf4-uat.vercel.app',
    });
    expect(issued.authorizationId).toMatch(/^npfa_/);
    expect(hashContributorId(contributorId)).toHaveLength(64);

    const { rows } = await pool.query(
      `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
      [issued.authorizationId]
    );
    const auth = {
      authorizationId: rows[0].authorization_id,
      tokenHash: rows[0].token_hash,
      contributorIdHash: rows[0].contributor_id_hash,
      contributorId: rows[0].contributor_id,
      receiptId: rows[0].receipt_id,
      canonicalGtin: rows[0].canonical_gtin,
      evidenceFingerprint: rows[0].evidence_fingerprint,
      permittedDomains: rows[0].permitted_domains,
      permittedOperation: rows[0].permitted_operation,
      authorityEnv: rows[0].authority_env,
      backendOrigin: rows[0].backend_origin,
      expiresAt: new Date(rows[0].expires_at),
      revokedAt: null,
      consumedAt: null,
      lastAdmissionKey: null,
    };

    const admissionKey = `npf-ea:test:${issued.authorizationId}:${fingerprint}`;
    const result = await performNpfGovernedEaAdmission({
      pool,
      contributorId,
      auth,
      candidate: {
        receiptId,
        barcode,
        payloadFingerprint: fingerprint,
        ingredientsText: 'Oats, sugar, salt',
        nutritionText: 'Basis: per_100g\nenergy-kcal: 380 kcal\nfat: 7 g\nsugars: 12 g\nsalt: 0.2 g',
      },
      admissionKey,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.snapshotVerified).toBe(true);
    expect(result.admissionSeqs.length).toBeGreaterThan(0);
  }, 60000);

  it('does not treat failed admission as success', async () => {
    const contributorId = `npf_test_contributor_${randomBytes(8).toString('hex')}`;
    const barcode = `94${String(Date.now()).slice(-11)}`;
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:bad`).digest('hex');
    const issued = await issueNpfDurableEaAuthorization(pool, {
      contributorAuthenticated: true,
      contributorId,
      receiptId,
      canonicalGtin: barcode,
      evidenceFingerprint: fingerprint,
      permittedDomains: [
        'ingredients_nutrition',
        'origins',
        'packet_claims',
        'certifications',
      ],
      permittedOperation: 'submit_reviewed_units',
      authorityEnv: 'uat',
      backendOrigin: 'https://truscoreapi-npf4-uat.vercel.app',
    });
    const { rows } = await pool.query(
      `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
      [issued.authorizationId]
    );
    const auth = {
      authorizationId: rows[0].authorization_id,
      tokenHash: rows[0].token_hash,
      contributorIdHash: rows[0].contributor_id_hash,
      contributorId: rows[0].contributor_id,
      receiptId: rows[0].receipt_id,
      canonicalGtin: rows[0].canonical_gtin,
      evidenceFingerprint: rows[0].evidence_fingerprint,
      permittedDomains: rows[0].permitted_domains,
      permittedOperation: rows[0].permitted_operation,
      authorityEnv: rows[0].authority_env,
      backendOrigin: rows[0].backend_origin,
      expiresAt: new Date(rows[0].expires_at),
      revokedAt: null,
      consumedAt: null,
      lastAdmissionKey: null,
    };
    const result = await performNpfGovernedEaAdmission({
      pool,
      contributorId,
      auth,
      candidate: {
        receiptId,
        barcode,
        payloadFingerprint: fingerprint,
        ingredientsText: '',
        nutritionText: 'not-valid',
      },
      admissionKey: `npf-ea:fail:${issued.authorizationId}`,
    });
    expect(result.ok).toBe(false);
  }, 30000);
});
