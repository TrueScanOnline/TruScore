export {
  isNativeProductIntakeEnabled,
  assertNativeProductIntakeReleaseSafe,
} from '../config/nativeProductIntakeGate';
export {
  PRODUCT_INTAKE_RECEIVED_COPY,
  hasCelebratedProductIntake,
  markProductIntakeCelebrated,
  productIntakeSubmissionKey,
} from './celebration';
export { emptyIntakeDraft, loadIntakeDraft, saveIntakeDraft, clearIntakeDraft } from './draftStore';
export {
  probeNativeProductIntakeAvailable,
  submitProductIntake,
  fetchProductIntakeStatus,
} from './intakeClient';
export {
  saveReceiptCredential,
  loadReceiptCredential,
  clearReceiptCredential,
  intakeEnvTag,
} from './receiptCredentialStore';
export { restoreSubmittedCandidatePreview } from './candidateRestore';
export type { CandidateRestoreResult } from './candidateRestore';
export {
  createSubmissionContext,
  createSubmissionId,
  currentAuthorityEnv,
  loadSubmissionContext,
  normalizeBackendOrigin,
  saveSubmissionContext,
} from './submissionContext';
export {
  parseIntakeNutritionText,
  parseIntakeOriginsText,
  isSyntheticIntakeBarcode,
} from './handoffParse';
export {
  hasIdentityEvidence,
  validateIntakeDraftForSubmit,
  validateUnknownProductIntakeDraft,
  createIdempotencyKey,
} from './validation';
export { productIntakeConsumerStatus, productIntakeConsumerStatusLabel } from './publicationStatus';
export type {
  ProductIntakeDraft,
  ProductIntakeStatus,
  ProductIntakeSubmitResult,
  ProductIntakePhoto,
} from './types';
