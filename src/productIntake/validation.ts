import { isValidLookupBarcode } from '../components/productRecovery/productRecoveryCopy';
import {
  PRODUCT_INTAKE_MAX_PHOTO_BYTES,
  PRODUCT_INTAKE_MAX_PHOTOS,
  PRODUCT_INTAKE_MAX_TEXT,
  type ProductIntakeDraft,
  type ProductIntakeSubmitPayload,
} from './types';
import {
  createSubmissionContext,
  normalizeBackendOrigin,
  secureRandomToken,
} from './submissionContext';

export type ProductIntakeValidation =
  { ok: true; payload: ProductIntakeSubmitPayload } | { ok: false; reason: string };

function cleanText(value: string, max = PRODUCT_INTAKE_MAX_TEXT): string {
  return value
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);
}

/** Stage-1 identity gate: name or a valid front-of-pack photo. */
export function hasIdentityEvidence(draft: ProductIntakeDraft): boolean {
  if (cleanText(draft.productName).length > 0) return true;
  return draft.photos.some(
    p => p.kind === 'front_of_pack' && typeof p.base64 === 'string' && p.base64.length > 0
  );
}

function validatePhotoLimits(draft: ProductIntakeDraft): ProductIntakeValidation | null {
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
  return null;
}

function toSubmitPayload(draft: ProductIntakeDraft) {
  const productName = cleanText(draft.productName);
  const brand = draft.brandUnknown ? null : cleanText(draft.brand) || null;
  const context = createSubmissionContext({
    barcode: draft.barcode,
    submissionId: draft.submissionId,
    idempotencyKey: draft.idempotencyKey,
  });
  return {
    barcode: draft.barcode,
    submissionId: context.submissionId,
    backendOrigin: context.backendOrigin,
    authorityEnv: context.authorityEnv,
    productName,
    brand,
    brandUnknown: draft.brandUnknown === true,
    ingredientsText: cleanText(draft.ingredientsText) || null,
    nutritionText: cleanText(draft.nutritionText) || null,
    originsText: cleanText(draft.originsText) || null,
    claimsText: cleanText(draft.claimsText) || null,
    certificationsText: cleanText(draft.certificationsText) || null,
    photos: draft.photos.map(p => ({
      kind: p.kind,
      mimeType: p.mimeType,
      base64: p.base64!,
    })),
    idempotencyKey: draft.idempotencyKey.trim(),
  };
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
  const photoError = validatePhotoLimits(draft);
  if (photoError) return photoError;

  return {
    ok: true,
    payload: toSubmitPayload(draft),
  };
}

/**
 * Unknown-product mode: all four mandatory sections required before candidate intake.
 * Optional origins/claims/certifications may be empty.
 */
export function validateUnknownProductIntakeDraft(
  draft: ProductIntakeDraft
): ProductIntakeValidation {
  if (!isValidLookupBarcode(draft.barcode)) {
    return { ok: false, reason: 'Barcode is missing or invalid.' };
  }
  if (!draft.idempotencyKey.trim()) {
    return { ok: false, reason: 'Missing submission key.' };
  }
  if (!cleanText(draft.productName)) {
    return { ok: false, reason: 'Add the product name.' };
  }
  const hasFrontPhoto = draft.photos.some(
    p => p.kind === 'front_of_pack' && typeof p.base64 === 'string' && p.base64.length > 0
  );
  if (!hasFrontPhoto) {
    return { ok: false, reason: 'Add a product-identifying photo.' };
  }
  if (!cleanText(draft.nutritionText)) {
    return { ok: false, reason: 'Add nutrition information.' };
  }
  if (!cleanText(draft.ingredientsText)) {
    return { ok: false, reason: 'Add the ingredients list.' };
  }
  const photoError = validatePhotoLimits(draft);
  if (photoError) return photoError;

  return {
    ok: true,
    payload: toSubmitPayload(draft),
  };
}

export function createIdempotencyKey(barcode: string, now = Date.now()): string {
  const cleaned = barcode.replace(/\D/g, '') || 'unknown';
  return `pi_${cleaned}_${now.toString(36)}_${secureRandomToken(24)}`;
}

/** Exposed for tests that assert an origin binding without invoking submission. */
export function currentProductIntakeBackendOrigin(): string {
  return normalizeBackendOrigin();
}
