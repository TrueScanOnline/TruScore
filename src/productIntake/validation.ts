import { isValidLookupBarcode } from '../components/productRecovery/productRecoveryCopy';
import {
  PRODUCT_INTAKE_MAX_PHOTO_BYTES,
  PRODUCT_INTAKE_MAX_PHOTOS,
  PRODUCT_INTAKE_MAX_TEXT,
  type ProductIntakeDraft,
  type ProductIntakeSubmitPayload,
} from './types';

export type ProductIntakeValidation =
  | { ok: true; payload: ProductIntakeSubmitPayload }
  | { ok: false; reason: string };

function cleanText(value: string, max = PRODUCT_INTAKE_MAX_TEXT): string {
  return value.replace(/\u0000/g, '').trim().slice(0, max);
}

/** Stage-1 identity gate: name or a valid front-of-pack photo. */
export function hasIdentityEvidence(draft: ProductIntakeDraft): boolean {
  if (cleanText(draft.productName).length > 0) return true;
  return draft.photos.some(
    (p) => p.kind === 'front_of_pack' && typeof p.base64 === 'string' && p.base64.length > 0
  );
}

export function validateIntakeDraftForSubmit(draft: ProductIntakeDraft): ProductIntakeValidation {
  if (!isValidLookupBarcode(draft.barcode)) {
    return { ok: false, reason: 'Barcode is missing or invalid.' };
  }
  if (!draft.idempotencyKey.trim()) {
    return { ok: false, reason: 'Missing submission key.' };
  }
  if (!hasIdentityEvidence(draft)) {
    return { ok: false, reason: 'Add a product name or a front-of-pack photo.' };
  }
  if (draft.photos.length > PRODUCT_INTAKE_MAX_PHOTOS) {
    return { ok: false, reason: 'Too many photos.' };
  }
  for (const photo of draft.photos) {
    if (!photo.base64) {
      return { ok: false, reason: 'A photo is still preparing. Wait a moment and try again.' };
    }
    if (photo.byteLength > PRODUCT_INTAKE_MAX_PHOTO_BYTES) {
      return { ok: false, reason: 'A photo is too large. Choose a smaller image.' };
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.mimeType)) {
      return { ok: false, reason: 'Unsupported photo type.' };
    }
  }

  const productName = cleanText(draft.productName);
  const brand = draft.brandUnknown ? null : cleanText(draft.brand) || null;

  return {
    ok: true,
    payload: {
      barcode: draft.barcode,
      productName,
      brand,
      brandUnknown: draft.brandUnknown === true,
      ingredientsText: cleanText(draft.ingredientsText) || null,
      nutritionText: cleanText(draft.nutritionText) || null,
      originsText: cleanText(draft.originsText) || null,
      claimsText: cleanText(draft.claimsText) || null,
      certificationsText: cleanText(draft.certificationsText) || null,
      photos: draft.photos.map((p) => ({
        kind: p.kind,
        mimeType: p.mimeType,
        base64: p.base64!,
      })),
      idempotencyKey: draft.idempotencyKey.trim(),
    },
  };
}

export function createIdempotencyKey(barcode: string, now = Date.now()): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pi_${barcode}_${now.toString(36)}_${rand}`;
}
