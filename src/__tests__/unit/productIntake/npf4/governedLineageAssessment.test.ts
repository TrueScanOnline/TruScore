/**
 * F8 — Actual governed source-lineage assurance (Instruction 005).
 *
 * Three controlled scenarios exercise real projection + confirmation semantics
 * + scoring pathways without changing production governing rules.
 */

import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { projectSnapshotForAssessment } from '../../../../evidenceAuthority/assessment';
import type { SharedEvidenceSnapshot } from '../../../../evidenceAuthority/types';
import { confirmEvidence } from '../../../../contributions/lifecycle';
import type { ContributionEvidence } from '../../../../contributions/types';
import { calculateTrustScore } from '../../../../utils/trustScore';
import type { Product } from '../../../../types/product';
import { classifyNpfOffIdentityOutcome } from '../../../../../backend/vercel/lib/npfOffIdentityTransport';

function independentConfirmations(evidence: ContributionEvidence): number {
  const submitter = evidence.submitterId || evidence.contributorId;
  return evidence.confirmations.filter(c => c.contributorId !== submitter).length;
}

function ingredientsEvidence(
  overrides: Partial<ContributionEvidence> = {}
): ContributionEvidence {
  return {
    id: 'ev_user_ingredients',
    subjectKey: 'ingredients_nutrition|ingredients_text',
    domain: 'ingredients_nutrition',
    barcode: '9414125000103',
    submitterId: 'rveel_fixture_user',
    contributorId: 'rveel_fixture_user',
    admissionStatus: 'admitted',
    state: 'active',
    scoringEligible: false,
    canonicalPromoted: false,
    confirmations: [],
    disputes: [],
    evidenceVersion: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ingredientsNutrition: {
      ingredientsText: 'Oats, sugar',
      nutritionComplete: true,
      nutriments: { 'energy-kcal_100g': 380, fat_100g: 7, sugars_100g: 12, salt_100g: 0.2 },
    },
    ...overrides,
  } as ContributionEvidence;
}

function originsEvidence(overrides: Partial<ContributionEvidence> = {}): ContributionEvidence {
  return {
    id: 'ev_user_origins',
    subjectKey: 'origins|country_of_origin',
    domain: 'origins',
    barcode: '9414125000103',
    submitterId: 'rveel_fixture_user',
    contributorId: 'rveel_fixture_user',
    admissionStatus: 'admitted',
    state: 'active',
    scoringEligible: true,
    canonicalPromoted: false,
    confirmations: [],
    disputes: [],
    evidenceVersion: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    claimValue: 'New Zealand',
    ...overrides,
  } as ContributionEvidence;
}

function snapshotFor(
  evidenceRows: ContributionEvidence[],
  authorityEnv: 'uat' | 'production' = 'uat'
): SharedEvidenceSnapshot {
  return {
    barcode: '9414125000103',
    authorityEnv,
    generatedAt: Date.now(),
    prevailing: evidenceRows.map(evidence => ({ evidence })),
    offDispatch: [],
    withdrawnSubjectKeys: [],
  } as unknown as SharedEvidenceSnapshot;
}

function coreTruthProduct(overrides: Partial<Product> = {}): Product {
  return {
    barcode: '9414125000103',
    product_name: 'Fixture cereal',
    brands: 'Fixture brand',
    ingredients_text: 'Oats, sugar',
    nutriments: {
      'energy-kcal_100g': 380,
      fat_100g: 7,
      'saturated-fat_100g': 1,
      sugars_100g: 12,
      salt_100g: 0.2,
      proteins_100g: 10,
      carbohydrates_100g: 65,
      fiber_100g: 8,
    },
    nutrition_data_per: '100g',
    nutriscore_grade: 'b',
    ecoscore_grade: 'c',
    labels_tags: [],
    categories_tags: ['en:breakfast-cereals'],
    countries_tags: ['en:new-zealand'],
    _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
    ...overrides,
  } as Product;
}

describe('F8 governed lineage assessment — controlled A/B/C scenarios', () => {
  const originalEnv = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    else process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = originalEnv;
  });

  it('A: original user-contributed evidence projects; env mismatch fails closed', async () => {
    const userOnly = ingredientsEvidence();
    const snap = snapshotFor([userOnly]);
    const projected = projectSnapshotForAssessment(snap);
    expect(projected).toHaveLength(1);
    expect(projected[0].id).toBe('ev_user_ingredients');
    expect(independentConfirmations(projected[0])).toBe(0);

    expect(projectSnapshotForAssessment(snapshotFor([userOnly], 'production'))).toEqual([]);

    const scored = await calculateTrustScore(coreTruthProduct(), {
      publicationSettled: true,
      authoritativeSnapshot: snap,
    });
    expect(scored._rveelCoreTruthAuthority).toBe(CORE_TRUTH_PRODUCT_CACHE_AUTHORITY);
    expect(scored.trust_score === null || typeof scored.trust_score === 'number').toBe(true);
  });

  it('B: OFF reflection of same job is Class A only with Rveel proof; submitter cannot self-confirm', () => {
    const origins = originsEvidence();
    const selfAttempt = confirmEvidence(origins, 'rveel_fixture_user');
    expect(selfAttempt.ok).toBe(false);
    expect(selfAttempt.reason).toBe('submitter_cannot_confirm');
    expect(independentConfirmations(selfAttempt.evidence)).toBe(0);

    expect(
      classifyNpfOffIdentityOutcome({
        intent: { jobId: 'npfj_samejob', productName: 'Fixture cereal', brands: 'Fixture brand' },
        readback: {
          available: true,
          productName: 'Fixture cereal',
          brands: 'Fixture brand',
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: false,
        },
        rveelConfirmedSameJob: true,
      })
    ).toBe('A');

    expect(
      classifyNpfOffIdentityOutcome({
        intent: { jobId: 'npfj_samejob', productName: 'Fixture cereal', brands: 'Fixture brand' },
        readback: {
          available: true,
          productName: 'Fixture cereal',
          brands: 'Fixture brand',
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: false,
        },
        rveelConfirmedSameJob: false,
      })
    ).toBe('B');
  });

  it('C: independent confirmer changes corroboration vs A/B; conflicting OFF identity is Class C', () => {
    const origins = originsEvidence();
    const independent = confirmEvidence(origins, 'off_independent_editor');
    expect(independent.ok).toBe(true);
    expect(independentConfirmations(origins)).toBe(0);
    expect(independentConfirmations(independent.evidence)).toBe(1);

    expect(
      classifyNpfOffIdentityOutcome({
        intent: { jobId: 'npfj_npfjob', productName: 'Fixture cereal', brands: 'Fixture brand' },
        readback: {
          available: true,
          productName: 'Different established name',
          brands: 'Other brand',
          attributedEditor: 'off_independent_editor',
          lastModified: 1_700_000_000,
          retrievalFailed: false,
        },
        rveelConfirmedSameJob: false,
      })
    ).toBe('C');

    // Exact residual: if governance ever treated OFF reflection of the same
    // contributor as independent corroboration, that would be an additional RED
    // change. Current lifecycle correctly rejects submitter self-confirm.
    const self = confirmEvidence(origins, 'rveel_fixture_user');
    expect(self.ok).toBe(false);
  });

  it('compares source attribution / corroboration / scores across A/B/C without rule mutation', async () => {
    const a = ingredientsEvidence({ id: 'ev_a' });
    const bOrigins = originsEvidence({ id: 'ev_b' });
    const cOrigins = confirmEvidence(originsEvidence({ id: 'ev_c' }), 'off_independent_editor');

    const scoreA = await calculateTrustScore(coreTruthProduct({ product_name: 'A' }), {
      authoritativeSnapshot: snapshotFor([a]),
      publicationSettled: true,
    });
    const scoreB = await calculateTrustScore(coreTruthProduct({ product_name: 'B' }), {
      authoritativeSnapshot: snapshotFor([bOrigins]),
      publicationSettled: true,
    });
    const scoreC = await calculateTrustScore(coreTruthProduct({ product_name: 'C' }), {
      authoritativeSnapshot: snapshotFor([cOrigins.evidence]),
      publicationSettled: true,
    });

    expect(projectSnapshotForAssessment(snapshotFor([a]))[0].id).toBe('ev_a');
    expect(projectSnapshotForAssessment(snapshotFor([bOrigins]))[0].id).toBe('ev_b');
    expect(projectSnapshotForAssessment(snapshotFor([cOrigins.evidence]))[0].id).toBe('ev_c');

    for (const scored of [scoreA, scoreB, scoreC]) {
      expect(scored._rveelCoreTruthAuthority).toBe(CORE_TRUTH_PRODUCT_CACHE_AUTHORITY);
    }

    expect(independentConfirmations(bOrigins)).toBe(0);
    expect(independentConfirmations(cOrigins.evidence)).toBe(1);

    // Rateability / publication: Core Truth gate unchanged; NPF tables not in trustScore imports.
    const trustSrc = require('fs').readFileSync(
      require('path').join(__dirname, '../../../../utils/trustScore.ts'),
      'utf8'
    );
    expect(trustSrc).not.toMatch(/rveel_product_intake|npfPublication|npfEvidenceStore/);
  });
});
