/**
 * NPF4 Instruction 020 — independent audit correctives (executable behavioural tests).
 */

import { projectOffWriteFields } from '../../../../ingredientsNutrition/nutritionSchema';
import { EvidenceAuthority } from '../../../../evidenceAuthority/authority';
import { MemoryAuthorityStore } from '../../../../evidenceAuthority/memoryStore';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import {
  intentFromOffDispatchFields,
  matchNpfOffFieldsReadback,
  offReadKeyForWriteField,
} from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import { publishNpfOffFieldsWithReadback } from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
import { buildNpfExclusiveDomainUnits } from '../../../../../backend/vercel/lib/npfExclusiveDomainAdmission';
import { assertIngredientsNutritionOffFieldsOnly } from '../../../../../backend/vercel/lib/evidenceAuthorityLiveFactory';
import { admissionKeyFromEaTrackDetail } from '../../../../../backend/vercel/lib/npfEaAdmissionRedeem';
import { resolveAdditiveAllergenSurface } from '../../../../s25/resolveAdditiveAllergenSurface';
import { calculateTrustScore } from '../../../../utils/trustScore';
import { projectSnapshotForAssessment } from '../../../../evidenceAuthority/assessment';
import type { SharedEvidenceSnapshot } from '../../../../evidenceAuthority/types';
import type { ContributionEvidence } from '../../../../contributions/types';
import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { compactSection102G } from '../../../../__tests__/helpers/section10_2CompactG';
import * as fs from 'fs';
import * as path from 'path';
import type { Pool } from 'pg';

const GTIN = '9414125000103';
const PACK_INGREDIENTS = 'Wheat flour, wheat Cornflour 322, salt, sugar, 120, 160c, 500';
const ROOT = path.join(__dirname, '../../../../../');

function complete020ApprovedFields(): Record<string, string> {
  return projectOffWriteFields({
    barcode: GTIN,
    ingredientsText: PACK_INGREDIENTS,
    nutrition: {
      basis: 'per_100g',
      nutritionComplete: true,
      amounts: [
        { attribute: 'energy-kj', value: 1500, unit: 'kJ' },
        { attribute: 'fat', value: 3.2, unit: 'g' },
        { attribute: 'saturated-fat', value: 1.1, unit: 'g' },
        { attribute: 'carbohydrates', value: 72.1, unit: 'g' },
        { attribute: 'sugars', value: 1.1, unit: 'g' },
        { attribute: 'proteins', value: 7.5, unit: 'g' },
        { attribute: 'sodium', value: 225, unit: 'mg' },
      ],
    },
  })!;
}

describe('020 F1 — OFF field read-back completion', () => {
  it('matches intent to read-back and fails on mismatch / empty / retrieval failure', () => {
    const fields = complete020ApprovedFields();
    const intent = intentFromOffDispatchFields([fields]);
    expect(intent.ingredientsText).toBe(PACK_INGREDIENTS);
    expect(intent.nutriments['carbohydrates_100g']).toBe(72.1);

    expect(
      matchNpfOffFieldsReadback(intent, {
        available: true,
        retrievalFailed: false,
        ingredientsText: PACK_INGREDIENTS,
        nutriments: { ...intent.nutriments },
        nutritionDataPer: '100g',
        nutrientUnits: { ...intent.units },
      }).ok
    ).toBe(true);

    expect(
      matchNpfOffFieldsReadback(intent, {
        available: true,
        retrievalFailed: false,
        ingredientsText: 'different',
        nutriments: { ...intent.nutriments },
        nutritionDataPer: '100g',
        nutrientUnits: { ...intent.units },
      })
    ).toMatchObject({ ok: false, reason: 'ingredients_mismatch' });

    expect(
      matchNpfOffFieldsReadback(intent, {
        available: false,
        retrievalFailed: true,
        ingredientsText: null,
        nutriments: {},
        nutritionDataPer: null,
        nutrientUnits: {},
      })
    ).toMatchObject({ ok: false, reason: 'retrieval_failed' });

    expect(
      matchNpfOffFieldsReadback(
        { ingredientsText: '', nutriments: {}, units: {}, requiredNutrientKeys: [] },
        {
          available: true,
          retrievalFailed: false,
          ingredientsText: '',
          nutriments: {},
          nutritionDataPer: null,
          nutrientUnits: {},
        }
      )
    ).toMatchObject({ ok: false, reason: 'intent_empty' });
  });

  it('maps write keys to OFF read keys', () => {
    expect(offReadKeyForWriteField('nutriment_carbohydrates', '100g')).toBe('carbohydrates_100g');
    expect(offReadKeyForWriteField('nutriment_fat_unit', '100g')).toBeNull();
  });
});

describe('020 F2 — admission separated from gated dispatch', () => {
  it('zero dispatch / unarmed gates leave publication incomplete', async () => {
    const approved = complete020ApprovedFields();
    const unarmed = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:test',
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '0',
        NPF_PUBLIC_OFF_WRITES: '0',
        NPF_PUBLIC_OFF_CONSENT: '0',
      } as NodeJS.ProcessEnv,
    });
    expect(unarmed.status).not.toBe('confirmed');
    expect(unarmed.detail).toMatch(/gates_unarmed|destination_blocked/);

    const zero = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:test',
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '1',
        NPF_PUBLIC_OFF_WRITES: '1',
        NPF_PUBLIC_OFF_CONSENT: '1',
        NPF_PUBLIC_OFF_ALLOW_BARCODE: GTIN,
        RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
      } as NodeJS.ProcessEnv,
      listDispatchRows: async () => [],
      dispatch: async () => ({ sent: 0, failed: 0 }),
    });
    expect(zero).toMatchObject({ status: 'manual_review', detail: 'npf_off_fields_zero_dispatch' });
  });

  it('failed dispatch and mismatched read-back stay incomplete', async () => {
    const approved = complete020ApprovedFields();
    const failed = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:test',
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '1',
        NPF_PUBLIC_OFF_WRITES: '1',
        NPF_PUBLIC_OFF_CONSENT: '1',
        NPF_PUBLIC_OFF_ALLOW_BARCODE: GTIN,
      } as NodeJS.ProcessEnv,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:test', status: 'pending', fields: approved },
      ],
      dispatch: async () => ({ sent: 0, failed: 1 }),
    });
    expect(failed.status).not.toBe('confirmed');

    const mismatch = await publishNpfOffFieldsWithReadback({
      pool: {} as Pool,
      barcode: GTIN,
      submissionKey: 'npf-ea:test',
      destination: 'public',
      approvedFields: approved,
      env: {
        OFF_LIVE_WRITE_EXECUTE: '1',
        NPF_PUBLIC_OFF_WRITES: '1',
        NPF_PUBLIC_OFF_CONSENT: '1',
        NPF_PUBLIC_OFF_ALLOW_BARCODE: GTIN,
      } as NodeJS.ProcessEnv,
      listDispatchRows: async () => [
        { submissionKey: 'npf-ea:test', status: 'pending', fields: approved },
      ],
      dispatch: async () => ({ sent: 1, failed: 0 }),
      readBack: async () => ({
        available: true,
        retrievalFailed: false,
        ingredientsText: 'OTHER',
        nutriments: {},
        nutritionDataPer: null,
        nutrientUnits: {},
      }),
    });
    expect(mismatch.status).toBe('mismatch');
  });

  it('parses admissionKey from EA track detail for submission-scoped dispatch', () => {
    expect(
      admissionKeyFromEaTrackDetail(
        'npf_ea_admission_confirmed;admissionKey=npf-ea:job:auth:fp'
      )
    ).toBe('npf-ea:job:auth:fp');
    expect(admissionKeyFromEaTrackDetail('npf_ea_admission_confirmed')).toBeNull();
  });
});

describe('020 F3 — additive/allergen consumption parity', () => {
  it('equates additive detection when prevailing ingredients match; empty allergens ≠ absence', () => {
    const classed =
      'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar';
    const ordinary = resolveAdditiveAllergenSurface({
      ingredients_text: classed,
      additives_tags: [],
      allergens_tags: ['en:gluten'],
    });
    const npf = resolveAdditiveAllergenSurface({
      ingredients_text: undefined,
      rveelGovernedIngredientsText: classed,
      additives_tags: [],
      allergens_tags: [],
    });

    expect(ordinary.additives.renderedAdditiveIds.sort()).toEqual(
      npf.additives.renderedAdditiveIds.sort()
    );
    expect(ordinary.additives.renderedAdditiveIds.sort()).toEqual([
      'e120',
      'e160c',
      'e322',
      'e500',
    ]);
    expect(npf.allergenEstablishment).toBe('not_established');
    expect(npf.allergensPresent).toBe(false);
    expect(ordinary.allergenEstablishment).toBe('established');
    expect(ordinary.allergensPresent).toBe(true);
  });

  it('never treats missing allergen tags as confirmed absence', () => {
    const surface = resolveAdditiveAllergenSurface({
      rveelGovernedIngredientsText: PACK_INGREDIENTS,
      allergens_tags: [],
    });
    expect(surface.allergenEstablishment).toBe('not_established');
    expect(surface.allergensPresent).toBe(false);
  });
});

describe('020 F4 — exclusive domain EA admission behavioural proofs', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('admits origins and packet claims to EA snapshot and never into OFF fields', async () => {
    const built = buildNpfExclusiveDomainUnits({
      barcode: GTIN,
      sessionId: 'sess_excl',
      unitIdBase: 'unit_excl',
      texts: {
        originsText: 'Product of: New Zealand',
        claimsText: 'No artificial colours',
        certificationsText: null,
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
    const { contributorId, token } = await authority.issueCredential();
    void token;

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
      idempotencyKey: `npf-excl-${Date.now()}`,
      barcode: GTIN,
      facts: built.facts.map((fact, i) => ({
        ...fact,
        finalizedAssetId: assetIds[i],
      })),
    });
    expect(submit.status).toBe('admitted');

    const snap = await authority.snapshot(GTIN);
    const domains = snap.prevailing.map((row) => row.evidence.domain);
    expect(domains).toEqual(expect.arrayContaining(['origins', 'packet_claims']));
    const origin = snap.prevailing.find((row) => row.evidence.domain === 'origins');
    expect(origin?.evidence.claimValue || origin?.evidence.originStructured?.primaryCountry).toMatch(
      /New Zealand/
    );
    const claim = snap.prevailing.find((row) => row.evidence.domain === 'packet_claims');
    expect(claim?.evidence.exactWording || claim?.evidence.claimValue).toBe('No artificial colours');

    for (const row of snap.offDispatch || []) {
      expect(assertIngredientsNutritionOffFieldsOnly(row.fields || {}).ok).toBe(true);
      expect(JSON.stringify(row.fields)).not.toMatch(/origins|packet_claims|certifications|No artificial/i);
    }
  });

  it('fails closed on unsupported certification wording (no silent drop)', () => {
    const bad = buildNpfExclusiveDomainUnits({
      barcode: GTIN,
      sessionId: 'sess',
      unitIdBase: 'u',
      texts: {
        originsText: null,
        claimsText: null,
        certificationsText: 'Not a real scheme XYZ',
      },
    });
    expect(bad.ok).toBe(false);
  });
});

describe('020 F5 — §10.2 compact-G baseline vs candidate', () => {
  it('candidate compact-G matches frozen baseline golden from protected tip', () => {
    const goldenPath = path.join(
      ROOT,
      'docs/uat/native-product-intake/evidence/npf4-020-audit-correctives/section10_2-baseline-golden.json'
    );
    const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8')) as Record<string, unknown>;
    const current = compactSection102G.exportAll();
    expect(current).toEqual(golden);
  });
});

describe('020 F6 — consumer independence from isolated receipt/cache', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  it('scores from ordinary OFF shell + EA snapshot without receipt or intake cache', async () => {
    const evidence: ContributionEvidence = {
      id: 'ev_indep',
      subjectKey: 'ingredients_nutrition|ingredients_text',
      domain: 'ingredients_nutrition',
      barcode: GTIN,
      claimKey: 'ingredients_text',
      submitterId: 'rveel_indep',
      contributorId: 'rveel_indep',
      admissionStatus: 'admitted',
      state: 'active',
      scoringEligible: true,
      canonicalPromoted: false,
      confirmations: [],
      disputes: [],
      evidenceVersion: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      productionEpoch: 'wave4a.0',
      recordClass: 'production',
      admission: {
        admittedAt: Date.now(),
        admittedBy: 'wave4a-evidence-authority',
        ruleVersion: 'wave4a.0-admission-v1',
        admissionReason: 'fixture',
      },
      ingredientsNutrition: {
        ingredientsText: PACK_INGREDIENTS,
        nutritionComplete: false,
        nutritionBasis: 'per_100g',
        nutriments: [
          { attribute: 'carbohydrates', value: 72.1, unit: 'g' },
          { attribute: 'energy-kj', value: 1500, unit: 'kJ' },
        ],
      },
    } as ContributionEvidence;

    const snap = {
      barcode: GTIN,
      authorityEnv: 'uat',
      generatedAt: Date.now(),
      prevailing: [{ evidence }],
      withdrawnSubjectKeys: [],
      offDispatch: [],
    } as unknown as SharedEvidenceSnapshot;

    const projected = projectSnapshotForAssessment(snap);
    expect(projected).toHaveLength(1);

    const scored = await calculateTrustScore(
      {
        barcode: GTIN,
        product_name: 'Icecream wafers',
        source: 'openfoodfacts',
        _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
      } as never,
      { publicationSettled: true, authoritativeSnapshot: snap }
    );
    expect(scored.rveelGovernedIngredientsText).toBe(PACK_INGREDIENTS);
    expect(scored.ingredients_text).toBeUndefined();
    // No NPF receipt fields required on the product object.
    expect((scored as { receiptId?: string }).receiptId).toBeUndefined();
  });
});

describe('020 F7 — wafer correction preserves pack wording', () => {
  it('proposal keeps exact ingredient order and only corrects carbohydrates to 72.1', () => {
    const proposal = JSON.parse(
      fs.readFileSync(
        path.join(
          ROOT,
          'docs/uat/native-product-intake/evidence/npf4-018-wafer-correction-proposal.json'
        ),
        'utf8'
      )
    );
    expect(proposal.proposedCorrection.ingredients_text).toBe(PACK_INGREDIENTS);
    expect(proposal.proposedCorrection.ingredients_text).not.toMatch(/emulsifier|colour \(|raising agent/i);
    expect(proposal.proposedCorrection.carbohydrates_correction.to).toBe(72.1);
    expect(proposal.proposedCorrection.nutrition_text).toMatch(/carbohydrates:\s*72\.1 g/);
    expect(proposal.externalWrites).toMatch(/BLOCKED|founder/i);
  });
});
