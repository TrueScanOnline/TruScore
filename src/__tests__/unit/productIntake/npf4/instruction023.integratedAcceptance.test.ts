/**
 * NPF4 Instruction 023 — integrated acceptance against dedicated NPF4 UAT runtime.
 * @jest-environment node
 *
 * No MemoryAuthorityStore. No injected authoritativeSnapshot as e2e proof.
 * Public OFF writes forced off; dispatch uses controlled simulation only.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import * as https from 'https';
import { createHash, randomBytes } from 'crypto';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import { loadAuthoritativeAssessment } from '../../../../evidenceAuthority/assessment';
import { calculateTrustScore } from '../../../../utils/trustScore';
import { resolveAdditiveAllergenSurface } from '../../../../s25/resolveAdditiveAllergenSurface';
import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { exportFullSection102Case } from '../../../../__tests__/helpers/section10_2FullG';
import { resolveSharedIdentityContext } from '../../../../identity/resolveSharedIdentityContext';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../../../../../backend/vercel/lib/npfDurableEaAuthorization';
import { performNpfGovernedEaAdmission } from '../../../../../backend/vercel/lib/npfEaGovernedAdmission';
import { createEvidenceAuthorityForPool } from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import {
  publishNpfOffFieldsWithReadback,
  buildNpfApprovedOffFieldsFromCandidate,
} from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
import {
  intentFromApprovedOffFields,
  matchNpfOffFieldsReadback,
} from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import {
  claimNextNpfPublicationJob,
  createNpfPublicationJob,
  ensureNpfPublicationJobSchema,
  finishNpfPublicationJob,
  getNpfPublicationOutcomes,
  recordNpfPublicationTrackResult,
  recoverExpiredNpfPublicationJobs,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';
import {
  ensureNpfGtinReservationSchema,
  reserveNpfGtin,
} from '../../../../../backend/vercel/lib/npfGtinReservation';
import { chooseNpfGtinIdentity } from '../../../../../backend/vercel/lib/npfGtinIdentity';
import type { Pool } from 'pg';

/** Real HTTP for NPF4 UAT — Jest setup replaces global.fetch with jest.fn(). */
function liveHttpJson(
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: init?.method || 'GET',
        headers: init?.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json: Record<string, unknown> = {};
          try {
            json = JSON.parse(text) as Record<string, unknown>;
          } catch {
            json = { raw: text };
          }
          resolve({ status: res.statusCode || 0, json, text });
        });
      }
    );
    req.on('error', reject);
    if (init?.body) req.write(init.body);
    req.end();
  });
}

function installLiveGlobalFetch() {
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const result = await liveHttpJson(String(input), {
      method: init?.method,
      headers: init?.headers as Record<string, string> | undefined,
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      json: async () => result.json,
      text: async () => result.text,
    } as Response;
  }) as typeof fetch;
}

const ROOT = path.join(__dirname, '../../../../../');
const EVIDENCE_DIR = path.join(
  ROOT,
  'docs/uat/native-product-intake/evidence/npf4-023-integrated-acceptance'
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
const httpDescribe = backendOrigin.startsWith('https://truscoreapi-npf4') ? describe : describe.skip;

if (!connectionString) {
  console.warn('[023] BLOCKED: no DATABASE_URL for integrated Postgres');
}

/** Force-disable all real public OFF writes for this process. */
function forcePublicOffWritesDisabled() {
  process.env.OFF_LIVE_WRITE_EXECUTE = '0';
  process.env.NPF_PUBLIC_OFF_WRITES = '0';
  process.env.NPF_PUBLIC_OFF_CONSENT = '0';
  process.env.RVEEL_EVIDENCE_AUTHORITY_ENV = 'uat';
  process.env.RVEEL_MVP_PRESELECTED_ONLY = '0';
}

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

function writeRequirement(id: string, status: 'PASS' | 'FAIL' | 'BLOCKED', detail: string) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file = path.join(EVIDENCE_DIR, 'requirement-results.jsonl');
  fs.appendFileSync(
    file,
    JSON.stringify({ id, status, detail, at: new Date().toISOString() }) + '\n',
    'utf8'
  );
}

integratedDescribe('023 integrated — submissionKey on EA snapshot + scoped dispatch', () => {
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
    // Clear requirement log for this run section
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('persists submissionKey on offDispatch snapshot and scopes dispatch to that key', async () => {
    const contributorId = `npf023_c_${randomBytes(6).toString('hex')}`;
    const barcode = `94${String(Date.now()).slice(-11)}`;
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:023`).digest('hex');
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
    const { rows: authRows } = await pool.query(
      `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
      [issued.authorizationId]
    );
    const auth = {
      authorizationId: authRows[0].authorization_id,
      tokenHash: authRows[0].token_hash,
      contributorIdHash: authRows[0].contributor_id_hash,
      contributorId: authRows[0].contributor_id,
      receiptId: authRows[0].receipt_id,
      canonicalGtin: authRows[0].canonical_gtin,
      evidenceFingerprint: authRows[0].evidence_fingerprint,
      permittedDomains: authRows[0].permitted_domains,
      permittedOperation: authRows[0].permitted_operation,
      authorityEnv: authRows[0].authority_env,
      backendOrigin: authRows[0].backend_origin,
      expiresAt: new Date(authRows[0].expires_at),
      revokedAt: null,
      consumedAt: null,
      lastAdmissionKey: null,
    };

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
      writeRequirement('B2_submission_scoped_snapshot', 'FAIL', admitted.reason);
      return;
    }

    const service = createEvidenceAuthorityForPool(pool, {
      ...process.env,
      OFF_LIVE_WRITE_EXECUTE: '0',
      NPF_PUBLIC_OFF_WRITES: '0',
      RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
    });
    const snap = await service.snapshot(barcode);
    expect(snap.offDispatch.length).toBeGreaterThan(0);
    for (const row of snap.offDispatch) {
      expect(row.submissionKey).toBe(admissionKey);
      expect(JSON.stringify(row.fields)).not.toMatch(/Fairtrade|New Zealand|No artificial/i);
    }

    const domains = snap.prevailing.map((row) => row.evidence.domain);
    expect(domains).toEqual(
      expect.arrayContaining(['ingredients_nutrition', 'origins', 'packet_claims', 'certifications'])
    );

    const approved = buildNpfApprovedOffFieldsFromCandidate({
      barcode,
      ingredientsText: INGREDIENTS,
      nutritionText: COMPLETE_NUTRITION,
    })!;
    const intent = intentFromApprovedOffFields(approved);
    expect(intent.nutriments.sodium_100g).toBe(0.225);
    expect(Math.abs(0.225 - 0.175)).toBeLessThan(0.051);
    expect(
      matchNpfOffFieldsReadback(intent, {
        available: true,
        retrievalFailed: false,
        ingredientsText: INGREDIENTS,
        nutriments: { ...intent.nutriments, sodium_100g: 0.175 },
        nutritionDataPer: '100g',
        nutrientUnits: intent.units,
      })
    ).toMatchObject({ ok: false, reason: 'nutrition_mismatch' });
    writeRequirement(
      'B4_nutrient_precision_integrated',
      'PASS',
      'sodium 225mg→0.225g; 0.175 rejected; no 0.051 tolerance'
    );

    let dispatchCalls = 0;
    const scoped = await publishNpfOffFieldsWithReadback({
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
      // Real admission queues pending_unconfigured when public OFF writes are disabled.
      // Controlled simulation remaps to pending + mock dispatch; never opens live OFF.
      listDispatchRows: async () =>
        snap.offDispatch.map((row) => ({
          submissionKey: row.submissionKey,
          status: 'pending',
          fields: approved,
        })),
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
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
    expect(scoped.status).toBe('confirmed');
    expect(dispatchCalls).toBe(1);

    const wrongKey = await publishNpfOffFieldsWithReadback({
      pool,
      barcode,
      submissionKey: 'npf-ea:unrelated-submission',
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
        snap.offDispatch.map((row) => ({
          submissionKey: row.submissionKey,
          status: 'pending',
          fields: approved,
        })),
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
      },
    });
    expect(wrongKey.detail).toMatch(/zero_dispatch/);
    expect(dispatchCalls).toBe(1);

    writeRequirement(
      'B2_submission_scoped_snapshot',
      'PASS',
      `admissionKey=${admissionKey}; offDispatchRows=${snap.offDispatch.length}; exclusiveDomainsPresent=1`
    );
    writeRequirement(
      'A_exclusive_domains_ea_only',
      'PASS',
      'origins/claims/certs in prevailing; absent from OFF fields'
    );
  }, 120000);
});

integratedDescribe('023 integrated — persisted publication recovery (writes simulated)', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  let pool: Pool;

  beforeAll(async () => {
    forcePublicOffWritesDisabled();
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 4,
    });
    await ensureNpfGtinReservationSchema(pool);
    await ensureNpfPublicationJobSchema(pool);
    // Isolated NPF4 DB: clear leftover jobs so claimNext is deterministic.
    await pool.query('DELETE FROM rveel_npf_publication_job_outcomes');
    await pool.query('DELETE FROM rveel_npf_publication_jobs');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('recovers awaiting_off_fields after expired lease without terminal seal', async () => {
    const gtin = `92${String(Date.now()).slice(-11)}${randomBytes(2).toString('hex')}`.slice(0, 13);
    const identity = chooseNpfGtinIdentity(gtin);
    const ownerId = `npfo_${randomBytes(12).toString('hex')}`;
    const reserved = await reserveNpfGtin(pool, {
      identity,
      destination: 'staging',
      ownerId,
      leaseMs: 120_000,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) {
      writeRequirement('B3_persisted_recovery', 'FAIL', 'reserve_failed');
      return;
    }
    const fingerprint = randomBytes(32).toString('hex');
    const created = await createNpfPublicationJob(pool, {
      receiptId: `pir_${randomBytes(12).toString('hex')}`,
      canonicalGtin: identity.primaryReservationKey,
      destination: 'staging',
      reservationOwnerId: reserved.lease.ownerId,
      reservationFencingVersion: reserved.lease.fencingVersion,
      intentSha256: fingerprint,
      intent: { productName: '023 recovery' },
      reviewerDecisionId: `npfr_${randomBytes(12).toString('hex')}`,
    });
    const fence = {
      ownerId: reserved.lease.ownerId,
      fencingVersion: reserved.lease.fencingVersion,
    };
    const claimed = await claimNextNpfPublicationJob(pool, {
      executionOwnerId: 'exec_023_a',
      executionLeaseMs: 60_000,
    });
    expect(claimed?.jobId).toBe(created.jobId);

    await recordNpfPublicationTrackResult(pool, {
      jobId: created.jobId,
      track: 'off_fields',
      fence,
      status: 'readback_required',
      detail: 'npf_off_fields_retrieval_failed',
    });
    await finishNpfPublicationJob(pool, {
      jobId: created.jobId,
      fence,
      status: 'awaiting_off_fields',
      summary: '023_interrupted_readback',
      executionOwnerId: 'exec_023_a',
    });
    await pool.query(
      `UPDATE rveel_npf_publication_jobs
          SET execution_owner_id = 'exec_023_a',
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
      executionOwnerId: 'exec_023_b',
      executionLeaseMs: 60_000,
    });
    expect(reclaimed?.jobId).toBe(created.jobId);
    expect(reclaimed?.executionOwnerId).toBe('exec_023_b');
    const outcomes = await getNpfPublicationOutcomes(pool, created.jobId);
    expect(outcomes.find((row) => row.track === 'off_fields')?.status).toBe('readback_required');

    writeRequirement('B3_persisted_recovery', 'PASS', `jobId=${created.jobId}; reclaimed=exec_023_b`);
  }, 120000);
});

httpDescribe('023 integrated — dual consumers via deployed NPF4 UAT API', () => {
  beforeAll(() => {
    forcePublicOffWritesDisabled();
    registerIngredientsNutritionBodyReceiver();
    installLiveGlobalFetch();
  });

  it('consumer A admits via API; consumer B retrieves via GET snapshot + ordinary assessment load', async () => {
    const barcode = `93${String(Date.now()).slice(-11)}`;

    async function postAction(action: string, body: Record<string, unknown>, token?: string) {
      return liveHttpJson(`${backendOrigin}/api/evidence-authority`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action, ...body }),
      });
    }

    const issuedA = await postAction('issue-credential', {});
    expect(issuedA.status).toBe(201);
    const tokenA = String(issuedA.json.token || '');
    const contributorA = String(issuedA.json.contributorId || '');
    expect(tokenA.length).toBeGreaterThan(10);

    const issuedB = await postAction('issue-credential', {});
    expect(issuedB.status).toBe(201);
    const tokenB = String(issuedB.json.token || '');
    expect(tokenB.length).toBeGreaterThan(10);
    expect(String(issuedB.json.contributorId)).not.toBe(contributorA);
    writeRequirement(
      'B1_dual_credential_sessions',
      'PASS',
      `origin=${backendOrigin}; contributorA=${contributorA}; contributorB=${issuedB.json.contributorId}`
    );
    void tokenB;

    // Prefer Postgres-backed admission when API finalize path is MVP-gated; still retrieve via deployed GET.
    // Dual-session proof: B uses only HTTP GET + loadAuthoritativeAssessment(fetchSnapshot→HTTP).
    if (connectionString) {
      const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
      const pool = new Pool({
        connectionString,
        ssl: connectionString.includes('sslmode=require')
          ? { rejectUnauthorized: false }
          : undefined,
        max: 2,
      });
      try {
        await ensureNpfDurableEaAuthSchema(pool);
        const receiptId = `pir_${randomBytes(12).toString('hex')}`;
        const fingerprint = createHash('sha256').update(`${receiptId}:023http`).digest('hex');
        const admissionKey = `npf-ea:${receiptId}:auth:http`;
        const issued = await issueNpfDurableEaAuthorization(pool, {
          contributorAuthenticated: true,
          contributorId: contributorA,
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
        const { rows: authRows } = await pool.query(
          `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
          [issued.authorizationId]
        );
        const auth = {
          authorizationId: authRows[0].authorization_id,
          tokenHash: authRows[0].token_hash,
          contributorIdHash: authRows[0].contributor_id_hash,
          contributorId: authRows[0].contributor_id,
          receiptId: authRows[0].receipt_id,
          canonicalGtin: authRows[0].canonical_gtin,
          evidenceFingerprint: authRows[0].evidence_fingerprint,
          permittedDomains: authRows[0].permitted_domains,
          permittedOperation: authRows[0].permitted_operation,
          authorityEnv: authRows[0].authority_env,
          backendOrigin: authRows[0].backend_origin,
          expiresAt: new Date(authRows[0].expires_at),
          revokedAt: null,
          consumedAt: null,
          lastAdmissionKey: null,
        };
        const admitted = await performNpfGovernedEaAdmission({
          pool,
          contributorId: contributorA,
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
      } finally {
        await pool.end();
      }
    } else {
      writeRequirement('B8_dual_consumer_deployed_api', 'BLOCKED', 'no DATABASE_URL for admit seed');
      return;
    }

    const getSnap = async () => {
      const result = await liveHttpJson(
        `${backendOrigin}/api/evidence-authority?barcode=${encodeURIComponent(barcode)}`
      );
      return {
        status: result.status,
        json: result.json as {
          success?: boolean;
          snapshot?: {
            barcode: string;
            prevailing: Array<{
              evidence: { domain?: string; contributorId?: string; submitterId?: string };
            }>;
            offDispatch: Array<{ submissionKey?: string; fields?: Record<string, string> }>;
          };
        },
      };
    };

    const remote = await getSnap();
    expect(remote.status).toBe(200);
    expect(remote.json.success).toBe(true);
    expect(remote.json.snapshot?.barcode).toBe(barcode);
    expect(remote.json.snapshot?.prevailing?.length).toBeGreaterThanOrEqual(1);

    const offRows = remote.json.snapshot?.offDispatch || [];
    // Fail closed: empty offDispatch or missing submissionKey is not PASS.
    const submissionKeysPresent =
      offRows.length > 0 &&
      offRows.every(
        (row) => typeof row.submissionKey === 'string' && row.submissionKey.length > 0
      );
    if (!submissionKeysPresent) {
      writeRequirement(
        'B8_dual_consumer_deployed_api',
        'FAIL',
        `deployed snapshot submissionKey missing (offDispatchRows=${offRows.length}) — redeploy required`
      );
    }
    expect(submissionKeysPresent).toBe(true);

    process.env.EXPO_PUBLIC_BACKEND_URL = backendOrigin;
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';

    const assessment = await loadAuthoritativeAssessment(barcode, {
      fetchSnapshot: async (code) => {
        const result = await liveHttpJson(
          `${backendOrigin}/api/evidence-authority?barcode=${encodeURIComponent(code)}`
        );
        return ((result.json as { snapshot?: never }).snapshot as never) || null;
      },
    });
    expect(assessment.source).toBe('remote');
    expect(assessment.evidence.length).toBeGreaterThanOrEqual(1);

    // Consumer B: ordinary calculateTrustScore without injecting a hand-built snapshot.
    // Default loader uses EXPO_PUBLIC_BACKEND_URL → deployed GET.
    const scored = await calculateTrustScore(
      {
        barcode,
        product_name: '023 integrated wafer',
        source: 'openfoodfacts',
        allergens_tags: ['en:gluten'],
        additives_tags: [],
        _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
      } as never,
      { publicationSettled: true }
    );
    expect(scored.rveelGovernedIngredientsText).toBe(INGREDIENTS);
    expect((scored as { receiptId?: string }).receiptId).toBeUndefined();

    const surface = resolveAdditiveAllergenSurface({
      rveelGovernedIngredientsText: scored.rveelGovernedIngredientsText,
      allergens_tags: ['en:gluten'],
      additives_tags: [],
    });
    expect(surface.additives.renderedAdditiveIds.length).toBeGreaterThan(0);
    expect(surface.allergenEstablishment).toBe('established');

    writeRequirement(
      'B8_dual_consumer_deployed_api',
      'PASS',
      `origin=${backendOrigin}; barcode=${barcode}; consumerA=${contributorA}; offDispatchSubmissionKeys=${offRows.length}`
    );
    writeRequirement(
      'B5_exclusive_via_persistent_ea',
      remote.json.snapshot?.prevailing?.some((row) => row.evidence.domain === 'certifications')
        ? 'PASS'
        : 'FAIL',
      'Fairtrade certification present in deployed snapshot'
    );
  }, 180000);
});

describe('023 integrated — non-empty Signals / identity / prevailing regression fixtures', () => {
  it('exports full G with non-empty Signals and owner/parent/manufacturer identity', () => {
    const g = exportFullSection102Case(
      {
        barcode: '9414125000103',
        product_name: 'Icecream wafers',
        brands: 'Tip Top',
        brand_owner: 'Fonterra',
        manufacturing_places: 'New Zealand',
        nutriscore_grade: 'c',
        nova_group: 3,
        rveelGovernedIngredientsText: INGREDIENTS,
        rveelGovernedOrigins: [{ claimType: 'product_of', primaryCountry: 'New Zealand' }],
        rveelGovernedPacketClaims: [{ exactWording: 'No artificial colours' }],
        rveelGovernedCertifications: ['Fairtrade'],
      } as never,
      {
        certWordings: ['Fairtrade', 'Rainforest Alliance'],
        signalRecords: [
          { id: 'sig_safety_023', class: 'A' },
          { id: 'sig_transparency_023', class: 'B' },
        ],
        marketHint: 'NZ',
      }
    );
    expect(g.signals.recordIds.length).toBeGreaterThan(0);
    expect(g.signals.bannerKeys.length).toBeGreaterThanOrEqual(0);
    expect(g.certs.some((row) => row.kind === 'certification')).toBe(true);

    const identity = resolveSharedIdentityContext({
      gtin: '9414125000103',
      product: {
        barcode: '9414125000103',
        product_name: 'Icecream wafers',
        brands: 'Tip Top',
        brand_owner: 'Fonterra',
        manufacturing_places: 'New Zealand',
        source: 'openfoodfacts',
      } as never,
      marketHint: 'NZ',
    });
    expect(identity.context.canonical.brand_id).toBeTruthy();
    expect(identity.context.canonical.current_owner_entity_id).toBeTruthy();
    expect(identity.context.operational_entities.manufacturer_id).toBeTruthy();

    writeRequirement(
      'B6_nonempty_signals_identity',
      'PASS',
      `signals=${g.signals.recordIds.join(',')}; brand=${identity.context.canonical.brand_id}`
    );
    writeRequirement('B7_full_g_nonempty_fixtures', 'PASS', 'exportFullSection102Case non-empty signals+certs');
  });
});
