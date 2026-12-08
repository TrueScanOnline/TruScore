import type { ContributionDomain } from '../config/contributionPolicy';
import type { OriginStructuredEvidence } from '../contributions/originStructured';
import type { ContributionEvidence } from '../contributions/types';
import type { NutritionBasis, StatedNutritionAmount } from '../ingredientsNutrition/nutritionSchema';

export type AuthorityEnv = 'uat' | 'production';

export type AuthorityRecordClass = 'uat' | 'production';

export type GovernanceState = 'active' | 'review_required' | 'withdrawn' | 'suppressed';

export type AdmissionState = 'admitted' | 'rejected';

/**
 * Client fact before server subject allocation.
 * Authority fields on the surrounding submission are ignored.
 */
export type EvidenceFactInput = {
  domain: ContributionDomain;
  claimValue?: string;
  exactWording?: string;
  variantKey?: string;
  labelsTags?: string[];
  originStructured?: OriginStructuredEvidence;
  ingredientsText?: string;
  /** Not a frozen schema field. Recorded as a gap; does not create a subject. */
  ingredientsLanguage?: string;
  nutritionBasis?: NutritionBasis;
  nutriments?: StatedNutritionAmount[];
  packetAbsence?: boolean;
  servingSize?: string;
  servingsPerPack?: string;
  preparation?: string;
  certificationId?: string;
  certificationScope?: string;
  certificationScopeSubject?: string;
  machineRunId?: string;
  region?: { x: number; y: number; width: number; height: number };
  /** Server asset id from a finalized chunked upload. */
  finalizedAssetId?: string;
  /** Other kept photographs for the same reviewed unit. Not a replacement source. */
  companionFinalizedAssetIds?: string[];
  derivedAssetId?: string;
  /** Device unit this fact was reviewed from. Acknowledgement is per unit. */
  unitId?: string;
};

export type EvidenceSubmissionInput = {
  idempotencyKey: string;
  barcode: string;
  /** Direct bytes remain for tests. Device submissions reference finalizedAssetId on each fact. */
  sourceBytes?: Uint8Array;
  declaredSha256?: string;
  contentType?: string;
  facts: EvidenceFactInput[];
  /**
   * Prevailing subjects the consumer removed or replaced with a different subject.
   * The server withdraws those subjects. It does not invent a new subject from this list.
   */
  ceasedSubjectKeys?: string[];
  /**
   * Present only so tests can prove the server ignores it.
   * admission state, eligibility, epoch, and record class here do nothing.
   */
  clientAuthority?: Record<string, unknown>;
  /**
   * Handoff-only OFF identity. Does not affect admission, scoring eligibility, or Core Truth.
   * Used by authorised unknown-product OFF create to set product_name on dispatch fields.
   */
  offProductName?: string;
  /**
   * Fallback ingredients text for OFF identity create when no scoring-eligible
   * ingredients_nutrition version was admitted in this submission.
   */
  offIngredientsFallback?: string;
};

export type SharedEvidenceSnapshot = {
  barcode: string;
  authorityEnv: AuthorityEnv;
  epoch: string;
  recordClass: AuthorityRecordClass;
  generatedAt: number;
  /**
   * Latest admitted subject keys whose current governance is withdrawn or suppressed.
   * These are not prevailing claims. The Packet Claims card uses them so a removed
   * source label stays removed for the next scan.
   */
  withdrawnSubjectKeys?: string[];
  prevailing: Array<{
    subjectKey: string;
    versionId: string;
    versionNo: number;
    admissionSeq: number;
    governance: 'active' | 'review_required';
    evidence: ContributionEvidence;
  }>;
  offDispatch: Array<{
    dispatchId: string;
    versionId: string;
    status: string;
    target: string | null;
    readBackStatus: string;
    fields: Record<string, string>;
    lineage: OffFieldLineage[];
  }>;
};

export type SubmissionOutcome = {
  idempotencyKey: string;
  status: 'admitted' | 'rejected' | 'pending_source' | 'source_hash_mismatch' | 'source_not_finalized' | 'source_not_owned' | 'no_facts';
  versionIds: string[];
  admissionSeqs: number[];
  /** Units whose facts in this transmission were all admitted. */
  admittedUnitIds: string[];
  gaps: string[];
  snapshot: SharedEvidenceSnapshot | null;
};

export type DerivedFact = {
  domain: ContributionDomain;
  subjectKey: string;
  claimKey: string;
  claimValue: string;
  exactWording?: string;
  variantKey?: string;
  labelsTags?: string[];
  certificationId?: string;
  certificationScope?: string;
  certificationScopeSubject?: string;
  originStructured?: OriginStructuredEvidence;
  ingredientsNutrition?: ContributionEvidence['ingredientsNutrition'];
  machineRunId?: string;
  region?: { x: number; y: number; width: number; height: number };
  finalizedAssetId?: string;
  derivedAssetId?: string;
  unitId?: string;
};

export type VersionRecord = {
  versionId: string;
  subjectId: string;
  subjectKey: string;
  barcode: string;
  domain: ContributionDomain;
  versionNo: number;
  submissionKey: string;
  contributorId: string;
  content: ContributionEvidence;
  sourceAssetId: string;
  regionId: string | null;
  admissionStatus: AdmissionState;
  admissionSeq: number | null;
  governance: GovernanceState;
  authorityEpoch: string;
  authorityRecordClass: AuthorityRecordClass;
  createdAt: number;
};

export type EventRecord = {
  eventId: string;
  versionId: string;
  kind: string;
  actorId: string;
  detail: Record<string, unknown>;
  createdAt: number;
};

export type ResponseRecord = {
  responseId: string;
  versionId: string;
  contributorId: string;
  kind: 'confirm' | 'dispute';
  active: boolean;
  createdAt: number;
};

export type OffFieldLineage = {
  offField: string;
  versionId: string;
  subjectKey: string;
  basis: string;
};

export type DispatchRecord = {
  dispatchId: string;
  submissionKey: string;
  versionId: string;
  barcode: string;
  status: 'pending_unconfigured' | 'pending' | 'sent' | 'failed_retryable';
  target: string | null;
  fields: Record<string, string>;
  lineage: OffFieldLineage[];
  readBackStatus: string;
  createdAt: number;
};

export type AssetChunkRecord = {
  uploadId: string;
  chunkIndex: number;
  chunkCount: number;
  totalBytes: number;
  declaredSha256: string;
  bytes: Uint8Array;
};

export type ContributorRecord = {
  contributorId: string;
  tokenHash: string;
  accountId: string | null;
  createdAt: number;
};
