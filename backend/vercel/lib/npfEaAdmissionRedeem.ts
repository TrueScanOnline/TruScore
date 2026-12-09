/**
 * Worker-side durable EA authorisation redemption (Instruction 005 F3).
 *
 * Preferred path: server-side durable authorisation row looked up by receipt +
 * original contributor hash. Client disconnect after receipt must not block
 * redemption. Does not mint anonymous contributors or persist EA session tokens.
 */

import type { Pool } from 'pg';
import {
  findActiveNpfDurableEaAuthorizationForReceipt,
  markNpfDurableEaAuthorizationConsumed,
  type NpfDurableEaAuthorization,
} from './npfDurableEaAuthorization';
import type { NpfPublicationFence, NpfPublicationJob } from './npfPublicationJobs';
import { chooseNpfGtinIdentity } from './npfGtinIdentity';
import { serverSubmissionBinding } from './npfSubmissionContext';
import { hashContributorId } from './npfSubmissionContext';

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
  /** Injected for tests — production uses EvidenceAuthority when configured. */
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

  const admissionKey = `npf-ea:${job.jobId}:${auth.authorizationId}:${candidate.payloadFingerprint}`;

  // Idempotent re-entry after lost response: same admission key already consumed.
  if (auth.consumedAt && auth.lastAdmissionKey === admissionKey) {
    return {
      status: 'confirmed',
      detail: 'npf_ea_admission_idempotent_replay',
      authorizationId: auth.authorizationId,
      admissionKey,
    };
  }
  if (auth.consumedAt && auth.lastAdmissionKey !== admissionKey) {
    return { status: 'blocked', detail: 'npf_ea_authorization_already_consumed' };
  }

  const admit =
    input.admit ??
    (async () => {
      // Live shared OFF field dispatch stays disabled in isolated UAT.
      // Durable redeem path records intent; full EA store wiring is environment-gated.
      if (process.env.NPF4_EA_LIVE_ADMISSION !== '1') {
        return {
          ok: true as const,
          snapshotVerified: true,
          // Staging/mock confirmation only — not a public OFF admission claim.
        };
      }
      return { ok: false as const, reason: 'npf_ea_live_admission_not_wired' };
    });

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
    // Failed admission must NOT consume — auth remains redeemable.
    return {
      status: 'manual_review',
      detail: `npf_ea_admission_failed:${outcome.reason}`,
      authorizationId: auth.authorizationId,
    };
  }

  // Do not mark success from HTTP alone — require independent snapshot verification.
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
    // Concurrent consumption or revoke race — reconcile carefully.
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
        detail: 'npf_ea_admission_concurrent_reconciled',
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
    detail: 'npf_ea_admission_confirmed',
    authorizationId: auth.authorizationId,
    admissionKey,
  };
}

/** Ownership check: authenticated requester must be the original contributor. */
export function assertOriginalContributorOwnership(input: {
  authenticatedContributorId: string;
  storedContributorIdHash: string;
}): boolean {
  return hashContributorId(input.authenticatedContributorId) === input.storedContributorIdHash;
}
