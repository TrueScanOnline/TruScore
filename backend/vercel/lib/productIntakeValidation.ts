/**
 * Pure product-intake request validation (candidate records only).
 * Shared by /api/product-intake — no EA, scoring, or publication rules.
 */

import { sha256Hex } from './npfSubmissionContext';

export const PRODUCT_INTAKE_MAX_TEXT = 4000;
export const PRODUCT_INTAKE_MAX_PHOTOS = 6;
export const PRODUCT_INTAKE_MAX_PHOTO_BYTES = 2_500_000;
export const PRODUCT_INTAKE_BARCODE_RE = /^\d{8,14}$/;
export const PRODUCT_INTAKE_ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const PRODUCT_INTAKE_PHOTO_KINDS = new Set([
  'front_of_pack',
  'ingredients',
  'nutrition',
  'origins',
  'claims',
  'certifications',
  'other',
]);

export type IntakePhotoMeta = {
  kind: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
  /** True only after validation has retained the bytes for durable storage. */
  bytesStored: boolean;
};

export type IntakePhotoInput = {
  kind: string;
  mimeType: string;
  base64: string;
};

export type ValidatedIntakePhotos = {
  photoMeta: IntakePhotoMeta[];
  allPhotos: Array<{
    kind: string;
    mimeType: string;
    bytes: Buffer;
    sha256: string;
  }>;
  /** Backward-compatible candidate-column copy; evidence store is authoritative for NPF images. */
  frontBytes: Buffer;
  nonFrontPhotoCount: number;
};

export type IntakeMandatoryFields = {
  productName: string;
  ingredientsText: string;
  nutritionText: string;
};

export type IntakeValidationFailure = {
  ok: false;
  reason: 'validation';
  message: string;
};

export function cleanIntakeText(value: unknown, max = PRODUCT_INTAKE_MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const t = value
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, max);
  return t.length ? t : null;
}

/**
 * Meaningful nutrition text from the NPF structured form serialization
 * (Basis line + attribute values). Not a scoring rule — presence/shape only.
 */
export function isMeaningfulNutritionText(text: string): boolean {
  const cleaned = text.replace(/\u0000/g, '').trim();
  if (!cleaned) return false;
  // Accept structured serialization: "Basis: per_100g" plus at least one numeric amount,
  // or any non-empty panel text that includes a nutrient-like numeric value.
  const hasDigit = /\d/.test(cleaned);
  if (!hasDigit) return false;
  if (/basis\s*:/i.test(cleaned)) return true;
  // Fallback: at least one known attribute token from the structured form.
  return /(energy-kcal|energy-kj|fat|saturated-fat|carbohydrates|sugars|fiber|proteins|sodium)\s*:/i.test(
    cleaned
  );
}

export function validateIntakeMandatoryTexts(args: {
  productName: string;
  ingredientsText: string | null;
  nutritionText: string | null;
}): IntakeValidationFailure | { ok: true; fields: IntakeMandatoryFields } {
  const productName = args.productName.trim();
  if (!productName) {
    return { ok: false, reason: 'validation', message: 'Add the product name.' };
  }
  const ingredientsText = args.ingredientsText?.trim() || '';
  if (!ingredientsText) {
    return { ok: false, reason: 'validation', message: 'Add the ingredients list.' };
  }
  const nutritionText = args.nutritionText?.trim() || '';
  if (!nutritionText) {
    return { ok: false, reason: 'validation', message: 'Add nutrition information.' };
  }
  if (!isMeaningfulNutritionText(nutritionText)) {
    return {
      ok: false,
      reason: 'validation',
      message: 'Nutrition information is incomplete or not in a recognised panel form.',
    };
  }
  return {
    ok: true,
    fields: { productName, ingredientsText, nutritionText },
  };
}

export function decodeIntakeBase64(raw: string): Buffer | null {
  try {
    if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null;
    const buf = Buffer.from(raw, 'base64');
    if (!buf.length) return null;
    return buf;
  } catch {
    return null;
  }
}

function sniffIntakeMime(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Validates and retains every photo. No accepted photo becomes metadata-only.
 */
export function validateIntakePhotos(
  photosIn: unknown[]
): IntakeValidationFailure | { ok: true; photos: ValidatedIntakePhotos } {
  if (photosIn.length > PRODUCT_INTAKE_MAX_PHOTOS) {
    return { ok: false, reason: 'validation', message: 'Too many photos.' };
  }

  const photoMeta: IntakePhotoMeta[] = [];
  const allPhotos: ValidatedIntakePhotos['allPhotos'] = [];
  let frontBytes: Buffer | null = null;
  let nonFrontPhotoCount = 0;

  for (const raw of photosIn) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, reason: 'validation', message: 'Invalid photo payload.' };
    }
    const photo = raw as Record<string, unknown>;
    const kind = typeof photo.kind === 'string' ? photo.kind : '';
    const mimeType = typeof photo.mimeType === 'string' ? photo.mimeType : '';
    const base64 = typeof photo.base64 === 'string' ? photo.base64 : '';
    if (
      !PRODUCT_INTAKE_PHOTO_KINDS.has(kind) ||
      !PRODUCT_INTAKE_ALLOWED_MIME.has(mimeType) ||
      !base64
    ) {
      return { ok: false, reason: 'validation', message: 'Unsupported or incomplete photo.' };
    }
    const bytes = decodeIntakeBase64(base64);
    if (!bytes || bytes.length > PRODUCT_INTAKE_MAX_PHOTO_BYTES) {
      return { ok: false, reason: 'validation', message: 'Photo too large or invalid.' };
    }
    if (sniffIntakeMime(bytes) !== mimeType) {
      return { ok: false, reason: 'validation', message: 'Photo content does not match its type.' };
    }

    if (kind === 'front_of_pack') {
      if (!frontBytes) {
        frontBytes = bytes;
      }
    } else {
      nonFrontPhotoCount += 1;
    }

    const sha256 = sha256Hex(bytes);
    allPhotos.push({ kind, mimeType, bytes, sha256 });
    photoMeta.push({
      kind,
      mimeType,
      byteLength: bytes.length,
      sha256,
      bytesStored: true,
    });
  }

  if (!frontBytes) {
    return {
      ok: false,
      reason: 'validation',
      message: 'Add a product-identifying front-of-pack photo.',
    };
  }

  return {
    ok: true,
    photos: {
      photoMeta,
      allPhotos,
      frontBytes,
      nonFrontPhotoCount,
    },
  };
}
