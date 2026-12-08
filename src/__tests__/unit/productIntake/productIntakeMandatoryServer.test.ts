/**
 * Server product-intake mandatory validation + security helpers.
 *
 * @jest-environment node
 */
import {
  cleanIntakeText,
  evaluateIdempotentReplay,
  isMeaningfulNutritionText,
  validateIntakeMandatoryTexts,
  validateIntakePhotos,
} from '../../../../backend/vercel/lib/productIntakeValidation';
import { hashReceiptToken, newReceiptPair } from '../../../../backend/vercel/lib/productIntakePg';

const FRONT_B64 = Buffer.from('front-pack-bytes-v1').toString('base64');
const OTHER_B64 = Buffer.from('ingredients-panel-bytes').toString('base64');

const NUTRITION_OK = 'Basis: per_100g\nfat: 1.5 g\nproteins: 2 g\ncarbohydrates: 50 g\nsugars: 48 g\nsodium: 10 mg';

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
      expect(photos.photos.frontBytes.equals(Buffer.from('front-pack-bytes-v1'))).toBe(true);
      expect(photos.photos.photoMeta[0].bytesStored).toBe(true);
      expect(photos.photos.nonFrontPhotoCount).toBe(0);
    }
  });

  it('accepts six sections while marking non-front photos as metadata-only', () => {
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
      { kind: 'nutrition', mimeType: 'image/png', base64: OTHER_B64 },
    ]);
    expect(photos.ok).toBe(true);
    if (photos.ok) {
      expect(photos.photos.nonFrontPhotoCount).toBe(2);
      const stored = photos.photos.photoMeta.filter((p) => p.bytesStored);
      const metaOnly = photos.photos.photoMeta.filter((p) => !p.bytesStored);
      expect(stored).toHaveLength(1);
      expect(stored[0].kind).toBe('front_of_pack');
      expect(metaOnly).toHaveLength(2);
      // Front bytes survive as the durable buffer — other kinds are not in that buffer.
      expect(photos.photos.frontBytes.toString('utf8')).toBe('front-pack-bytes-v1');
      expect(photos.photos.frontBytes.toString('utf8')).not.toContain('ingredients-panel');
    }
  });
});

describe('idempotent replay and receipt token binding', () => {
  it('replays the same candidate for the same client without overwrite semantics', () => {
    const ok = evaluateIdempotentReplay({
      existingBarcode: '9414742000016',
      requestBarcode: '9414742000016',
      existingClientKey: '1.2.3.4',
      requestClientKey: '1.2.3.4',
      existingReceiptToken: 'tok_original',
    });
    expect(ok).toEqual({ ok: true, replay: true });
  });

  it('rejects a different barcode on the same idempotency key', () => {
    const denied = evaluateIdempotentReplay({
      existingBarcode: '9414742000016',
      requestBarcode: '9414742000099',
      existingClientKey: '1.2.3.4',
      requestClientKey: '1.2.3.4',
      existingReceiptToken: 'tok_original',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.status).toBe(409);
  });

  it('does not hand a receipt token to a different client replaying the same idempotency key', () => {
    const denied = evaluateIdempotentReplay({
      existingBarcode: '9414742000016',
      requestBarcode: '9414742000016',
      existingClientKey: '1.2.3.4',
      requestClientKey: '9.9.9.9',
      existingReceiptToken: 'tok_secret_other_consumer',
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.status).toBe(409);
      expect(denied.message).toMatch(/another submission context/i);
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
    expect(api).toContain('additionalPhotosMetadataOnly');
  });

  it('keeps production gate OFF unless RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1', () => {
    expect(api).toContain("RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'");
  });
});
