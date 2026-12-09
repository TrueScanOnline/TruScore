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

describe('OFF shared projection (baseline — no product_name identity create)', () => {
  it('projects ingredients without inventing product_name', () => {
    const fields = projectOffWriteFields({
      barcode: '9414125000103',
      ingredientsText: 'Sugar, Fruit',
    });
    expect(fields).toEqual({
      code: '9414125000103',
      ingredients_text: 'Sugar, Fruit',
    });
    expect(fields).not.toHaveProperty('product_name');
  });

  it('returns null when no scoring-eligible OFF fields are present', () => {
    expect(
      projectOffWriteFields({
        barcode: '9414125000103',
      })
    ).toBeNull();
  });
});

describe('handoff isolation contracts (architecture recovery)', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const REPO = path.join(__dirname, '../../../..');
  const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

  it('does not schedule or retry EA/OFF handoff from the candidate API', () => {
    const api = read('backend/vercel/api/product-intake.ts');
    expect(api).not.toContain('scheduleHandoff');
    expect(api).not.toContain('runProductIntakeHandoff');
    expect(api).toContain('retryHandoff');
    expect(api).toContain('retryIgnored');
    expect(api).toContain('assertUnknownProductForIntake');
    expect(api).not.toMatch(/getIntakeByBarcode|findByBarcode/);
    expect(api).toContain('Never exposes uploaded photos as public URLs');
    expect(api).toContain('handoffScheduled: false');
  });

  it('isolates handoff module from anonymous EA admission and live OFF', () => {
    const handoff = read('backend/vercel/lib/productIntakeHandoff.ts');
    expect(handoff).toContain('skipped_architecture_recovery');
    expect(handoff).not.toMatch(/\.issueCredential\s*\(|service\.issueCredential|finalizeManualTextAsset/);
    expect(handoff).not.toMatch(/new EvidenceAuthority|EvidenceAuthorityService/);
    expect(handoff).not.toContain('runEaHandoff');
    expect(handoff).not.toContain('dispatchPendingOff');
    expect(handoff).not.toContain('dispatchOffImage');
    // Shared OFF keep allowlist containment on image transport (not NPF elevated path).
    const img = read('backend/vercel/lib/offImageDispatch.ts');
    expect(img).toContain('offLiveWriteGateFromEnv');
    const ea = read('backend/vercel/api/evidence-authority.ts');
    expect(ea).toContain('offLiveWriteGateFromEnv');
  });
});
