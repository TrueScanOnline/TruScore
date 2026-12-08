import * as fs from 'fs';
import * as path from 'path';
import {
  buildUnknownProductDraft,
  unknownProductReadiness,
  validateUnknownProductForm,
  serializeNutritionForIntake,
} from '../../../contribution/unknownProductMode';
import { validateUnknownProductIntakeDraft } from '../../../productIntake/validation';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('unknown product mode readiness', () => {
  const basePhoto = {
    kind: 'front_of_pack' as const,
    localUri: 'file://front.jpg',
    mimeType: 'image/jpeg' as const,
    byteLength: 1200,
    base64: 'YWJjZA==',
  };

  it('blocks submit until all four mandatory sections are valid', () => {
    const incomplete = {
      barcode: '9414742000016',
      productName: '',
      ingredientsText: '',
      nutrition: { basis: 'per_100g' as const, amounts: {}, sodiumUnit: 'mg' as const },
      origins: [],
      claims: [],
      certifications: [],
      photos: [],
    };
    const readiness = unknownProductReadiness(incomplete);
    expect(readiness.allMandatory).toBe(false);
    expect(readiness.missing).toEqual(['name', 'photo', 'nutrition', 'ingredients']);
    expect(validateUnknownProductForm(incomplete).ok).toBe(false);

    const ready = {
      ...incomplete,
      productName: 'Test Jam',
      ingredientsText: 'Sugar, strawberries',
      nutrition: {
        basis: 'per_100g' as const,
        amounts: { fat: '0.1', proteins: '0.2', carbohydrates: '50', sugars: '48', sodium: '10' },
        sodiumUnit: 'mg' as const,
      },
      photos: [basePhoto],
    };
    expect(unknownProductReadiness(ready).allMandatory).toBe(true);
    const validated = validateUnknownProductForm(ready);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.payload.productName).toBe('Test Jam');
      expect(validated.payload.ingredientsText).toContain('Sugar');
      expect(validated.payload.nutritionText).toBeTruthy();
      expect(validated.payload.photos[0].kind).toBe('front_of_pack');
    }
  });

  it('allows empty optional origins and packet claims', () => {
    const draft = buildUnknownProductDraft({
      barcode: '9414742000016',
      productName: 'Test Jam',
      ingredientsText: 'Sugar',
      nutrition: {
        basis: 'per_100g',
        amounts: { fat: '1' },
        sodiumUnit: 'mg',
      },
      origins: [],
      claims: [],
      certifications: [],
      photos: [basePhoto],
    });
    expect(draft.originsText).toBe('');
    expect(draft.claimsText).toBe('');
    expect(validateUnknownProductIntakeDraft(draft).ok).toBe(true);
  });

  it('serializes structured nutrition into intake text', () => {
    const text = serializeNutritionForIntake({
      basis: 'per_100g',
      amounts: { fat: '1.5', proteins: '2' },
      sodiumUnit: 'mg',
    });
    expect(text).toMatch(/Basis: per_100g/);
    expect(text).toMatch(/fat:/);
    expect(text).toMatch(/proteins:/);
  });
});

describe('unknown product mode wiring', () => {
  const modal = read('src/components/PacketContributionModal.tsx');
  const result = read('app/result/[barcode].tsx');
  const recovery = read('src/components/productRecovery/ProductRecoveryState.tsx');

  it('extends PacketContributionModal with unknown_product mode and candidate intake submit', () => {
    expect(modal).toContain("'unknown_product'");
    expect(modal).toContain('unknown-product-section-nav');
    expect(modal).toContain('submitUnknownProductCandidate');
    expect(modal).toContain('submitProductIntake');
    expect(modal).toContain('onUnknownProductCandidateReceived');
    expect(modal).not.toMatch(/ManualProductEntryModal|manualProductService|\/api\/manual-products/);
  });

  it('routes Add this product into unknown_product mode of the existing modal', () => {
    expect(result).toContain("openContribution('ingredients', 'add', true, 'unknown_product')");
    expect(result).toContain('ProductIntakeSubmissionPreview');
    expect(result).toContain('product_intake_received');
    expect(recovery).not.toContain('NativeProductIntakeModal');
  });

  it('does not celebrate EA admission for unknown_product completion path', () => {
    expect(result).toContain("contributionEntryIntent === 'unknown_product'");
    expect(result).toContain('onUnknownProductCandidateReceived');
  });
});
