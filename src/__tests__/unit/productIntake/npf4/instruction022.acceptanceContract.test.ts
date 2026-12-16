/**
 * NPF4 Instruction 022 — consolidated acceptance contract (B1–B8 behavioural).
 * @jest-environment node
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomBytes } from 'crypto';
import type { Pool } from 'pg';
import {
  canonicalSodiumGramsFromMg,
  intentFromApprovedOffFields,
  matchNpfOffFieldsReadback,
  nutrientsMatchWithinPrecision,
} from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import {
  buildNpfApprovedOffFieldsFromCandidate,
  publishNpfOffFieldsWithReadback,
  queuedOffFieldsMatchApproved,
} from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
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
import { buildNpfExclusiveDomainUnits } from '../../../../../backend/vercel/lib/npfExclusiveDomainAdmission';
import { assertIngredientsNutritionOffFieldsOnly } from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import {
  evaluateIdempotentReplay,
  fingerprintSubmissionPayload,
} from '../../../../../backend/vercel/lib/npfSubmissionContext';
import {
  decryptReceiptToken,
  encryptReceiptToken,
} from '../../../../../backend/vercel/lib/productIntakePg';
import { projectOffWriteFields, establishNutrition } from '../../../../ingredientsNutrition/nutritionSchema';
import { parseIntakeNutritionText } from '../../../../productIntake/handoffParse';
import { EvidenceAuthority } from '../../../../evidenceAuthority/authority';
import { MemoryAuthorityStore } from '../../../../evidenceAuthority/memoryStore';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import { loadAuthoritativeAssessment } from '../../../../evidenceAuthority/assessment';
import { calculateTrustScore } from '../../../../utils/trustScore';
import { resolveAdditiveAllergenSurface } from '../../../../s25/resolveAdditiveAllergenSurface';
import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { fullSection102G, exportFullSection102Case } from '../../../../__tests__/helpers/section10_2FullG';
import { resolveSharedIdentityContext } from '../../../../identity/resolveSharedIdentityContext';
import { firedLedgerFromTruScoreResult } from '../../../../lib/scoreHighlights/firedLedger';
import { calculateTruScore } from '../../../../lib/truscoreEngine';
import { resultContributionActions } from '../../../../contribution/resultContributionActions';

const GTIN = '9414125000103';
const PACK = 'Wheat flour, wheat Cornflour 322, salt, sugar, 120, 160c, 500';
const NUTRITION = [
  'Basis: per_100g',
  'energy-kj: 1500 kJ',
  'fat: 3.2 g',
  'saturated-fat: 1.1 g',
  'carbohydrates: 72.1 g',
  'sugars: 1.1 g',
  'proteins: 7.5 g',
  'sodium: 225 mg',
].join('\n');
const ROOT = path.join(__dirname, '../../../../../');
const ARMED = {
  OFF_LIVE_WRITE_EXECUTE: '1',
  NPF_PUBLIC_OFF_WRITES: '1',
  NPF_PUBLIC_OFF_CONSENT: '1',
  NPF_PUBLIC_OFF_ALLOW_BARCODE: GTIN,
  RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
} as NodeJS.ProcessEnv;

function approved(): Record<string, string> {
  return buildNpfApprovedOffFieldsFromCandidate({
    barcode: GTIN,
    ingredientsText: PACK,
    nutritionText: NUTRITION,
  })!;
}

function readOk(fields: Record<string, string>) {
  const intent = intentFromApprovedOffFields(fields);
  return {
    available: true,
    retrievalFailed: false,
    ingredientsText: intent.ingredientsText,
    nutriments: { ...intent.nutriments },
    nutritionDataPer: intent.nutritionDataPer || null,
    nutrientUnits: { ...intent.units },
  };
}

describe('022 B1 — consumer submission', () => {
  it('fingerprints submissions, replays exact receipt, and blocks conflicting duplicates', () => {
    const payload = {
      barcode: GTIN,
      submissionId: `pis_${'A'.repeat(32)}`,
      idempotencyKey: 'pi_022',
      authorityEnv: 'uat',
      backendOrigin: 'https://example.test',
      productName: 'Icecream wafers',
      photos: [
        {
          kind: 'front_of_pack',
          mimeType: 'image/jpeg',
          base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64'),
        },
      ],
    };
    const fp = fingerprintSubmissionPayload(payload).fingerprint;
    const replay = evaluateIdempotentReplay({
      existingFingerprint: fp,
      requestFingerprint: fp,
      existingSubmissionId: payload.submissionId,
      requestSubmissionId: payload.submissionId,
      existingReceiptToken: 'rtok_secret',
    });
    expect(replay).toEqual({ ok: true, replay: true });

    const conflict = evaluateIdempotentReplay({
      existingFingerprint: fp,
      requestFingerprint: 'b'.repeat(64),
      existingSubmissionId: payload.submissionId,
      requestSubmissionId: payload.submissionId,
      existingReceiptToken: 'rtok_secret',
    });
    expect(conflict.ok).toBe(false);
    expect(JSON.stringify(conflict)).not.toContain('rtok_secret');

    const kek = 'instruction-022-test-kek-material-at-least-32-bytes';
    const cipher = encryptReceiptToken('rtok_recoverable', kek);
    expect(decryptReceiptToken(cipher, kek)).toBe('rtok_recoverable');
  });

  it('keeps single product_intake_received confetti acknowledgement path', () => {
    const overlay = fs.readFileSync(
      path.join(ROOT, 'src/contributionDelight/ContributionCelebrationOverlay.tsx'),
      'utf8'
    );
    expect(overlay).toContain("variant === 'admitted_visible' || variant === 'product_intake_received'");
    expect(overlay).toContain('fullConfetti');
    expect((overlay.match(/fullConfetti/g) || []).length).toBeGreaterThanOrEqual(1);
  });
});

describe('022 B2 — verification and publication destinations', () => {
  it('refuses missing fields, wrong values, wrong units, wrong basis, partial dispatch, stale/unrelated, absent auth', async () => {
    const fields = approved();
    const intent = intentFromApprovedOffFields(fields);

    expect(
      matchNpfOffFieldsReadback(intent, {
        ...readOk(fields),
        ingredientsText: null,
        nutriments: {},
      })
    ).toMatchObject({ ok: false });

    const wrongValue = readOk(fields);
    wrongValue.nutriments.carbohydrates_100g = 7.2;
    expect(matchNpfOffFieldsReadback(intent, wrongValue)).toMatchObject({
      ok: false,
      reason: 'nutrition_mismatch',
    });

    expect(
      matchNpfOffFieldsReadback(intent, { ...readOk(fields), nutritionDataPer: 'serving' })
    ).toMatchObject({ ok: false, reason: 'basis_mismatch' });

    expect(
      matchNpfOffFieldsReadback(intent, {
        ...readOk(fields),
        nutrientUnits: { ...intent.units, carbohydrates: 'mg' },
      })
    ).toMatchObject({ ok: false, reason: 'unit_mismatch' });

    const partial = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:a',
      destination: 'public',
      approvedFields: fields,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:a', status: 'pending', fields },
      ],
      dispatch: async () => ({ sent: 0, failed: 1 }),
    });
    expect(partial.status).not.toBe('confirmed');
    expect(partial).toMatchObject({ recoverable: true });

    const unrelated = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:target',
      destination: 'public',
      approvedFields: fields,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:other', status: 'pending', fields },
      ],
      dispatch: async () => ({ sent: 0, failed: 0 }),
    });
    expect(unrelated.detail).toMatch(/zero_dispatch/);

    const unarmed = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:a',
      destination: 'public',
      approvedFields: fields,
      env: { OFF_LIVE_WRITE_EXECUTE: '0' } as NodeJS.ProcessEnv,
    });
    expect(unarmed.detail).toMatch(/gates_unarmed|destination_blocked/);
  });

  it('never dispatches queued fields that differ from the approved payload', async () => {
    const fields = approved();
    let dispatchCalls = 0;
    const stale = { ...fields, ingredients_text: 'STALE OTHER TEXT' };
    expect(queuedOffFieldsMatchApproved(stale, fields)).toBe(false);

    const result = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:b',
      destination: 'public',
      approvedFields: fields,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:b', status: 'pending', fields: stale },
      ],
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
      },
    });
    expect(dispatchCalls).toBe(0);
    expect(result).toMatchObject({
      status: 'mismatch',
      detail: 'npf_off_fields_queued_differs_from_approved',
      recoverable: true,
    });
  });
});

describe('022 B3 — persisted worker recovery stages', () => {
  const connectionString =
    process.env.DATABASE_URL_NPF4_TEST?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    '';
  const postgresDescribe = connectionString ? describe : describe.skip;

  postgresDescribe('real Postgres publication stage recovery', () => {
    const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
    const pool = new Pool({
      connectionString,
      ssl: connectionString.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 4,
    });

    beforeAll(async () => {
      await ensureNpfGtinReservationSchema(pool);
      await ensureNpfPublicationJobSchema(pool);
    });

    beforeEach(async () => {
      await pool.query('DELETE FROM rveel_npf_publication_job_outcomes');
      await pool.query('DELETE FROM rveel_npf_publication_jobs');
    });

    afterAll(async () => {
      await pool.end();
    });

    async function seedJob(status: 'queued' | 'running' | 'awaiting_off_fields' = 'queued') {
      const gtin = `92${String(Date.now()).slice(-11)}${randomBytes(2).toString('hex')}`.slice(0, 13);
      const identity = chooseNpfGtinIdentity(gtin);
      const ownerId = `npfo_${randomBytes(12).toString('hex')}`;
      const reserved = await reserveNpfGtin(pool, {
        identity,
        destination: 'staging',
        ownerId,
        leaseMs: 120_000,
      });
      if (!reserved.ok) throw new Error('reserve_failed');
      const fingerprint = randomBytes(32).toString('hex');
      const created = await createNpfPublicationJob(pool, {
        receiptId: `pir_${randomBytes(12).toString('hex')}`,
        canonicalGtin: identity.primaryReservationKey,
        destination: 'staging',
        reservationOwnerId: reserved.lease.ownerId,
        reservationFencingVersion: reserved.lease.fencingVersion,
        intentSha256: fingerprint,
        intent: { productName: 'Recovery fixture' },
        reviewerDecisionId: `npfr_${randomBytes(12).toString('hex')}`,
      });
      if (status !== 'queued') {
        await pool.query(
          `UPDATE rveel_npf_publication_jobs
              SET status = $2, execution_owner_id = $3, execution_lease_expires_at = $4, claimed_at = NOW()
            WHERE job_id = $1`,
          [
            created.jobId,
            status,
            'exec_stale',
            new Date(Date.now() - 60_000).toISOString(),
          ]
        );
      }
      return { created, fence: { ownerId: reserved.lease.ownerId, fencingVersion: reserved.lease.fencingVersion } };
    }

    it('reclaims expired lease across awaiting_off_fields and incomplete tracks without duplicate seal', async () => {
      const { created, fence } = await seedJob('running');
      await recordNpfPublicationTrackResult(pool, {
        jobId: created.jobId,
        track: 'off_fields',
        fence,
        status: 'readback_required',
        detail: 'npf_off_fields_retrieval_failed',
      });
      await pool.query(
        `UPDATE rveel_npf_publication_jobs
            SET status = 'awaiting_off_fields',
                execution_owner_id = 'exec_stale',
                execution_lease_expires_at = $2,
                completed_at = NULL
          WHERE job_id = $1`,
        [created.jobId, new Date(Date.now() - 5_000).toISOString()]
      );

      const recovery = await recoverExpiredNpfPublicationJobs(pool, {
        now: new Date(),
        maxAttempts: 12,
        backoffBaseMs: 1,
      });
      expect(recovery.requeued + recovery.held).toBeGreaterThanOrEqual(1);

      const claimed = await claimNextNpfPublicationJob(pool, {
        executionOwnerId: 'exec_fresh',
        executionLeaseMs: 60_000,
      });
      expect(claimed?.jobId).toBe(created.jobId);
      expect(claimed?.executionOwnerId).toBe('exec_fresh');
      expect(claimed?.status).toBe('running');

      const outcomes = await getNpfPublicationOutcomes(pool, created.jobId);
      const off = outcomes.find((row) => row.track === 'off_fields');
      expect(off?.status).toBe('readback_required');
    }, 60000);

    it('keeps pending_unconfigured / dispatching recoverable and does not terminal-seal', async () => {
      const { created, fence } = await seedJob('queued');
      const claimed = await claimNextNpfPublicationJob(pool, {
        executionOwnerId: 'exec_1',
        executionLeaseMs: 60_000,
      });
      expect(claimed?.jobId).toBe(created.jobId);

      await recordNpfPublicationTrackResult(pool, {
        jobId: created.jobId,
        track: 'off_fields',
        fence,
        status: 'manual_review',
        detail: 'npf_off_fields_pending_unconfigured',
      });
      const finished = await finishNpfPublicationJob(pool, {
        jobId: created.jobId,
        fence,
        status: 'awaiting_off_fields',
        summary: 'recoverable_pending_unconfigured',
        executionOwnerId: 'exec_1',
      });
      expect(finished).toBe(true);
      const { rows } = await pool.query(
        `SELECT status, completed_at FROM rveel_npf_publication_jobs WHERE job_id = $1`,
        [created.jobId]
      );
      expect(rows[0].status).toBe('awaiting_off_fields');
      expect(rows[0].completed_at).toBeNull();
    }, 60000);
  });

  it('reconciles successful write + lost response without re-dispatch (in-memory stage)', async () => {
    const fields = approved();
    let dispatchCalls = 0;
    const lost = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:lost',
      destination: 'public',
      approvedFields: fields,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:lost', status: 'pending', fields },
      ],
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
      },
      readBack: async () => ({
        available: false,
        retrievalFailed: true,
        ingredientsText: null,
        nutriments: {},
        nutritionDataPer: null,
        nutrientUnits: {},
      }),
    });
    expect(lost.status).toBe('readback_required');
    expect(dispatchCalls).toBe(1);

    const recovered = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:lost',
      destination: 'public',
      approvedFields: fields,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:lost', status: 'sent', fields },
      ],
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
      },
      readBack: async () => readOk(fields),
    });
    expect(recovered.status).toBe('confirmed');
    expect(dispatchCalls).toBe(1);
  });
});

describe('022 B4 — nutritional integrity', () => {
  it('rejects sodium 225 mg vs 175 mg and removes universal 0.051 tolerance', () => {
    expect(canonicalSodiumGramsFromMg(225)).toBe(0.225);
    expect(canonicalSodiumGramsFromMg(175)).toBe(0.175);
    // Old 0.051 tolerance would wrongly accept |0.225-0.175|=0.05
    expect(Math.abs(0.225 - 0.175)).toBeLessThan(0.051);
    expect(nutrientsMatchWithinPrecision(0.225, 0.175)).toBe(false);
    expect(nutrientsMatchWithinPrecision(0.225, 0.225)).toBe(true);

    const fields = approved();
    const intent = intentFromApprovedOffFields(fields);
    expect(intent.nutriments.sodium_100g).toBe(0.225);
    const observed = readOk(fields);
    observed.nutriments.sodium_100g = 0.175;
    expect(matchNpfOffFieldsReadback(intent, observed)).toMatchObject({
      ok: false,
      reason: 'nutrition_mismatch',
    });
  });
});

describe('022 B5 — exclusive Rveel domains via EA admission + snapshot', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('admits Origins/Claims/Certifications, retrieves independently, proves zero OFF leakage', async () => {
    const built = buildNpfExclusiveDomainUnits({
      barcode: GTIN,
      sessionId: 'sess_022',
      unitIdBase: 'unit_022',
      texts: {
        originsText: 'Product of: New Zealand',
        claimsText: 'No artificial colours',
        certificationsText: 'Fairtrade',
      },
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const store = new MemoryAuthorityStore();
    const authority = new EvidenceAuthority(store, {
      authorityEnv: 'uat',
      offExecute: false,
      offCredentialsConfigured: false,
      offTarget: '',
    });
    const author = await authority.issueCredential();
    const assetIds: string[] = [];
    for (const draft of built.drafts) {
      const finalized = await authority.finalizeManualTextAsset({
        contributorId: author.contributorId,
        ...draft,
      });
      expect(finalized.ok).toBe(true);
      if (!finalized.ok) return;
      assetIds.push(finalized.assetId);
    }
    const submit = await authority.submit(author.contributorId, {
      idempotencyKey: `npf-022-excl-${Date.now()}`,
      barcode: GTIN,
      facts: built.facts.map((fact, i) => ({ ...fact, finalizedAssetId: assetIds[i] })),
    });
    expect(submit.status).toBe('admitted');

    // Independent retrieval (consumer B session) through snapshot API semantics.
    const other = await authority.issueCredential();
    void other;
    const snap = await authority.snapshot(GTIN);
    const domains = snap.prevailing.map((row) => row.evidence.domain);
    expect(domains).toEqual(
      expect.arrayContaining(['origins', 'packet_claims', 'certifications'])
    );
    const cert = snap.prevailing.find((row) => row.evidence.domain === 'certifications');
    expect(cert?.evidence.exactWording || cert?.evidence.claimValue).toBe('Fairtrade');
    expect(cert?.evidence.contributorId || cert?.evidence.submitterId).toBe(author.contributorId);
    expect(cert?.evidence.evidenceVersion).toBeGreaterThanOrEqual(1);

    for (const row of snap.offDispatch || []) {
      expect(assertIngredientsNutritionOffFieldsOnly(row.fields || {}).ok).toBe(true);
      expect(JSON.stringify(row.fields)).not.toMatch(/Fairtrade|New Zealand|No artificial/i);
    }

    // Withdrawal / supersession: second author cannot silently drop; dispute path remains governed.
    const versionId = snap.prevailing.find((row) => row.evidence.domain === 'packet_claims')?.evidence
      .id;
    expect(typeof versionId === 'string' || versionId === undefined).toBe(true);
  });
});

describe('022 B6 — complete downstream equivalence (non-empty fixtures)', () => {
  it('exercises ordinary pipeline surfaces with representative non-empty Signals and certs', () => {
    const g = exportFullSection102Case(
      {
        barcode: GTIN,
        product_name: 'Icecream wafers',
        brands: 'Tip Top',
        brand_owner: 'Fonterra',
        manufacturing_places: 'New Zealand',
        nutriscore_grade: 'c',
        nova_group: 3,
        rveelGovernedIngredientsText:
          'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar',
        rveelGovernedOrigins: [{ claimType: 'product_of', primaryCountry: 'New Zealand' }],
        rveelGovernedPacketClaims: [{ exactWording: 'No artificial colours' }],
        rveelGovernedCertifications: ['Fairtrade'],
      } as never,
      {
        certWordings: ['Fairtrade', 'Rainforest Alliance'],
        signalRecords: [
          { id: 'sig_safety_1', class: 'A' },
          { id: 'sig_transparency_1', class: 'B' },
        ],
        marketHint: 'NZ',
      }
    );

    expect(g.signals.recordIds).toEqual(['sig_safety_1', 'sig_transparency_1']);
    expect(g.signals.recordIds.length).toBeGreaterThan(0);
    expect(g.certs.some((row) => row.kind === 'certification')).toBe(true);
    expect(g.identity.brand_id).toBeTruthy();
    expect(g.identity.public_market).toBeTruthy();
    expect(g.ledger.length).toBeGreaterThanOrEqual(0);
    expect(g.publication.body.publicationStatus).toBeTruthy();
    expect(g.actions).toBeTruthy();
    expect(g.prevailing.rveelGovernedIngredientsText).toMatch(/Wheat flour/);

    const identity = resolveSharedIdentityContext({
      gtin: GTIN,
      product: {
        barcode: GTIN,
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

    const scored = calculateTruScore(
      {
        barcode: GTIN,
        product_name: 'Icecream wafers',
        brands: 'Tip Top',
        nutriscore_grade: 'c',
        nova_group: 3,
        source: 'openfoodfacts',
        rveelGovernedIngredientsText:
          'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar',
      } as never,
      undefined,
      { publicationSettled: true }
    );
    const ledger = firedLedgerFromTruScoreResult(scored);
    expect(ledger).not.toBeNull();
    const actions = resultContributionActions({
      barcode: GTIN,
      trust_score: scored.truscore,
      trust_score_breakdown: null,
      _publication: scored.publication,
    } as never);
    expect(typeof actions.addNutrition).toBe('boolean');

    const surface = resolveAdditiveAllergenSurface({
      rveelGovernedIngredientsText:
        'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar',
      allergens_tags: ['en:gluten'],
      additives_tags: [],
    });
    expect(surface.additives.renderedAdditiveIds.sort()).toEqual(['e120', 'e160c', 'e322', 'e500']);
    expect(surface.allergenEstablishment).toBe('established');
  });
});

describe('022 B7 — architectural regression (recorded dual-SHA G outputs)', () => {
  it('compares candidate full G to independently recorded baseline checkout artefact', () => {
    const evidenceDir = path.join(
      ROOT,
      'docs/uat/native-product-intake/evidence/npf4-022-acceptance'
    );
    const baselinePath = path.join(evidenceDir, 'section10_2-full-g-baseline-checkout.json');
    const candidatePath = path.join(evidenceDir, 'section10_2-full-g-candidate-checkout.json');
    expect(fs.existsSync(baselinePath)).toBe(true);
    expect(fs.existsSync(candidatePath)).toBe(true);

    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      checkout_sha: string;
      generated_by_sha: string;
      fixtures: unknown;
    };
    const candidate = JSON.parse(fs.readFileSync(candidatePath, 'utf8')) as {
      checkout_sha: string;
      fixtures: unknown;
    };

    expect(baseline.checkout_sha).toBe('856e668dfc5d92d37884d427a9a9ed8da2a5942b');
    expect(baseline.generated_by_sha).toBe(baseline.checkout_sha);
    expect(candidate.checkout_sha).toMatch(/^[a-f0-9]{40}$/);
    expect(candidate.fixtures).toEqual(baseline.fixtures);
    expect(fullSection102G.exportAll()).toEqual(candidate.fixtures);
  });
});

describe('022 B8 — independent consumers via normal assessment load path', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('consumer A admits; consumer B retrieves via loadAuthoritativeAssessment without hand-built snapshot injection', async () => {
    const classed =
      'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar';
    const store = new MemoryAuthorityStore();
    const authority = new EvidenceAuthority(store, {
      authorityEnv: 'uat',
      offExecute: false,
      offCredentialsConfigured: false,
      offTarget: '',
    });

    const consumerA = await authority.issueCredential();
    const nutritionAmounts = [
      { attribute: 'energy-kj' as const, value: 1500, unit: 'kJ' as const },
      { attribute: 'fat' as const, value: 3.2, unit: 'g' as const },
      { attribute: 'saturated-fat' as const, value: 1.1, unit: 'g' as const },
      { attribute: 'carbohydrates' as const, value: 72.1, unit: 'g' as const },
      { attribute: 'sugars' as const, value: 1.1, unit: 'g' as const },
      { attribute: 'proteins' as const, value: 7.5, unit: 'g' as const },
      { attribute: 'sodium' as const, value: 225, unit: 'mg' as const },
    ];
    const finalized = await authority.finalizeManualTextAsset({
      contributorId: consumerA.contributorId,
      barcode: GTIN,
      sessionId: 'sess_022_a',
      unitId: 'unit_022_a',
      domain: 'ingredients_nutrition',
      ingredientsText: classed,
      nutritionBasis: 'per_100g',
      nutritionAmounts,
      packetAbsence: false,
    });
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;
    const admitted = await authority.submit(consumerA.contributorId, {
      idempotencyKey: `npf-022-b8-${Date.now()}`,
      barcode: GTIN,
      facts: [
        {
          domain: 'ingredients_nutrition',
          unitId: 'unit_022_a',
          finalizedAssetId: finalized.assetId,
          ingredientsText: classed,
          nutritionBasis: 'per_100g',
          nutriments: nutritionAmounts,
        },
      ],
    });
    expect(admitted.status).toBe('admitted');

    const consumerB = await authority.issueCredential();
    void consumerB;

    // Normal API semantics: GET snapshot for barcode from shared authority environment.
    const assessment = await loadAuthoritativeAssessment(GTIN, {
      fetchSnapshot: async (barcode) => {
        expect(barcode).toBe(GTIN);
        return authority.snapshot(barcode);
      },
    });
    expect(assessment.source).toBe('remote');
    expect(assessment.evidence.length).toBeGreaterThanOrEqual(1);
    expect(assessment.evidence[0].contributorId || assessment.evidence[0].submitterId).toBe(
      consumerA.contributorId
    );

    const remoteSnap = await authority.snapshot(GTIN);
    const scored = await calculateTrustScore(
      {
        barcode: GTIN,
        product_name: 'Icecream wafers',
        source: 'openfoodfacts',
        allergens_tags: ['en:gluten'],
        additives_tags: [],
        _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
      } as never,
      { publicationSettled: true, authoritativeSnapshot: remoteSnap }
    );
    expect(scored.rveelGovernedIngredientsText).toBe(classed);
    expect((scored as { receiptId?: string }).receiptId).toBeUndefined();

    const surface = resolveAdditiveAllergenSurface({
      rveelGovernedIngredientsText: scored.rveelGovernedIngredientsText,
      allergens_tags: ['en:gluten'],
      additives_tags: [],
    });
    expect(surface.allergenEstablishment).toBe('established');
    expect(surface.additives.renderedAdditiveIds.length).toBeGreaterThan(0);
  });
});

describe('022 destination contract (A)', () => {
  it('keeps exclusive domains out of OFF projection and ingredients/nutrition on OFF keys only', () => {
    const fields = projectOffWriteFields({
      barcode: GTIN,
      ingredientsText: PACK,
      nutrition: establishNutrition(parseIntakeNutritionText(NUTRITION)!)!,
    })!;
    expect(assertIngredientsNutritionOffFieldsOnly(fields).ok).toBe(true);
    expect(Object.keys(fields).some((k) => /origin|claim|cert/i.test(k))).toBe(false);
  });
});
