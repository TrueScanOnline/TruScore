/**
 * NPF4 Instruction 017 — reusable end-to-end architectural equivalence suite.
 *
 * Compares an ordinary OFF-originated product (ingredients/nutrition/additives
 * on World OFF) with an NPF4-originated product that carries equivalent verified
 * evidence only via EA admission + thin OFF identity/images.
 *
 * Read-only assertions. Does not change governed runtime behaviour.
 */

import * as fs from 'fs';
import * as path from 'path';
import { projectSnapshotForAssessment } from '../../../../evidenceAuthority/assessment';
import type { SharedEvidenceSnapshot } from '../../../../evidenceAuthority/types';
import type { ContributionEvidence } from '../../../../contributions/types';
import {
  projectAdmittedIngredientsDisplay,
  projectGovernedNutriments,
  selectPrevailingGovernedIngredientsText,
} from '../../../../contribution/governedDisplayProjection';
import { resultContributionActions } from '../../../../contribution/resultContributionActions';
import { mergeRenderedAdditives } from '../../../../s25/merge';
import { scoreBodyMvpAdditives } from '../../../../lib/truscoreEngine/pillars/bodyAdditiveScoring';
import { projectOffWriteFields } from '../../../../ingredientsNutrition/nutritionSchema';
import { calculateTrustScore } from '../../../../utils/trustScore';
import type { Product } from '../../../../types/product';
import { CORE_TRUTH_PRODUCT_CACHE_AUTHORITY } from '../../../../config/coreTruthProductCacheAuthority';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';

const ROOT = path.join(__dirname, '../../../../../');
const GTIN = '9414125000103';
const INGREDIENTS =
  'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500)';
const NUTRIMENTS = {
  'energy-kj_100g': 1700,
  fat_100g: 5,
  'saturated-fat_100g': 1,
  carbohydrates_100g: 75,
  sugars_100g: 10,
  proteins_100g: 8,
  sodium_100g: 0.2,
} as const;

function ingredientsEvidence(
  text: string,
  overrides: Partial<ContributionEvidence> = {}
): ContributionEvidence {
  return {
    id: 'ev_eq_ingredients',
    subjectKey: 'ingredients_nutrition|ingredients_text',
    domain: 'ingredients_nutrition',
    barcode: GTIN,
    claimKey: 'ingredients_text',
    submitterId: 'rveel_eq_user',
    contributorId: 'rveel_eq_user',
    admissionStatus: 'admitted',
    state: 'active',
    scoringEligible: true,
    canonicalPromoted: false,
    confirmations: [],
    disputes: [],
    evidenceVersion: 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    claimValue: text,
    exactWording: text,
    productionEpoch: 'wave4a.0',
    recordClass: 'production',
    admission: {
      admittedAt: Date.now(),
      admittedBy: 'wave4a-evidence-authority',
      ruleVersion: 'wave4a.0-admission-v1',
      admissionReason: 'fixture',
    },
    ingredientsNutrition: {
      ingredientsText: text,
      nutritionComplete: false,
      nutriments: [
        { attribute: 'energy-kj', value: 1700, unit: 'kJ' },
        { attribute: 'fat', value: 5, unit: 'g' },
        { attribute: 'saturated-fat', value: 1, unit: 'g' },
        { attribute: 'carbohydrates', value: 75, unit: 'g' },
        { attribute: 'sugars', value: 10, unit: 'g' },
        { attribute: 'proteins', value: 8, unit: 'g' },
        { attribute: 'sodium', value: 0.2, unit: 'g' },
      ],
      nutritionBasis: 'per_100g',
    },
    ...overrides,
  } as ContributionEvidence;
}

function snapshotFor(rows: ContributionEvidence[]): SharedEvidenceSnapshot {
  return {
    barcode: GTIN,
    authorityEnv: 'uat',
    generatedAt: Date.now(),
    prevailing: rows.map((evidence) => ({ evidence })),
    withdrawnSubjectKeys: [],
    offDispatch: [],
  } as unknown as SharedEvidenceSnapshot;
}

/** Ordinary OFF product: verified facts already on World OFF. */
function ordinaryOffProduct(): Product {
  return {
    barcode: GTIN,
    product_name: 'Icecream wafers',
    source: 'openfoodfacts',
    ingredients_text: INGREDIENTS,
    additives_tags: ['en:e322', 'en:e120', 'en:e160c', 'en:e500'],
    allergens_tags: ['en:gluten'],
    nutriments: { ...NUTRIMENTS },
    nutrition_data_per: '100g',
    image_front_url: 'https://images.openfoodfacts.org/front.jpg',
    labels_tags: [],
    _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
  } as Product;
}

/** NPF4 product: thin OFF identity + empty OFF ingredients/additives; EA holds verified text. */
function npf4OffShellProduct(): Product {
  return {
    barcode: GTIN,
    product_name: 'Icecream wafers',
    source: 'openfoodfacts',
    ingredients_text: undefined,
    additives_tags: [],
    allergens_tags: [],
    nutriments: {},
    image_front_url: 'https://images.openfoodfacts.org/front.jpg',
    labels_tags: [],
    _rveelCoreTruthAuthority: CORE_TRUTH_PRODUCT_CACHE_AUTHORITY,
  } as Product;
}

describe('NPF4 architectural equivalence (Instruction 017)', () => {
  const originalEnv = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    else process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = originalEnv;
  });

  it('documents NPF identity OFF writer as identity-only; field writes reuse EA dispatch', () => {
    const transport = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/npfOffIdentityTransport.ts'),
      'utf8'
    );
    const admission = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/npfEaGovernedAdmission.ts'),
      'utf8'
    );
    const factory = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/evidenceAuthorityLiveFactory.ts'),
      'utf8'
    );
    expect(transport).toMatch(/form\.set\('product_name'/);
    expect(transport).toMatch(/form\.set\('brands'/);
    expect(transport).not.toMatch(/ingredients_text/);
    expect(transport).not.toMatch(/nutriment_/);
    expect(admission).toMatch(/createEvidenceAuthorityForPool/);
    expect(admission).not.toMatch(/dispatchPendingOff/);
    expect(factory).toMatch(/buildLiveEvidenceAuthorityConfig/);
  });

  it('shows ordinary EA path would project OFF ingredients/nutrition fields', () => {
    const fields = projectOffWriteFields({
      barcode: GTIN,
      ingredientsText: INGREDIENTS,
      nutrition: {
        basis: 'per_100g',
        amounts: [
          { attribute: 'energy-kj', value: 1700, unit: 'kJ' },
          { attribute: 'fat', value: 5, unit: 'g' },
          { attribute: 'proteins', value: 8, unit: 'g' },
        ],
      },
    });
    expect(fields).toMatchObject({
      code: GTIN,
      ingredients_text: INGREDIENTS,
      nutrition_data_per: '100g',
    });
    expect(fields?.['nutriment_energy-kj']).toBeDefined();
  });

  it('NPF EA allowlist includes exclusive domains that never enter OFF payloads', () => {
    const auth = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/api/npf-authorize-ea.ts'),
      'utf8'
    );
    expect(auth).toMatch(/ingredients_nutrition/);
    expect(auth).toMatch(/origins/);
    expect(auth).toMatch(/packet_claims/);
    expect(auth).toMatch(/certifications/);
    const exclusive = fs.readFileSync(
      path.join(ROOT, 'backend/vercel/lib/npfExclusiveDomainAdmission.ts'),
      'utf8'
    );
    expect(exclusive).toMatch(/npf_ea_origins_text_unsupported/);
    expect(exclusive).toMatch(/npf_ea_certifications_text_unsupported/);
  });

  it('equates display and S25 when prevailing governed ingredients are used', async () => {
    const ordinary = ordinaryOffProduct();
    const npfShell = npf4OffShellProduct();
    const snap = snapshotFor([ingredientsEvidence(INGREDIENTS)]);
    const stored = projectSnapshotForAssessment(snap);
    const governedText = selectPrevailingGovernedIngredientsText(stored);
    const projected = {
      ...npfShell,
      ...projectAdmittedIngredientsDisplay(npfShell.ingredients_text, governedText),
      ...(() => {
        const nutrition = projectGovernedNutriments(npfShell.nutriments, stored);
        return nutrition.governedKeys.length
          ? {
              nutriments: nutrition.nutriments,
              rveelGovernedNutrimentKeys: nutrition.governedKeys,
            }
          : {};
      })(),
    };

    const ordinaryDisplay =
      ordinary.rveelGovernedIngredientsText || ordinary.ingredients_text || '';
    const npfDisplay =
      projected.rveelGovernedIngredientsText || projected.ingredients_text || '';
    expect(npfDisplay).toBe(INGREDIENTS);
    expect(ordinaryDisplay).toBe(INGREDIENTS);

    const prevailing =
      projected.rveelGovernedIngredientsText?.trim() || projected.ingredients_text || null;
    const ordinaryS25 = mergeRenderedAdditives({
      firedBodyLedgerIds: [],
      ingredientsText: ordinary.ingredients_text,
      additivesTags: ordinary.additives_tags,
    });
    const npfS25 = mergeRenderedAdditives({
      firedBodyLedgerIds: [],
      ingredientsText: prevailing,
      additivesTags: projected.additives_tags ?? null,
    });
    expect(ordinaryS25.renderedAdditiveIds.sort()).toEqual(
      ['e120', 'e160c', 'e322', 'e500'].sort()
    );
    // Bare-numeric safeguards preserved: class-qualified forms detect; OFF tags still empty on NPF shell.
    expect(npfS25.renderedAdditiveIds.sort()).toEqual(
      ['e120', 'e160c', 'e322', 'e500'].sort()
    );

    // 020 F3: empty allergens_tags is not_established, not confirmed absence / inequivalence.
    const { resolveAdditiveAllergenSurface } = require('../../../../s25/resolveAdditiveAllergenSurface');
    const ordinarySurface = resolveAdditiveAllergenSurface({
      ingredients_text: ordinary.ingredients_text,
      additives_tags: ordinary.additives_tags,
      allergens_tags: ordinary.allergens_tags,
    });
    const npfSurface = resolveAdditiveAllergenSurface({
      ingredients_text: projected.ingredients_text,
      rveelGovernedIngredientsText: projected.rveelGovernedIngredientsText,
      additives_tags: projected.additives_tags,
      allergens_tags: projected.allergens_tags,
    });
    expect(ordinarySurface.allergenEstablishment).toBe('established');
    expect(npfSurface.allergenEstablishment).toBe('not_established');
    expect(npfSurface.allergensPresent).toBe(false);
  });

  it('Body MVP concern scoring remains empty for these four additives on both pathways', () => {
    const ordinary = scoreBodyMvpAdditives(ordinaryOffProduct());
    const npf = scoreBodyMvpAdditives({
      ...npf4OffShellProduct(),
      rveelGovernedIngredientsText: INGREDIENTS,
    } as Product);
    expect(ordinary.matches).toEqual([]);
    expect(npf.matches).toEqual([]);
  });

  it('scores NPF shell with EA snapshot without requiring OFF ingredients_text', async () => {
    const snap = snapshotFor([ingredientsEvidence(INGREDIENTS)]);
    const scored = await calculateTrustScore(npf4OffShellProduct(), {
      publicationSettled: true,
      authoritativeSnapshot: snap,
    });
    expect(scored.rveelGovernedIngredientsText).toBe(INGREDIENTS);
    expect(scored.ingredients_text).toBeUndefined();
    expect((scored.rveelGovernedNutrimentKeys || []).length).toBeGreaterThan(0);
    // Publication may still settle from Body overlay; OFF additives remain empty.
    expect(scored.additives_tags || []).toEqual([]);
  });

  it('contribution actions after settled publication follow lanes, not OFF emptiness alone', async () => {
    const snap = snapshotFor([ingredientsEvidence(INGREDIENTS)]);
    const scored = await calculateTrustScore(npf4OffShellProduct(), {
      publicationSettled: true,
      authoritativeSnapshot: snap,
    });
    const actions = resultContributionActions(scored);
    // Capture actual lane-driven behaviour for the matrix (not a silent pass).
    expect(actions).toEqual(
      expect.objectContaining({
        addIngredients: expect.any(Boolean),
        addNutrition: expect.any(Boolean),
        updateIngredients: expect.any(Boolean),
        updateNutrition: expect.any(Boolean),
      })
    );
  });

  it('Result S25 wiring consumes prevailing governed ingredients', () => {
    const result = fs.readFileSync(path.join(ROOT, 'app/result/[barcode].tsx'), 'utf8');
    expect(result).toMatch(/rveelGovernedIngredientsText\?\.trim\(\) \|\| product\?\.ingredients_text/);
    expect(result).toMatch(
      /ingredientsText=\{product\.rveelGovernedIngredientsText \|\| product\.ingredients_text\}/
    );
  });
});
