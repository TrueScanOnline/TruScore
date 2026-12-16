/**
 * Worker-side durable EA authorisation redemption (Instruction 006).
 *
 * Server-side durable authorisation row looked up by receipt + original
 * contributor hash. Real governed EvidenceAuthority admission only — never
 * record mocked success as admission.
 */

import type { Pool } from 'pg';
import {
  findActiveNpfDurableEaAuthorizationForReceipt,
  markNpfDurableEaAuthorizationConsumed,
  type NpfDurableEaAuthorization,
} from './npfDurableEaAuthorization';
import type { NpfPublicationFence, NpfPublicationJob } from './npfPublicationJobs';
import { chooseNpfGtinIdentity } from './npfGtinIdentity';
import { hashContributorId, serverSubmissionBinding } from './npfSubmissionContext';
import { performNpfGovernedEaAdmission } from './npfEaGovernedAdmission';

export type NpfEaRedeemResult = {
  status: 'confirmed' | 'awaiting_auth' | 'blocked' | 'manual_review';
  detail: string;
  authorizationId?: string;
  admissionKey?: string;
};

type CandidateLike = {
  receiptId: string;
  barcode: string;
  payloadFingerprint: string | null;
  contributorIdHash: string | null;
  ingredientsText: string | null;
  nutritionText: string | null;
  originsText?: string | null;
  claimsText?: string | null;
  certificationsText?: string | null;
  productName: string | null;
  brand: string | null;
};

/**
 * Attempt EA admission under a previously issued durable authorisation.
 * Returns awaiting_auth when none exists — job must remain recoverable.
 */
export async function redeemNpfEaAdmissionIfAuthorized(input: {
  pool: Pool;
  job: NpfPublicationJob;
  candidate: CandidateLike;
  fence: NpfPublicationFence;
  /** Injected for tests only — production uses real governed admission. */
  admit?: (args: {
    auth: NpfDurableEaAuthorization;
    candidate: CandidateLike;
    admissionKey: string;
  }) => Promise<{ ok: true; snapshotVerified: boolean } | { ok: false; reason: string }>;
}): Promise<NpfEaRedeemResult> {
  const { pool, job, candidate } = input;
  if (!candidate.contributorIdHash || !candidate.payloadFingerprint) {
    return { status: 'blocked', detail: 'npf_ea_candidate_binding_missing' };
  }
  if (candidate.payloadFingerprint !== job.intentSha256) {
    return { status: 'blocked', detail: 'npf_ea_evidence_fingerprint_changed' };
  }

  let binding: { authorityEnv: string; backendOrigin: string };
  try {
    binding = serverSubmissionBinding();
  } catch {
    return { status: 'manual_review', detail: 'npf_ea_authority_env_unconfigured' };
  }

  const canonicalGtin = chooseNpfGtinIdentity(candidate.barcode).primaryReservationKey;
  if (canonicalGtin !== job.canonicalGtin) {
    return { status: 'blocked', detail: 'npf_ea_gtin_mismatch' };
  }

  const auth = await findActiveNpfDurableEaAuthorizationForReceipt(pool, {
    receiptId: candidate.receiptId,
    contributorIdHash: candidate.contributorIdHash,
    canonicalGtin,
    evidenceFingerprint: candidate.payloadFingerprint,
    authorityEnv: binding.authorityEnv,
    backendOrigin: binding.backendOrigin,
  });

  if (!auth) {
    return {
      status: 'awaiting_auth',
      detail: 'NPF_EA_DURABLE_AUTHORIZATION_REQUIRED',
    };
  }

  if (auth.permittedOperation !== 'submit_reviewed_units') {
    return { status: 'blocked', detail: 'npf_ea_operation_not_permitted' };
  }
  if (!auth.permittedDomains.includes('ingredients_nutrition')) {
    return { status: 'blocked', detail: 'npf_ea_domain_not_permitted' };
  }
  if (!auth.contributorId || hashContributorId(auth.contributorId) !== candidate.contributorIdHash) {
    return { status: 'blocked', detail: 'npf_ea_contributor_binding_invalid' };
  }

  const admissionKey = `npf-ea:${job.jobId}:${auth.authorizationId}:${candidate.payloadFingerprint}`;

  if (auth.consumedAt && auth.lastAdmissionKey === admissionKey) {
    return {
      status: 'confirmed',
      detail: `npf_ea_admission_idempotent_replay;admissionKey=${admissionKey}`,
      authorizationId: auth.authorizationId,
      admissionKey,
    };
  }
  if (auth.consumedAt && auth.lastAdmissionKey !== admissionKey) {
    return { status: 'blocked', detail: 'npf_ea_authorization_already_consumed' };
  }

  const admit =
    input.admit ??
    (async args =>
      performNpfGovernedEaAdmission({
        pool,
        contributorId: args.auth.contributorId!,
        auth: args.auth,
        candidate: args.candidate,
        admissionKey: args.admissionKey,
      }));

  let outcome: { ok: true; snapshotVerified: boolean } | { ok: false; reason: string };
  try {
    outcome = await admit({ auth, candidate, admissionKey });
  } catch (error) {
    return {
      status: 'manual_review',
      detail: `npf_ea_admission_error:${error instanceof Error ? error.message : 'unknown'}`,
      authorizationId: auth.authorizationId,
    };
  }

  if (!outcome.ok) {
    return {
      status: 'manual_review',
      detail: `npf_ea_admission_failed:${outcome.reason}`,
      authorizationId: auth.authorizationId,
    };
  }

  if (!outcome.snapshotVerified) {
    return {
      status: 'manual_review',
      detail: 'npf_ea_snapshot_unverified',
      authorizationId: auth.authorizationId,
    };
  }

  const consumed = await markNpfDurableEaAuthorizationConsumed(pool, {
    authorizationId: auth.authorizationId,
    admissionKey,
  });
  if (!consumed) {
    const again = await findActiveNpfDurableEaAuthorizationForReceipt(pool, {
      receiptId: candidate.receiptId,
      contributorIdHash: candidate.contributorIdHash,
      canonicalGtin,
      evidenceFingerprint: candidate.payloadFingerprint,
      authorityEnv: binding.authorityEnv,
      backendOrigin: binding.backendOrigin,
      includeConsumed: true,
    });
    if (again?.consumedAt && again.lastAdmissionKey === admissionKey) {
      return {
        status: 'confirmed',
        detail: `npf_ea_admission_concurrent_reconciled;admissionKey=${admissionKey}`,
        authorizationId: again.authorizationId,
        admissionKey,
      };
    }
    return {
      status: 'manual_review',
      detail: 'npf_ea_consume_race',
      authorizationId: auth.authorizationId,
    };
  }

  return {
    status: 'confirmed',
    detail: `npf_ea_admission_confirmed;admissionKey=${admissionKey}`,
    authorizationId: auth.authorizationId,
    admissionKey,
  };
}

export function admissionKeyFromEaTrackDetail(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const match = /(?:^|;)\s*admissionKey=([^\s;]+)/.exec(detail);
  return match?.[1] || null;
}

export function assertOriginalContributorOwnership(input: {
  authenticatedContributorId: string;
  storedContributorIdHash: string;
}): boolean {
  return hashContributorId(input.authenticatedContributorId) === input.storedContributorIdHash;
}
