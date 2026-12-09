/**
 * Native product-intake domain types.
 * Candidate records only — never canonical scored products or EA evidence.
 */

export type ProductIntakeStatus =
  | 'draft_local'
  | 'received'
  | 'under_review'
  | 'needs_more_information'
  | 'accepted_candidate'
  | 'rejected'
  | 'published';

export type ProductIntakePhotoKind =
  'front_of_pack' | 'ingredients' | 'nutrition' | 'origins' | 'claims' | 'certifications' | 'other';

export type ProductIntakePhoto = {
  kind: ProductIntakePhotoKind;
  /** Local file URI while drafting; never a public CDN claim. */
  localUri: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  /** Approximate byte length of the encoded payload for limit checks. */
  byteLength: number;
  /** Base64 without data-URL prefix — used only for upload; not EA evidence. */
  base64?: string;
};

export type ProductIntakeDraft = {
  version: 1;
  barcode: string;
  /** CSPRNG submission identity; distinct from the retry/idempotency key. */
  submissionId: string;
  productName: string;
  brand: string;
  brandUnknown: boolean;
  ingredientsText: string;
  nutritionText: string;
  originsText: string;
  claimsText: string;
  certificationsText: string;
  photos: ProductIntakePhoto[];
  idempotencyKey: string;
  updatedAt: number;
  /** Server receipt after a genuine confirmed receive — never set for local-only drafts. */
  receiptId?: string;
  receiptToken?: string;
  serverStatus?: ProductIntakeStatus;
  serverLifecycleStatus?: string;
};

export type ProductIntakeSubmitPayload = {
  barcode: string;
  submissionId: string;
  backendOrigin: string;
  authorityEnv: 'uat' | 'production' | 'unconfigured';
  productName: string;
  brand: string | null;
  brandUnknown: boolean;
  ingredientsText: string | null;
  nutritionText: string | null;
  originsText: string | null;
  claimsText: string | null;
  certificationsText: string | null;
  photos: Array<{
    kind: ProductIntakePhotoKind;
    mimeType: ProductIntakePhoto['mimeType'];
    base64: string;
  }>;
  idempotencyKey: string;
};

export type ProductIntakeSubmitSuccess = {
  ok: true;
  receiptId: string;
  receiptToken: string;
  barcode: string;
  status: Extract<ProductIntakeStatus, 'received' | 'under_review'>;
  lifecycleStatus?: string;
  receivedAt: string;
};

export type ProductIntakeSubmitFailure = {
  ok: false;
  reason:
    | 'not_enabled'
    | 'validation'
    | 'rate_limited'
    | 'duplicate'
    | 'already_known'
    | 'lookup_unavailable'
    | 'timeout'
    | 'network'
    | 'server'
    | 'unavailable';
  message: string;
};

export type ProductIntakeSubmitResult = ProductIntakeSubmitSuccess | ProductIntakeSubmitFailure;

export type ProductIntakeHandoffStatusView = {
  eaStatus: string;
  offFieldsStatus: string;
  offImageStatus: string;
  eaDetail?: string | null;
  offFieldsDetail?: string | null;
  offImageDetail?: string | null;
  updatedAt?: string;
};

export type ProductIntakeStatusResponse = {
  ok: true;
  receiptId: string;
  barcode: string;
  status: ProductIntakeStatus;
  lifecycleStatus?: string;
  productName: string | null;
  brand: string | null;
  brandUnknown?: boolean;
  hasFrontPhoto: boolean;
  durableFrontPhotoBytes?: boolean;
  ingredientsText?: string | null;
  nutritionText?: string | null;
  originsText?: string | null;
  claimsText?: string | null;
  certificationsText?: string | null;
  /** Token-gated only — never a public CDN URL. Present when includePhoto requested. */
  frontPhotoBase64?: string | null;
  frontPhotoMimeType?: 'image/jpeg' | 'image/png' | 'image/webp' | null;
  handoff?: ProductIntakeHandoffStatusView | null;
  receivedAt: string | null;
};

export const PRODUCT_INTAKE_MAX_PHOTO_BYTES = 2_500_000;
export const PRODUCT_INTAKE_MAX_PHOTOS = 6;
export const PRODUCT_INTAKE_MAX_TEXT = 4000;
export const PRODUCT_INTAKE_DRAFT_KEY_PREFIX = '@rveel_product_intake_draft_v1:';
export const PRODUCT_INTAKE_CELEBRATED_KEY = '@rveel_product_intake_celebrated_v1';
