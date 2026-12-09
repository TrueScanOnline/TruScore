/**
 * Server product-intake mandatory validation + security helpers.
 *
 * @jest-environment node
 */
import {
  cleanIntakeText,
  isMeaningfulNutritionText,
  validateIntakeMandatoryTexts,
  validateIntakePhotos,
} from '../../../../backend/vercel/lib/productIntakeValidation';
import { evaluateIdempotentReplay } from '../../../../backend/vercel/lib/npfSubmissionContext';
import { hashReceiptToken, newReceiptPair } from '../../../../backend/vercel/lib/productIntakePg';

const FRONT_BYTES = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('front-pack-bytes-v1'),
]);
const OTHER_BYTES = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('ingredients-panel-bytes'),
]);
const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('nutrition-panel-bytes'),
]);
const FRONT_B64 = FRONT_BYTES.toString('base64');
const OTHER_B64 = OTHER_BYTES.toString('base64');

const NUTRITION_OK =
  'Basis: per_100g\nfat: 1.5 g\nproteins: 2 g\ncarbohydrates: 50 g\nsugars: 48 g\nsodium: 10 mg';

function frontPhoto() {
  return { kind: 'front_of_pack', mimeType: 'image/jpeg', base64: FRONT_B64 };
}

describe('server mandatory field rejection', () => {
  it('rejects missing product name', () => {
    const result = validateIntakeMandatoryTexts({
      productName: '   ',
      ingredientsText: 'Sugar',
      nutritionText: NUTRITION_OK,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/product name/i);
  });

  it('rejects missing ingredients', () => {
    const result = validateIntakeMandatoryTexts({
      productName: 'Jam',
      ingredientsText: null,
      nutritionText: NUTRITION_OK,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/ingredients/i);
  });

  it('rejects missing nutrition', () => {
    const result = validateIntakeMandatoryTexts({
      productName: 'Jam',
      ingredientsText: 'Sugar',
      nutritionText: null,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/nutrition/i);
  });

  it('rejects non-meaningful nutrition text', () => {
    expect(isMeaningfulNutritionText('fresh and tasty')).toBe(false);
    const result = validateIntakeMandatoryTexts({
      productName: 'Jam',
      ingredientsText: 'Sugar',
      nutritionText: 'fresh and tasty',
    });
    expect(result.ok).toBe(false);
  });

  it('rejects missing front_of_pack photo', () => {
    const result = validateIntakePhotos([
      { kind: 'ingredients', mimeType: 'image/jpeg', base64: OTHER_B64 },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/front-of-pack|photo/i);
  });

  it('accepts all four mandatory with optional fields absent', () => {
    const texts = validateIntakeMandatoryTexts({
      productName: ' Test Jam ',
      ingredientsText: ' Sugar, strawberries ',
      nutritionText: NUTRITION_OK,
    });
    expect(texts.ok).toBe(true);
    if (texts.ok) {
      expect(texts.fields.productName).toBe('Test Jam');
      expect(texts.fields.ingredientsText).toBe('Sugar, strawberries');
    }
    const photos = validateIntakePhotos([frontPhoto()]);
    expect(photos.ok).toBe(true);
    if (photos.ok) {
      expect(photos.photos.frontBytes.equals(FRONT_BYTES)).toBe(true);
      expect(photos.photos.photoMeta[0].bytesStored).toBe(true);
      expect(photos.photos.nonFrontPhotoCount).toBe(0);
    }
  });

  it('accepts six sections while retaining every photo byte payload', () => {
    const texts = validateIntakeMandatoryTexts({
      productName: 'Test Jam',
      ingredientsText: 'Sugar',
      nutritionText: NUTRITION_OK,
    });
    expect(texts.ok).toBe(true);
    expect(cleanIntakeText('Made in NZ')).toBe('Made in NZ');
    expect(cleanIntakeText('Organic')).toBe('Organic');

    const photos = validateIntakePhotos([
      frontPhoto(),
      { kind: 'ingredients', mimeType: 'image/jpeg', base64: OTHER_B64 },
      { kind: 'nutrition', mimeType: 'image/png', base64: PNG_BYTES.toString('base64') },
    ]);
    expect(photos.ok).toBe(true);
    if (photos.ok) {
      expect(photos.photos.nonFrontPhotoCount).toBe(2);
      const stored = photos.photos.photoMeta.filter(p => p.bytesStored);
      const metaOnly = photos.photos.photoMeta.filter(p => !p.bytesStored);
      expect(stored).toHaveLength(3);
      expect(stored[0].kind).toBe('front_of_pack');
      expect(metaOnly).toHaveLength(0);
      expect(photos.photos.allPhotos).toHaveLength(3);
      expect(photos.photos.frontBytes).toEqual(FRONT_BYTES);
      expect(photos.photos.allPhotos[1].bytes).toEqual(OTHER_BYTES);
    }
  });
});

describe('idempotent replay and receipt token binding', () => {
  it('replays only the same fingerprint and submission identity', () => {
    const ok = evaluateIdempotentReplay({
      existingFingerprint: 'a'.repeat(64),
      requestFingerprint: 'a'.repeat(64),
      existingSubmissionId: `pis_${'A'.repeat(32)}`,
      requestSubmissionId: `pis_${'A'.repeat(32)}`,
      existingReceiptToken: 'tok_original',
    });
    expect(ok).toEqual({ ok: true, replay: true });
  });

  it('rejects a different fingerprint on the same idempotency key', () => {
    const denied = evaluateIdempotentReplay({
      existingFingerprint: 'a'.repeat(64),
      requestFingerprint: 'b'.repeat(64),
      existingSubmissionId: `pis_${'A'.repeat(32)}`,
      requestSubmissionId: `pis_${'A'.repeat(32)}`,
      existingReceiptToken: 'tok_original',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.status).toBe(409);
  });

  it('rejects a different submissionId without using client IP', () => {
    const denied = evaluateIdempotentReplay({
      existingFingerprint: 'a'.repeat(64),
      requestFingerprint: 'a'.repeat(64),
      existingSubmissionId: `pis_${'A'.repeat(32)}`,
      requestSubmissionId: `pis_${'B'.repeat(32)}`,
      existingReceiptToken: 'tok_secret_other_consumer',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.status).toBe(409);
      expect(denied.message).not.toContain('tok_secret_other_consumer');
    }
  });

  it('binds receipt lookup to a valid token hash', () => {
    const pair = newReceiptPair();
    expect(hashReceiptToken(pair.receiptToken)).toBe(pair.receiptTokenHash);
    expect(hashReceiptToken('wrong-token')).not.toBe(pair.receiptTokenHash);
  });
});

describe('api wiring uses four-field mandatory gate', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const api = fs.readFileSync(
    path.join(__dirname, '../../../../backend/vercel/api/product-intake.ts'),
    'utf8'
  );
  const pg = fs.readFileSync(
    path.join(__dirname, '../../../../backend/vercel/lib/productIntakePg.ts'),
    'utf8'
  );

  it('requires mandatory texts and front photo via shared validation', () => {
    expect(api).toContain('validateIntakeMandatoryTexts');
    expect(api).toContain('validateIntakePhotos');
    expect(api).toContain('evaluateIdempotentReplay');
    expect(api).not.toContain('if (!productName && !hasFront)');
    expect(api).toMatch(/Never writes evidence_responses/);
    expect(pg).toMatch(/Never writes evidence_responses/);
    expect(api).toContain('durableFrontPhotoBytes');
    expect(api).toContain('additionalPhotosStored');
  });

  it('keeps production gate OFF unless RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1', () => {
    expect(api).toContain("RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'");
  });
});
