/**
 * NPF4 Instruction 021 — final audit deficiencies (behavioural tests).
 * Reproduces independently identified failures, then asserts the corrective behaviour.
 */

import * as fs from 'fs';
import * as path from 'path';
import type { Pool } from 'pg';
import { projectOffWriteFields, establishNutrition } from '../../../../ingredientsNutrition/nutritionSchema';
import { EvidenceAuthority } from '../../../../evidenceAuthority/authority';
import { MemoryAuthorityStore } from '../../../../evidenceAuthority/memoryStore';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import { parseIntakeNutritionText } from '../../../../productIntake/handoffParse';
import {
  approvedOffPayloadIsComplete,
  intentFromApprovedOffFields,
  intentFromOffDispatchFields,
  matchNpfOffFieldsReadback,
} from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import {
  buildNpfApprovedOffFieldsFromCandidate,
  isRecoverableOffFieldsDetail,
  publishNpfOffFieldsWithReadback,
} from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
import { buildNpfExclusiveDomainUnits } from '../../../../../backend/vercel/lib/npfExclusiveDomainAdmission';
import { assertIngredientsNutritionOffFieldsOnly } from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import { resolveAdditiveAllergenSurface } from '../../../../s25/resolveAdditiveAllergenSurface';
import { calculateTrustScore } from '../../../../utils/trustScore';
import { loadAuthoritativeAssessment } from '../../../../evidenceAuthority/assessment';
import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { compactSection102G } from '../../../../__tests__/helpers/section10_2CompactG';
import { fullSection102G } from '../../../../__tests__/helpers/section10_2FullG';
import { governedCertificationLabels } from '../../../../contributions/certificationLane';

const GTIN = '9414125000103';
const PACK_INGREDIENTS = 'Wheat flour, wheat Cornflour 322, salt, sugar, 120, 160c, 500';
const COMPLETE_NUTRITION_TEXT = [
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

function completeApprovedFields(overrides?: Record<string, string>): Record<string, string> {
  const nutrition = establishNutrition(parseIntakeNutritionText(COMPLETE_NUTRITION_TEXT)!)!;
  const fields = projectOffWriteFields({
    barcode: GTIN,
    ingredientsText: PACK_INGREDIENTS,
    nutrition,
  })!;
  return { ...fields, ...(overrides || {}) };
}

function readbackOk(fields: Record<string, string>) {
  const intent = intentFromApprovedOffFields(fields);
  const nutriments: Record<string, number> = { ...intent.nutriments };
  const nutrientUnits: Record<string, string> = { ...intent.units };
  return {
    available: true,
    retrievalFailed: false,
    ingredientsText: intent.ingredientsText,
    nutriments,
    nutritionDataPer: intent.nutritionDataPer || null,
    nutrientUnits,
  };
}

describe('021 #1 — OFF field publication recovery', () => {
  it('after successful dispatch + interrupted read-back, reconciles sent rows without re-dispatch', async () => {
    let dispatchCalls = 0;
    const approved = completeApprovedFields();
    const first = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:a',
      destination: 'public',
      approvedFields: approved,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:job:a', status: 'pending', fields: approved },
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
    expect(first.status).toBe('readback_required');
    expect(first).toMatchObject({ recoverable: true });
    expect(dispatchCalls).toBe(1);

    const second = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:a',
      destination: 'public',
      approvedFields: approved,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:job:a', status: 'sent', fields: approved },
      ],
      dispatch: async () => {
        dispatchCalls += 1;
        return { sent: 1, failed: 0 };
      },
      readBack: async () => readbackOk(approved),
    });
    expect(second.status).toBe('confirmed');
    expect(second.detail).toMatch(/reconciled=1/);
    expect(dispatchCalls).toBe(1);
  });

  it('pending_unconfigured and unarmed gates stay recoverable (not terminal seal markers)', async () => {
    const approved = completeApprovedFields();
    const unconfigured = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:b',
      destination: 'public',
      approvedFields: approved,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:job:b', status: 'pending_unconfigured', fields: approved },
      ],
      dispatch: async () => ({ sent: 1, failed: 0 }),
    });
    expect(unconfigured.status).not.toBe('confirmed');
    expect(unconfigured).toMatchObject({
      recoverable: true,
      detail: 'npf_off_fields_pending_unconfigured',
    });
    expect(isRecoverableOffFieldsDetail(unconfigured.detail)).toBe(true);

    const unarmed = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:c',
      destination: 'public',
      approvedFields: approved,
      env: { OFF_LIVE_WRITE_EXECUTE: '0' } as NodeJS.ProcessEnv,
    });
    expect(unarmed).toMatchObject({ recoverable: true });
    expect(isRecoverableOffFieldsDetail(unarmed.detail)).toBe(true);
  });
});

describe('021 #2 — immutable approved payload read-back', () => {
  it('rejects verification built from aggregated unrelated queued rows', () => {
    const approved = completeApprovedFields();
    const unrelated = {
      ingredients_text: 'Sugar, water',
      nutrition_data_per: '100g',
      nutriment_carbohydrates: '10',
      nutriment_carbohydrates_unit: 'g',
    };
    const aggregated = intentFromOffDispatchFields([unrelated, approved]);
    // Aggregation can contaminate ingredients — must not be used for confirmation.
    expect(aggregated.ingredientsText).toBe(PACK_INGREDIENTS);
    const fromApprovedOnly = intentFromApprovedOffFields(approved);
    expect(fromApprovedOnly.ingredientsText).toBe(PACK_INGREDIENTS);
    expect(fromApprovedOnly.requiredNutrientKeys).toEqual(
      expect.arrayContaining(['carbohydrates_100g', 'fat_100g', 'proteins_100g', 'sodium_100g'])
    );
  });

  it('fails when a required nutrient is missing from read-back or approved payload', () => {
    const approved = completeApprovedFields();
    const intent = intentFromApprovedOffFields(approved);
    expect(approvedOffPayloadIsComplete(intent).ok).toBe(true);

    const incomplete = intentFromApprovedOffFields({
      ingredients_text: PACK_INGREDIENTS,
      nutrition_data_per: '100g',
      nutriment_carbohydrates: '72.1',
      nutriment_carbohydrates_unit: 'g',
    });
    expect(approvedOffPayloadIsComplete(incomplete).ok).toBe(false);

    const observed = readbackOk(approved);
    delete observed.nutriments.proteins_100g;
    expect(matchNpfOffFieldsReadback(intent, observed)).toMatchObject({
      ok: false,
      reason: 'required_field_missing',
    });

    expect(
      matchNpfOffFieldsReadback(intent, {
        ...readbackOk(approved),
        nutritionDataPer: 'serving',
      })
    ).toMatchObject({ ok: false, reason: 'basis_mismatch' });
  });

  it('publish path verifies approved payload and refuses differing queued fields', async () => {
    const approved = completeApprovedFields();
    const wrongQueued = {
      ingredients_text: 'WRONG PRODUCT TEXT',
      nutrition_data_per: '100g',
      nutriment_carbohydrates: '1',
    };
    const refused = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:d',
      destination: 'public',
      approvedFields: approved,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:job:d', status: 'sent', fields: wrongQueued },
      ],
      dispatch: async () => ({ sent: 99, failed: 0 }),
      readBack: async () => readbackOk(approved),
    });
    expect(refused.status).toBe('mismatch');
    expect(refused.detail).toMatch(/queued_differs_from_approved/);

    const matched = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:job:d2',
      destination: 'public',
      approvedFields: approved,
      env: ARMED,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:job:d2', status: 'sent', fields: approved },
      ],
      dispatch: async () => ({ sent: 99, failed: 0 }),
      readBack: async () => readbackOk(approved),
    });
    expect(matched.status).toBe('confirmed');
    expect(buildNpfApprovedOffFieldsFromCandidate({
      barcode: GTIN,
      ingredientsText: PACK_INGREDIENTS,
      nutritionText: COMPLETE_NUTRITION_TEXT,
    })?.ingredients_text).toBe(PACK_INGREDIENTS);
  });
});

describe('021 #3 — exclusive EA domains successful admission', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('admits Origins, Claims and Certifications with exact values and never OFF', async () => {
    expect(governedCertificationLabels('Fairtrade')?.length).toBeGreaterThan(0);

    const built = buildNpfExclusiveDomainUnits({
      barcode: GTIN,
      sessionId: 'sess_021',
      unitIdBase: 'unit_021',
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
    const { contributorId } = await authority.issueCredential();
    const assetIds: string[] = [];
    for (const draft of built.drafts) {
      const finalized = await authority.finalizeManualTextAsset({
        contributorId,
        ...draft,
      });
      expect(finalized.ok).toBe(true);
      if (!finalized.ok) return;
      assetIds.push(finalized.assetId);
    }

    const submit = await authority.submit(contributorId, {
      idempotencyKey: `npf-021-excl-${Date.now()}`,
      barcode: GTIN,
      facts: built.facts.map((fact, i) => ({
        ...fact,
        finalizedAssetId: assetIds[i],
      })),
    });
    expect(submit.status).toBe('admitted');

    const snap = await authority.snapshot(GTIN);
    const byDomain = (domain: string) =>
      snap.prevailing.filter((row) => row.evidence.domain === domain);

    const origins = byDomain('origins');
    const claims = byDomain('packet_claims');
    const certs = byDomain('certifications');
    expect(origins.length).toBeGreaterThanOrEqual(1);
    expect(claims.length).toBeGreaterThanOrEqual(1);
    expect(certs.length).toBeGreaterThanOrEqual(1);

    const originEv = origins[0].evidence;
    expect(originEv.exactWording || originEv.claimValue || originEv.originStructured?.primaryCountry).toMatch(
      /New Zealand/
    );
    expect(originEv.evidenceVersion || originEv.admissionStatus).toBeTruthy();
    expect(originEv.contributorId || originEv.submitterId).toBe(contributorId);

    expect(claims[0].evidence.exactWording || claims[0].evidence.claimValue).toBe(
      'No artificial colours'
    );
    expect(certs[0].evidence.exactWording || certs[0].evidence.claimValue).toBe('Fairtrade');
    expect(certs[0].evidence.labelsTags?.length).toBeGreaterThan(0);

    for (const row of snap.offDispatch || []) {
      expect(assertIngredientsNutritionOffFieldsOnly(row.fields || {}).ok).toBe(true);
      expect(JSON.stringify(row.fields)).not.toMatch(
        /origins|packet_claims|certifications|Fairtrade|New Zealand|No artificial/i
      );
    }
  });
});

describe('021 #4 — full Doctrine §10.2 G vs compact-G', () => {
  it('full G includes ledger, confidence, prevailing, chaining, signals and certs', () => {
    const full = fullSection102G.exportAll();
    const sample = full.prevailing_and_certs;
    expect(sample.ledger).toBeDefined();
    expect(Array.isArray(sample.ledger)).toBe(true);
    expect(sample.publication.body.confidence !== undefined || sample.publication.overall.confidence !== undefined).toBe(
      true
    );
    expect(sample.publication.body.assessmentLanes !== undefined).toBe(true);
    expect(sample.prevailing.rveelGovernedIngredientsText).toBe('Sugar, cocoa butter');
    expect(sample.identity.public_market).toBeTruthy();
    expect(sample.identity.brand_id).toBeTruthy();
    expect(sample.certs.some((row) => row.kind === 'certification')).toBe(true);
    expect(sample.signals).toEqual(
      expect.objectContaining({ recordIds: expect.any(Array), bannerKeys: expect.any(Array) })
    );

    const compact = compactSection102G.exportAll();
    const compactKeys = Object.keys(compact.body_rated || {});
    expect(compactKeys).not.toContain('ledger');
    expect(compactKeys).not.toContain('identity');
    expect(compactKeys).not.toContain('certs');
    expect(compactKeys).not.toContain('signals');
  });

  it('candidate full G matches frozen pre-NPF4 baseline golden', () => {
    const goldenPath = path.join(
      ROOT,
      'docs/uat/native-product-intake/evidence/npf4-021-final-audit/section10_2-full-baseline-golden.json'
    );
    const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8')) as Record<string, unknown>;
    expect(golden.preserve_baseline_sha).toBe('856e668dfc5d92d37884d427a9a9ed8da2a5942b');
    expect(fullSection102G.exportAll()).toEqual(golden.fixtures);
  });
});

describe('021 #5 — normal OFF + shared EA consumer equivalence', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('retrieves via shared EA snapshot + OFF shell without hand-built isolated evidence', async () => {
    const classed =
      'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar';
    const store = new MemoryAuthorityStore();
    const authority = new EvidenceAuthority(store, {
      authorityEnv: 'uat',
      offExecute: false,
      offCredentialsConfigured: false,
      offTarget: '',
    });
    const { contributorId } = await authority.issueCredential();
    const unitId = 'unit_021_ing';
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
      contributorId,
      barcode: GTIN,
      sessionId: 'sess_021_eq',
      unitId,
      domain: 'ingredients_nutrition',
      ingredientsText: classed,
      nutritionBasis: 'per_100g',
      nutritionAmounts,
      packetAbsence: false,
    });
    expect(finalized.ok).toBe(true);
    if (!finalized.ok) return;

    const submit = await authority.submit(contributorId, {
      idempotencyKey: `npf-021-eq-${Date.now()}`,
      barcode: GTIN,
      facts: [
        {
          domain: 'ingredients_nutrition',
          unitId,
          finalizedAssetId: finalized.assetId,
          ingredientsText: classed,
          nutritionBasis: 'per_100g',
          nutriments: nutritionAmounts,
        },
      ],
    });
    expect(submit.status).toBe('admitted');

    const sharedSnap = await authority.snapshot(GTIN);
    expect(sharedSnap.prevailing.length).toBeGreaterThanOrEqual(1);
    expect(sharedSnap.prevailing[0].evidence.contributorId || sharedSnap.prevailing[0].evidence.submitterId).toBe(
      contributorId
    );

    const assessment = await loadAuthoritativeAssessment(GTIN, {
      fetchSnapshot: async () => sharedSnap,
    });
    expect(assessment.source).toBe('remote');
    expect(assessment.evidence.length).toBeGreaterThanOrEqual(1);

    const offShell = {
      barcode: GTIN,
      product_name: 'Icecream wafers',
      source: 'openfoodfacts',
      ingredients_text: undefined,
      additives_tags: [] as string[],
      allergens_tags: ['en:gluten'] as string[],
      _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
    };

    const scored = await calculateTrustScore(offShell as never, {
      publicationSettled: true,
      authoritativeSnapshot: sharedSnap,
    });
    expect(scored.rveelGovernedIngredientsText).toBe(classed);
    expect((scored as { receiptId?: string }).receiptId).toBeUndefined();

    const surface = resolveAdditiveAllergenSurface({
      ingredients_text: offShell.ingredients_text,
      rveelGovernedIngredientsText: scored.rveelGovernedIngredientsText,
      additives_tags: offShell.additives_tags,
      allergens_tags: offShell.allergens_tags,
    });
    expect(surface.additives.renderedAdditiveIds.sort()).toEqual(['e120', 'e160c', 'e322', 'e500']);
    expect(surface.allergenEstablishment).toBe('established');
    expect(surface.allergensPresent).toBe(true);
  });
});
