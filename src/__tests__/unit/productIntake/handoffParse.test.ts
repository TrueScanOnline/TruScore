import {
  isSyntheticIntakeBarcode,
  parseIntakeNutritionText,
  parseIntakeOriginsText,
} from '../../../productIntake/handoffParse';
import { projectOffWriteFields } from '../../../ingredientsNutrition/nutritionSchema';
import { serializeNutritionForIntake, serializeOriginsForIntake } from '../../../contribution/unknownProductMode';

describe('intake handoff parsers', () => {
  it('round-trips structured nutrition serialization', () => {
    const text = serializeNutritionForIntake({
      basis: 'per_100g',
      amounts: {
        fat: '1.5',
        proteins: '2',
        carbohydrates: '50',
        sugars: '48',
        sodium: '10',
      },
      sodiumUnit: 'mg',
    });
    const parsed = parseIntakeNutritionText(text);
    expect(parsed?.basis).toBe('per_100g');
    expect(parsed?.amounts.some((row) => row.attribute === 'fat' && row.value === 1.5)).toBe(true);
    expect(parsed?.amounts.some((row) => row.attribute === 'sodium' && row.unit === 'mg')).toBe(true);
  });

  it('parses origin lines into structured EA claim types', () => {
    const text = serializeOriginsForIntake([
      {
        claimType: 'made_in',
        place: 'New Zealand',
        ingredient: '',
        percentage: '',
        percentageNotStated: true,
        qualifier: 'exactly',
        wording: '',
      },
    ]);
    const parsed = parseIntakeOriginsText(text);
    expect(parsed[0]?.claimType).toBe('made_in');
    expect(parsed[0]?.primaryCountry).toBe('New Zealand');
  });

  it('blocks synthetic barcodes from live OFF', () => {
    expect(isSyntheticIntakeBarcode('2099000000001')).toBe(true);
    expect(isSyntheticIntakeBarcode('9414125000103')).toBe(false);
  });
});

describe('OFF product_name identity projection', () => {
  it('includes product_name for authorised new-product create', () => {
    const fields = projectOffWriteFields({
      barcode: '9414125000103',
      productName: 'Founder Test Jam',
      ingredientsText: 'Sugar, Fruit',
    });
    expect(fields).toMatchObject({
      code: '9414125000103',
      product_name: 'Founder Test Jam',
      ingredients_text: 'Sugar, Fruit',
    });
  });

  it('allows product_name-only identity fields', () => {
    const fields = projectOffWriteFields({
      barcode: '9414125000103',
      productName: 'Founder Test Jam',
    });
    expect(fields).toEqual({
      code: '9414125000103',
      product_name: 'Founder Test Jam',
    });
  });
});

describe('handoff wiring contracts', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const REPO = path.join(__dirname, '../../../..');
  const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

  it('schedules post-receipt handoff without public barcode candidate lookup', () => {
    const api = read('backend/vercel/api/product-intake.ts');
    expect(api).toContain('scheduleHandoff');
    expect(api).toContain('runProductIntakeHandoff');
    expect(api).toContain('retryHandoff');
    expect(api).not.toMatch(/getIntakeByBarcode|findByBarcode/);
    expect(api).toContain('Never exposes uploaded photos as public URLs');
  });

  it('tracks EA and OFF ops independently with synthetic OFF safeguards', () => {
    const handoff = read('backend/vercel/lib/productIntakeHandoff.ts');
    expect(handoff).toContain('runEaHandoff');
    expect(handoff).toContain('dispatchPendingOff');
    expect(handoff).toContain('dispatchOffImage');
    expect(handoff).toContain('offLiveWriteGateFromEnv');
    expect(handoff).toContain('RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES');
    expect(handoff).toContain('pending_founder_live_approval');
    expect(handoff).toContain('product-intake:');
    const ea = read('backend/vercel/api/evidence-authority.ts');
    expect(ea).toContain('offLiveWriteGateFromEnv');
    const img = read('backend/vercel/lib/offImageDispatch.ts');
    expect(img).toContain('offLiveWriteGateFromEnv');
  });
});
