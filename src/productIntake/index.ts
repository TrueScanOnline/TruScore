export { isNativeProductIntakeEnabled, assertNativeProductIntakeReleaseSafe } from '../config/nativeProductIntakeGate';
export {
  PRODUCT_INTAKE_RECEIVED_COPY,
  hasCelebratedProductIntake,
  markProductIntakeCelebrated,
  productIntakeSubmissionKey,
} from './celebration';
export { emptyIntakeDraft, loadIntakeDraft, saveIntakeDraft, clearIntakeDraft } from './draftStore';
export { probeNativeProductIntakeAvailable, submitProductIntake, fetchProductIntakeStatus } from './intakeClient';
export {
  hasIdentityEvidence,
  validateIntakeDraftForSubmit,
  validateUnknownProductIntakeDraft,
  createIdempotencyKey,
} from './validation';
export type {
  ProductIntakeDraft,
  ProductIntakeStatus,
  ProductIntakeSubmitResult,
  ProductIntakePhoto,
} from './types';
