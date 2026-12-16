/**
 * NPF4 Instruction 024 — actual dispatch compatibility (split OFF rows).
 * @jest-environment node
 *
 * EA queues ingredients and nutrition as separate dispatch records.
 * Validation must treat each row as a permitted subset and require combined
 * coverage of the immutable approved payload. Tests use actual persisted
 * row.fields / submissionKey / lineage — never replace payload contents.
 * Only the external OFF transport is simulated.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomBytes } from 'crypto';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../../../../../backend/vercel/lib/npfDurableEaAuthorization';
import { performNpfGovernedEaAdmission } from '../../../../../backend/vercel/lib/npfEaGovernedAdmission';
import { createEvidenceAuthorityForPool } from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import {
  buildNpfApprovedOffFieldsFromCandidate,
  publishNpfOffFieldsWithReadback,
  queuedOffFieldsCombinedCoverApproved,
  queuedOffFieldsMatchApproved,
  queuedOffFieldsPermittedSubset,
} from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
import { intentFromApprovedOffFields } from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import {
  claimNextNpfPublicationJob,
  createNpfPublicationJob,
  ensureNpfPublicationJobSchema,
  getNpfPublicationOutcomes,
  recordNpfPublicationTrackResult,
  recoverExpiredNpfPublicationJobs,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';
import {
  ensureNpfGtinReservationSchema,
  reserveNpfGtin,
} from '../../../../../backend/vercel/lib/npfGtinReservation';
import { chooseNpfGtinIdentity } from '../../../../../backend/vercel/lib/npfGtinIdentity';
import { runNpfPublicationOrchestrator } from '../../../../../backend/vercel/lib/npfPublicationOrchestrator';
import type { Pool } from 'pg';
import type { NpfReviewFindings } from '../../../../../backend/vercel/lib/npfReviewFindings';

const ROOT = path.join(__dirname, '../../../../../');
const EVIDENCE_DIR = path.join(
  ROOT,
  'docs/uat/native-product-intake/evidence/npf4-024-dispatch-compatibility'
);

function loadRuntimeEnv(): Record<string, string> {
  const candidates = [
    path.join(ROOT, '.env.npf4.runtime5'),
    path.join(ROOT, '.env.npf4.runtime'),
    path.join(ROOT, '.env.npf4.devpull'),
  ];
  const out: Record<string, string> = {};
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (!m) continue;
      let value = m[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(m[1] in out)) out[m[1]] = value;
    }
    break;
  }
  return out;
}

const runtimeEnv = loadRuntimeEnv();
const connectionString =
  process.env.DATABASE_URL_NPF4_TEST?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  runtimeEnv.DATABASE_URL?.trim() ||
  runtimeEnv.POSTGRES_URL?.trim() ||
  '';
const backendOrigin = (
  process.env.NPF_BACKEND_ORIGIN ||
  runtimeEnv.NPF_BACKEND_ORIGIN ||
  'https://truscoreapi-npf4-uat.vercel.app'
).replace(/\/$/, '');

const integratedDescribe = connectionString ? describe : describe.skip;

const COMPLETE_NUTRITION = [
  'Basis: per_100g',
  'energy-kj: 1500 kJ',
  'fat: 3.2 g',
  'saturated-fat: 1.1 g',
  'carbohydrates: 72.1 g',
  'sugars: 1.1 g',
  'proteins: 7.5 g',
  'sodium: 225 mg',
].join('\n');
const INGREDIENTS =
  'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar';

const PASS_FINDINGS: NpfReviewFindings = {
  barcodeAssociation: { verdict: 'pass', note: 'ok' },
  productIdentity: { verdict: 'pass', note: 'ok' },
  foodBeverageScope: { verdict: 'pass', note: 'ok' },
  productNameAndBrand: { verdict: 'pass', note: 'ok' },
  ingredientsEvidence: { verdict: 'pass', note: 'ok' },
  nutritionBasisUnitsValues: { verdict: 'pass', note: 'ok' },
  requiredEvidenceAssets: { verdict: 'pass', note: 'ok' },
  domainValidation: { verdict: 'pass', note: 'ok' },
  contributorEligibility: { verdict: 'pass', note: 'ok' },
  externalPublicationConsent: { verdict: 'pass', note: 'ok' },
  unresolvedConflicts: { verdict: 'pass', note: 'ok' },
};

function forcePublicOffWritesDisabled() {
  process.env.OFF_LIVE_WRITE_EXECUTE = '0';
  process.env.NPF_PUBLIC_OFF_WRITES = '0';
  process.env.NPF_PUBLIC_OFF_CONSENT = '0';
  process.env.RVEEL_EVIDENCE_AUTHORITY_ENV = 'uat';
  process.env.RVEEL_MVP_PRESELECTED_ONLY = '0';
}

function writeEvidence(name: string, body: string) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), body, 'utf8');
}

function writeRequirement(id: string, status: 'PASS' | 'FAIL' | 'BLOCKED', detail: string) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.appendFileSync(
    path.join(EVIDENCE_DIR, 'requirement-results.jsonl'),
    JSON.stringify({ id, status, detail, at: new Date().toISOString() }) + '\n',
    'utf8'
  );
}

/** Pre-024 defect: every row must equal the full approved map (rejects legitimate split rows). */
function legacyQueuedOffFieldsMatchApprovedFullEquality(
  queued: Record<string, string>,
  approved: Record<string, string>
): boolean {
  const COMPARABLE = new Set(['ingredients_text', 'nutrition_data_per', 'code']);
  const keys = new Set([
    ...Object.keys(approved).filter((key) => COMPARABLE.has(key) || key.startsWith('nutriment_')),
    ...Object.keys(queued).filter((key) => COMPARABLE.has(key) || key.startsWith('nutriment_')),
  ]);
  for (const key of keys) {
    if (String(approved[key] ?? '').trim() !== String(queued[key] ?? '').trim()) return false;
  }
  return true;
}

async function loadAuthRow(pool: Pool, authorizationId: string) {
  const { rows } = await pool.query(
    `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
    [authorizationId]
  );
  return {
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
}

integratedDescribe('024 — split dispatch compatibility against persisted EA rows', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  let pool: Pool;

  beforeAll(async () => {
    forcePublicOffWritesDisabled();
    registerIngredientsNutritionBodyReceiver();
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 4,
    });
    await ensureNpfDurableEaAuthSchema(pool);
    await ensureNpfGtinReservationSchema(pool);
    await ensureNpfPublicationJobSchema(pool);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    if (fs.existsSync(path.join(EVIDENCE_DIR, 'requirement-results.jsonl'))) {
      fs.unlinkSync(path.join(EVIDENCE_DIR, 'requirement-results.jsonl'));
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('legacy full-equality rejects actual split rows; corrected path confirms with transport simulated only', async () => {
    const contributorId = `npf024_c_${randomBytes(6).toString('hex')}`;
    const barcode = `94${String(Date.now()).slice(-11)}`;
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:024`).digest('hex');
    const admissionKey = `npf-ea:${receiptId}:auth:${fingerprint.slice(0, 12)}`;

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
      backendOrigin,
    });
    const auth = await loadAuthRow(pool, issued.authorizationId);
    const admitted = await performNpfGovernedEaAdmission({
      pool,
      contributorId,
      auth,
      candidate: {
        receiptId,
        barcode,
        payloadFingerprint: fingerprint,
        ingredientsText: INGREDIENTS,
        nutritionText: COMPLETE_NUTRITION,
        originsText: 'Product of: New Zealand',
        claimsText: 'No artificial colours',
        certificationsText: 'Fairtrade',
      },
      admissionKey,
    });
    expect(admitted.ok).toBe(true);
    if (!admitted.ok) {
      writeRequirement('B2_split_dispatch_compat', 'FAIL', admitted.reason);
      return;
    }

    const service = createEvidenceAuthorityForPool(pool, {
      ...process.env,
      OFF_LIVE_WRITE_EXECUTE: '0',
      NPF_PUBLIC_OFF_WRITES: '0',
      RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
    });
    const snap = await service.snapshot(barcode);
    expect(snap.offDispatch.length).toBeGreaterThanOrEqual(2);

    const approved = buildNpfApprovedOffFieldsFromCandidate({
      barcode,
      ingredientsText: INGREDIENTS,
      nutritionText: COMPLETE_NUTRITION,
    })!;
    expect(approved.ingredients_text).toBe(INGREDIENTS);

    // Persist actual row payloads for independent review (no field substitution).
    const actualRows = snap.offDispatch.map((row) => ({
      dispatchId: row.dispatchId,
      submissionKey: row.submissionKey,
      status: row.status,
      fields: row.fields,
      lineage: row.lineage,
    }));
    writeEvidence(
      'persisted-off-dispatch-rows.json',
      JSON.stringify(
        {
          barcode,
          admissionKey,
          approvedKeys: Object.keys(approved).sort(),
          rows: actualRows,
        },
        null,
        2
      )
    );

    for (const row of actualRows) {
      expect(row.submissionKey).toBe(admissionKey);
      expect(row.fields).toBeTruthy();
      expect(JSON.stringify(row.fields)).not.toMatch(/Fairtrade|New Zealand|No artificial/i);
    }

    const legacyRejectsSplit = actualRows.every(
      (row) => !legacyQueuedOffFieldsMatchApprovedFullEquality(row.fields || {}, approved)
    );
    expect(legacyRejectsSplit).toBe(true);
    writeRequirement(
      'LEGACY_FULL_EQUALITY_REJECTS_SPLIT',
      'PASS',
      `rows=${actualRows.length}; legacy rejects each incomplete row`
    );

    // Subset + combined coverage against actual persisted fields.
    for (const row of actualRows) {
      expect(queuedOffFieldsPermittedSubset(row.fields || {}, approved).ok).toBe(true);
    }
    const coverage = queuedOffFieldsCombinedCoverApproved(
      actualRows.map((row) => row.fields || {}),
      approved
    );
    expect(coverage.ok).toBe(true);

    // Conflicting / forbidden / unrelated / missing refusals.
    expect(
      queuedOffFieldsPermittedSubset(
        { ...actualRows[0].fields, ingredients_text: 'STALE OTHER' },
        approved
      ).ok
    ).toBe(false);
    expect(
      queuedOffFieldsPermittedSubset({ ...actualRows[0].fields, origins: 'NZ' }, approved).ok
    ).toBe(false);
    expect(
      queuedOffFieldsCombinedCoverApproved(
        actualRows
          .filter((row) => !row.fields?.ingredients_text)
          .map((row) => row.fields || {}),
        approved
      ).ok
    ).toBe(false);

    const intent = intentFromApprovedOffFields(approved);
    let transportCalls = 0;
    const published = await publishNpfOffFieldsWithReadback({
      pool,
      barcode,
      submissionKey: admissionKey,
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '1',
        NPF_PUBLIC_OFF_WRITES: '1',
        NPF_PUBLIC_OFF_CONSENT: '1',
        NPF_PUBLIC_OFF_ALLOW_BARCODE: barcode,
        RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
      } as NodeJS.ProcessEnv,
      // Status only remapped for armed simulation; fields/lineage stay persisted.
      listDispatchRows: async () =>
        actualRows.map((row) => ({
          submissionKey: row.submissionKey,
          status: row.status === 'pending_unconfigured' ? 'pending' : row.status,
          fields: row.fields,
        })),
      dispatch: async (_code, opts) => {
        expect(opts.submissionKey).toBe(admissionKey);
        transportCalls += 1;
        return { sent: actualRows.length, failed: 0 };
      },
      readBack: async () => ({
        available: true,
        retrievalFailed: false,
        ingredientsText: INGREDIENTS,
        nutriments: { ...intent.nutriments },
        nutritionDataPer: '100g',
        nutrientUnits: intent.units,
      }),
    });
    expect(published.status).toBe('confirmed');
    expect(transportCalls).toBe(1);

    const stalePublish = await publishNpfOffFieldsWithReadback({
      pool,
      barcode,
      submissionKey: admissionKey,
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '1',
        NPF_PUBLIC_OFF_WRITES: '1',
        NPF_PUBLIC_OFF_CONSENT: '1',
        NPF_PUBLIC_OFF_ALLOW_BARCODE: barcode,
        RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
      } as NodeJS.ProcessEnv,
      listDispatchRows: async () =>
        actualRows.map((row) => ({
          submissionKey: row.submissionKey,
          status: 'pending',
          fields: {
            ...(row.fields || {}),
            ...(row.fields?.ingredients_text
              ? { ingredients_text: 'STALE OTHER TEXT' }
              : {}),
          },
        })),
      dispatch: async () => {
        transportCalls += 1;
        return { sent: 1, failed: 0 };
      },
    });
    expect(stalePublish.status).toBe('mismatch');
    expect(stalePublish.detail).toMatch(/queued_differs_from_approved/);
    expect(transportCalls).toBe(1);

    writeRequirement(
      'B2_split_dispatch_compat',
      'PASS',
      `barcode=${barcode}; rows=${actualRows.length}; confirmed=1; staleRejected=1`
    );
    writeRequirement(
      'A_exclusive_no_off_leak',
      'PASS',
      'exclusive domains absent from persisted OFF row.fields'
    );
  }, 180000);

  it('publication worker: dispatch → read-back → recovery → completion with simulated OFF transport', async () => {
    const contributorId = `npf024_w_${randomBytes(6).toString('hex')}`;
    const gtin = `92${String(Date.now()).slice(-11)}`.slice(0, 13);
    const identity = chooseNpfGtinIdentity(gtin);
    const barcode = identity.primaryReservationKey;
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:024w`).digest('hex');
    const admissionKey = `npf-ea:${receiptId}:auth:worker`;

    await pool.query('DELETE FROM rveel_npf_publication_job_outcomes');
    await pool.query('DELETE FROM rveel_npf_publication_jobs');

    const issued = await issueNpfDurableEaAuthorization(pool, {
      contributorAuthenticated: true,
      contributorId,
      receiptId,
      canonicalGtin: barcode,
      evidenceFingerprint: fingerprint,
      permittedDomains: ['ingredients_nutrition'],
      permittedOperation: 'submit_reviewed_units',
      authorityEnv: 'uat',
      backendOrigin,
    });
    const auth = await loadAuthRow(pool, issued.authorizationId);
    const admitted = await performNpfGovernedEaAdmission({
      pool,
      contributorId,
      auth,
      candidate: {
        receiptId,
        barcode,
        payloadFingerprint: fingerprint,
        ingredientsText: INGREDIENTS,
        nutritionText: COMPLETE_NUTRITION,
      },
      admissionKey,
    });
    expect(admitted.ok).toBe(true);

    const service = createEvidenceAuthorityForPool(pool, {
      ...process.env,
      OFF_LIVE_WRITE_EXECUTE: '0',
      RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
    });
    const snap = await service.snapshot(barcode);
    const actualRows = snap.offDispatch.filter((row) => row.submissionKey === admissionKey);
    expect(actualRows.length).toBeGreaterThanOrEqual(2);

    const approved = buildNpfApprovedOffFieldsFromCandidate({
      barcode,
      ingredientsText: INGREDIENTS,
      nutritionText: COMPLETE_NUTRITION,
    })!;
    const intent = intentFromApprovedOffFields(approved);

    const ownerId = `npfo_${randomBytes(12).toString('hex')}`;
    const reserved = await reserveNpfGtin(pool, {
      identity,
      destination: 'public',
      ownerId,
      leaseMs: 300_000,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;

    const reviewerDecisionId = `npfr_${randomBytes(12).toString('hex')}`;
    const created = await createNpfPublicationJob(pool, {
      receiptId,
      canonicalGtin: barcode,
      destination: 'public',
      reservationOwnerId: reserved.lease.ownerId,
      reservationFencingVersion: reserved.lease.fencingVersion,
      intentSha256: fingerprint,
      intent: { productName: '024 wafer', brands: 'Tip Top' },
      reviewerDecisionId,
    });

    const claimed = await claimNextNpfPublicationJob(pool, {
      executionOwnerId: 'exec_024_a',
      executionLeaseMs: 120_000,
    });
    expect(claimed?.jobId).toBe(created.jobId);

    const fence = {
      ownerId: reserved.lease.ownerId,
      fencingVersion: reserved.lease.fencingVersion,
    };

    // Seed prior tracks so orchestrator reaches off_fields with admission key detail.
    // createNpfPublicationJob already inserts intent_persisted outcomes; overwrite to confirmed.
    await recordNpfPublicationTrackResult(pool, {
      jobId: created.jobId,
      track: 'ea_admission',
      fence,
      status: 'confirmed',
      detail: `admissionKey=${admissionKey}`,
    });
    await recordNpfPublicationTrackResult(pool, {
      jobId: created.jobId,
      track: 'identity_fields',
      fence,
      status: 'confirmed',
      detail: 'npf_identity_confirmed',
    });
    await recordNpfPublicationTrackResult(pool, {
      jobId: created.jobId,
      track: 'images',
      fence,
      status: 'confirmed',
      detail: 'npf_images_skipped',
    });

    let transportCalls = 0;
    const first = await runNpfPublicationOrchestrator({
      pool,
      job: {
        ...claimed!,
        status: 'running',
        executionOwnerId: 'exec_024_a',
      },
      overrides: {
        loadCandidate: async () =>
          ({
            receiptId,
            receiptTokenHash: 'f'.repeat(64),
            receiptToken: '',
            receiptTokenCiphertext: null,
            barcode,
            productName: '024 wafer',
            brand: 'Tip Top',
            brandUnknown: false,
            ingredientsText: INGREDIENTS,
            nutritionText: COMPLETE_NUTRITION,
            originsText: null,
            claimsText: null,
            certificationsText: null,
            photoMeta: [],
            photoBytes: null,
            status: 'received',
            idempotencyKey: admissionKey,
            payloadFingerprint: fingerprint,
            submissionId: `pis_${randomBytes(16).toString('hex')}`,
            contributorIdHash: createHash('sha256').update(contributorId).digest('hex'),
            authorityEnv: 'uat',
            lifecycleStatus: 'received',
            clientKey: null,
            receivedAt: new Date(),
          }) as never,
        loadDecision: async () =>
          ({
            decisionId: reviewerDecisionId,
            receiptId,
            canonicalGtin: barcode,
            evidenceFingerprint: fingerprint,
            protocolVersion: 'NPF-VP-0',
            decision: 'approved',
            reviewerId: '2'.repeat(64),
            decidedAt: new Date().toISOString(),
            notes: '024 worker approval with substantive findings.',
            findings: PASS_FINDINGS,
            invalidatedAt: null,
          }) as never,
        writeIdentity: async () => ({
          ok: true as const,
          status: 'accepted_unverified' as const,
          httpStatus: 200,
        }),
        readIdentity: async () => ({
          available: true,
          productName: '024 wafer',
          brands: 'Tip Top',
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: false,
        }),
        publishImages: async () => [],
        redeemEa: async () => ({ ok: true as const, detail: `admissionKey=${admissionKey}` }),
        updateLifecycle: async () => undefined,
        // Real publish validation; only OFF transport + read-back simulated.
        publishOffFields: async (input) =>
          publishNpfOffFieldsWithReadback({
            ...input,
            env: {
              OFF_LIVE_WRITE_EXECUTE: '1',
              NPF_PUBLIC_OFF_WRITES: '1',
              NPF_PUBLIC_OFF_CONSENT: '1',
              NPF_PUBLIC_OFF_ALLOW_BARCODE: barcode,
              RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
            } as NodeJS.ProcessEnv,
            listDispatchRows: async () =>
              actualRows.map((row) => ({
                submissionKey: row.submissionKey,
                status: 'pending',
                fields: row.fields,
              })),
            dispatch: async () => {
              transportCalls += 1;
              return { sent: actualRows.length, failed: 0 };
            },
            // First pass: retrieval failure → recoverable awaiting_off_fields.
            readBack: async () => ({
              available: false,
              retrievalFailed: true,
              ingredientsText: null,
              nutriments: {},
              nutritionDataPer: null,
              nutrientUnits: {},
            }),
          }),
      },
    });

    expect(first.status).toBe('awaiting_off_fields');
    expect(first.tracks.off_fields).toBe('readback_required');
    expect(transportCalls).toBe(1);

    await pool.query(
      `UPDATE rveel_npf_publication_jobs
          SET execution_owner_id = 'exec_024_a',
              execution_lease_expires_at = $2,
              completed_at = NULL
        WHERE job_id = $1`,
      [created.jobId, new Date(Date.now() - 10_000).toISOString()]
    );
    const recovery = await recoverExpiredNpfPublicationJobs(pool, {
      now: new Date(),
      maxAttempts: 12,
      backoffBaseMs: 1,
    });
    expect(recovery.requeued + recovery.held).toBeGreaterThanOrEqual(1);

    const reclaimed = await claimNextNpfPublicationJob(pool, {
      executionOwnerId: 'exec_024_b',
      executionLeaseMs: 120_000,
    });
    expect(reclaimed?.jobId).toBe(created.jobId);

    const second = await runNpfPublicationOrchestrator({
      pool,
      job: {
        ...reclaimed!,
        status: 'running',
        executionOwnerId: 'exec_024_b',
      },
      overrides: {
        loadCandidate: async () =>
          ({
            receiptId,
            receiptTokenHash: 'f'.repeat(64),
            receiptToken: '',
            receiptTokenCiphertext: null,
            barcode,
            productName: '024 wafer',
            brand: 'Tip Top',
            brandUnknown: false,
            ingredientsText: INGREDIENTS,
            nutritionText: COMPLETE_NUTRITION,
            originsText: null,
            claimsText: null,
            certificationsText: null,
            photoMeta: [],
            photoBytes: null,
            status: 'received',
            idempotencyKey: admissionKey,
            payloadFingerprint: fingerprint,
            submissionId: `pis_${randomBytes(16).toString('hex')}`,
            contributorIdHash: createHash('sha256').update(contributorId).digest('hex'),
            authorityEnv: 'uat',
            lifecycleStatus: 'received',
            clientKey: null,
            receivedAt: new Date(),
          }) as never,
        loadDecision: async () =>
          ({
            decisionId: reviewerDecisionId,
            receiptId,
            canonicalGtin: barcode,
            evidenceFingerprint: fingerprint,
            protocolVersion: 'NPF-VP-0',
            decision: 'approved',
            reviewerId: '2'.repeat(64),
            decidedAt: new Date().toISOString(),
            notes: '024 worker approval with substantive findings.',
            findings: PASS_FINDINGS,
            invalidatedAt: null,
          }) as never,
        writeIdentity: async () => ({
          ok: true as const,
          status: 'accepted_unverified' as const,
          httpStatus: 200,
        }),
        readIdentity: async () => ({
          available: true,
          productName: '024 wafer',
          brands: 'Tip Top',
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: false,
        }),
        publishImages: async () => [],
        redeemEa: async () => ({ ok: true as const, detail: `admissionKey=${admissionKey}` }),
        updateLifecycle: async () => undefined,
        publishOffFields: async (input) =>
          publishNpfOffFieldsWithReadback({
            ...input,
            env: {
              OFF_LIVE_WRITE_EXECUTE: '1',
              NPF_PUBLIC_OFF_WRITES: '1',
              NPF_PUBLIC_OFF_CONSENT: '1',
              NPF_PUBLIC_OFF_ALLOW_BARCODE: barcode,
              RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
            } as NodeJS.ProcessEnv,
            // Reconcile path: rows already "sent" after first transport; no re-dispatch.
            listDispatchRows: async () =>
              actualRows.map((row) => ({
                submissionKey: row.submissionKey,
                status: 'sent',
                fields: row.fields,
              })),
            dispatch: async () => {
              transportCalls += 1;
              return { sent: 99, failed: 0 };
            },
            readBack: async () => ({
              available: true,
              retrievalFailed: false,
              ingredientsText: INGREDIENTS,
              nutriments: { ...intent.nutriments },
              nutritionDataPer: '100g',
              nutrientUnits: intent.units,
            }),
          }),
      },
    });

    expect(second.status).toBe('completed');
    expect(second.tracks.off_fields).toBe('confirmed');
    expect(second.processingComplete).toBe(true);
    // No second transport — reconciled from sent rows.
    expect(transportCalls).toBe(1);

    const outcomes = await getNpfPublicationOutcomes(pool, created.jobId);
    const off = outcomes.find((row) => row.track === 'off_fields');
    expect(off?.status).toBe('confirmed');

    writeEvidence(
      'worker-dispatch-recovery-completion.json',
      JSON.stringify(
        {
          jobId: created.jobId,
          admissionKey,
          barcode,
          firstStatus: first.status,
          firstOff: first.tracks.off_fields,
          secondStatus: second.status,
          secondOff: second.tracks.off_fields,
          transportCalls,
          persistedRowCount: actualRows.length,
          offOutcome: off,
        },
        null,
        2
      )
    );
    writeRequirement(
      'B3_worker_dispatch_recovery_completion',
      'PASS',
      `jobId=${created.jobId}; transportCalls=${transportCalls}; completed=1`
    );
  }, 180000);
});

describe('024 — unit refusals without Postgres', () => {
  it('rejects conflicting, missing, unrelated and forbidden fields under subset+coverage rules', () => {
    const approved = {
      code: '9414125000103',
      ingredients_text: INGREDIENTS,
      nutrition_data_per: '100g',
      nutriment_fat: '3.2',
      nutriment_fat_unit: 'g',
    };
    const ingredientsOnly = { code: '9414125000103', ingredients_text: INGREDIENTS };
    const nutritionOnly = {
      code: '9414125000103',
      nutrition_data_per: '100g',
      nutriment_fat: '3.2',
      nutriment_fat_unit: 'g',
    };

    expect(queuedOffFieldsMatchApproved(ingredientsOnly, approved)).toBe(true);
    expect(queuedOffFieldsMatchApproved({ ...ingredientsOnly, ingredients_text: 'X' }, approved)).toBe(
      false
    );
    expect(queuedOffFieldsCombinedCoverApproved([ingredientsOnly, nutritionOnly], approved).ok).toBe(
      true
    );
    expect(queuedOffFieldsCombinedCoverApproved([ingredientsOnly], approved).ok).toBe(false);
    expect(
      queuedOffFieldsPermittedSubset({ ...ingredientsOnly, packet_claims: 'x' }, approved).ok
    ).toBe(false);
    expect(
      queuedOffFieldsPermittedSubset({ ...ingredientsOnly, nutriment_iron: '1' }, approved).ok
    ).toBe(false);

    // Full equality (legacy) still rejects a legitimate ingredients-only subset.
    expect(legacyQueuedOffFieldsMatchApprovedFullEquality(ingredientsOnly, approved)).toBe(false);
    expect(queuedOffFieldsMatchApproved(ingredientsOnly, approved)).toBe(true);

    writeRequirement('B4_unit_refusals', 'PASS', 'subset+coverage refusals exercised');
  });
});
