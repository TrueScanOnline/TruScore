/**
 * Fenced NPF publication sequence.
 *
 * The three tracks remain independent. Evidence Authority admission is an
 * explicit blocked track until a durable contributor authorization is redeemed;
 * no contributor is minted or impersonated here.
 */

import type { Pool } from 'pg';
import { getIntakeByReceiptForReview, updateIntakeLifecycle } from './productIntakePg';
import { chooseNpfGtinIdentity } from './npfGtinIdentity';
import { assertNpfReservationFence } from './npfGtinReservation';
import {
  claimNpfPublicationDispatch,
  finishNpfPublicationJob,
  getNpfPublicationOutcomes,
  recordNpfPublicationTrackResult,
  recordNpfPublicationUncertain,
  type NpfPublicationFence,
  type NpfPublicationJob,
  type NpfPublicationOutcome,
  type NpfPublicationTrack,
} from './npfPublicationJobs';
import { getBoundNpfVerificationDecision } from './npfReviewStore';
import { evaluateNpfGate2ForUat } from './npfVerificationProtocol';
import {
  classifyNpfOffIdentityOutcome,
  readBackNpfOffIdentity,
  writeNpfOffIdentity,
} from './npfOffIdentityTransport';
import { publishNpfEvidenceImages } from './npfOffImageOrchestrator';

export const NPF_EA_TRACK_BLOCK = 'NPF_EA_DURABLE_AUTHORIZATION_REQUIRED' as const;

type TrackTerminal = 'confirmed' | 'blocked' | 'manual_review' | 'mismatch';

export type NpfPublicationSequenceResult = {
  jobId: string;
  status: 'completed' | 'blocked' | 'manual_review';
  tracks: Record<NpfPublicationTrack, TrackTerminal>;
};

type OrchestratorOverrides = {
  assertFence?: typeof assertNpfReservationFence;
  loadCandidate?: typeof getIntakeByReceiptForReview;
  loadDecision?: typeof getBoundNpfVerificationDecision;
  loadOutcomes?: typeof getNpfPublicationOutcomes;
  claimTrack?: typeof claimNpfPublicationDispatch;
  recordTrack?: typeof recordNpfPublicationTrackResult;
  recordUncertain?: typeof recordNpfPublicationUncertain;
  finishJob?: typeof finishNpfPublicationJob;
  writeIdentity?: typeof writeNpfOffIdentity;
  readIdentity?: typeof readBackNpfOffIdentity;
  publishImages?: typeof publishNpfEvidenceImages;
  updateLifecycle?: typeof updateIntakeLifecycle;
};

function outcomeFor(
  outcomes: NpfPublicationOutcome[],
  track: NpfPublicationTrack
): NpfPublicationOutcome | undefined {
  return outcomes.find(outcome => outcome.track === track);
}

export async function runNpfPublicationOrchestrator(input: {
  pool: Pool;
  job: NpfPublicationJob;
  overrides?: OrchestratorOverrides;
}): Promise<NpfPublicationSequenceResult> {
  const { pool, job } = input;
  const ops = {
    assertFence: input.overrides?.assertFence ?? assertNpfReservationFence,
    loadCandidate: input.overrides?.loadCandidate ?? getIntakeByReceiptForReview,
    loadDecision: input.overrides?.loadDecision ?? getBoundNpfVerificationDecision,
    loadOutcomes: input.overrides?.loadOutcomes ?? getNpfPublicationOutcomes,
    claimTrack: input.overrides?.claimTrack ?? claimNpfPublicationDispatch,
    recordTrack: input.overrides?.recordTrack ?? recordNpfPublicationTrackResult,
    recordUncertain: input.overrides?.recordUncertain ?? recordNpfPublicationUncertain,
    finishJob: input.overrides?.finishJob ?? finishNpfPublicationJob,
    writeIdentity: input.overrides?.writeIdentity ?? writeNpfOffIdentity,
    readIdentity: input.overrides?.readIdentity ?? readBackNpfOffIdentity,
    publishImages: input.overrides?.publishImages ?? publishNpfEvidenceImages,
    updateLifecycle: input.overrides?.updateLifecycle ?? updateIntakeLifecycle,
  };
  const fence: NpfPublicationFence = {
    ownerId: job.reservationOwnerId,
    fencingVersion: job.reservationFencingVersion,
  };

  // 1. Re-prove the reservation immediately before any job/outcome mutation.
  const fenced = await ops.assertFence(pool as never, {
    canonicalGtin: job.canonicalGtin,
    destination: job.destination,
    ...fence,
  });
  if (!fenced) throw new Error('npf_publication_fence_lost');

  // 2–6. Re-load immutable receipt bindings and re-prove Gate 2.
  const candidate = await ops.loadCandidate(pool, job.receiptId);
  if (!candidate) throw new Error('npf_publication_receipt_missing');
  const canonicalGtin = chooseNpfGtinIdentity(candidate.barcode).primaryReservationKey;
  if (
    canonicalGtin !== job.canonicalGtin ||
    !candidate.payloadFingerprint ||
    candidate.payloadFingerprint !== job.intentSha256 ||
    !candidate.contributorIdHash
  ) {
    throw new Error('npf_publication_binding_changed');
  }
  const decision = await ops.loadDecision(pool, {
    receiptId: candidate.receiptId,
    canonicalGtin,
    evidenceFingerprint: candidate.payloadFingerprint,
  });
  const gate2 = evaluateNpfGate2ForUat({ humanDecision: decision });
  if (
    gate2.ok === false ||
    !gate2.publishable ||
    !decision ||
    decision.decisionId !== job.reviewerDecisionId
  ) {
    throw new Error('npf_publication_gate2_not_approved');
  }

  const outcomes = await ops.loadOutcomes(pool, job.jobId);
  const terminal: Record<NpfPublicationTrack, TrackTerminal> = {
    ea_admission: 'blocked',
    identity_fields: 'manual_review',
    images: 'manual_review',
  };

  // 7–8. EA is a durable, explicit blocked outcome; never mint or impersonate.
  const eaOutcome = outcomeFor(outcomes, 'ea_admission');
  if (eaOutcome?.status === 'intent_persisted') {
    await ops.claimTrack(pool as never, job.jobId, 'ea_admission', fence);
    await ops.recordTrack(pool, {
      jobId: job.jobId,
      track: 'ea_admission',
      fence,
      status: 'blocked',
      detail: NPF_EA_TRACK_BLOCK,
    });
  }

  // 9–10. Dispatch identity once. Uncertain/dispatching states use GET only.
  let wroteIdentityThisInvocation = false;
  const identityOutcome = outcomeFor(outcomes, 'identity_fields');
  if (identityOutcome?.status === 'intent_persisted') {
    const claimed = await ops.claimTrack(pool as never, job.jobId, 'identity_fields', fence);
    if (claimed) {
      const intent = job.intent as {
        productName?: string;
        brands?: string | null;
      };
      const dispatched = await ops.writeIdentity({
        jobId: job.jobId,
        barcode: canonicalGtin,
        productName: String(intent.productName || candidate.productName || ''),
        brands:
          typeof intent.brands === 'string' || intent.brands === null
            ? intent.brands
            : candidate.brand,
        destination: job.destination,
      });
      if (!dispatched.ok) {
        if (dispatched.status === 'uncertain') {
          await ops.recordUncertain(
            pool,
            job.jobId,
            'identity_fields',
            fence,
            dispatched.reason
          );
        } else {
          terminal.identity_fields = dispatched.status === 'blocked' ? 'blocked' : 'manual_review';
          await ops.recordTrack(pool, {
            jobId: job.jobId,
            track: 'identity_fields',
            fence,
            status: terminal.identity_fields,
            detail: dispatched.reason,
          });
        }
      } else {
        // HTTP write accepted — still requires independent read-back. Rveel has
        // durable proof that THIS fenced job initiated the write.
        wroteIdentityThisInvocation = true;
      }
    }
  }
  const refreshedIdentity = outcomeFor(
    await ops.loadOutcomes(pool, job.jobId),
    'identity_fields'
  );
  if (
    refreshedIdentity &&
    ['dispatching', 'uncertain', 'readback_required'].includes(refreshedIdentity.status)
  ) {
    const readback = await ops.readIdentity({
      barcode: canonicalGtin,
      destination: job.destination,
    });
    // Class A requires Rveel-side same-job proof: either we just wrote under this
    // fence, or a prior durable confirmation for this jobId exists. Field equality
    // alone is never A.
    const rveelConfirmedSameJob =
      wroteIdentityThisInvocation ||
      refreshedIdentity.status === 'confirmed' ||
      (typeof refreshedIdentity.detail === 'string' &&
        refreshedIdentity.detail.includes('off_identity_class_A') &&
        refreshedIdentity.detail.includes(job.jobId));
    const classification = classifyNpfOffIdentityOutcome({
      intent: {
        jobId: job.jobId,
        productName: String(job.intent.productName || candidate.productName || ''),
        brands:
          typeof job.intent.brands === 'string' || job.intent.brands === null
            ? (job.intent.brands as string | null)
            : candidate.brand,
      },
      readback,
      rveelConfirmedSameJob,
    });
    terminal.identity_fields =
      classification === 'A'
        ? 'confirmed'
        : classification === 'C'
          ? 'mismatch'
          : 'manual_review';
    await ops.recordTrack(pool, {
      jobId: job.jobId,
      track: 'identity_fields',
      fence,
      status: terminal.identity_fields,
      detail: `off_identity_class_${classification};job=${job.jobId}`,
    });
  } else if (refreshedIdentity?.status === 'blocked') {
    terminal.identity_fields = 'blocked';
  } else if (
    refreshedIdentity?.status === 'confirmed' ||
    refreshedIdentity?.status === 'mismatch' ||
    refreshedIdentity?.status === 'manual_review'
  ) {
    terminal.identity_fields = refreshedIdentity.status;
  }

  // 11–12. Image dispatch is independent; a crash never replays a dispatching track.
  const imageOutcome = outcomeFor(outcomes, 'images');
  if (imageOutcome?.status === 'intent_persisted') {
    const claimed = await ops.claimTrack(pool as never, job.jobId, 'images', fence);
    if (claimed) {
      const imageResults = await ops.publishImages({
        pool,
        receiptId: candidate.receiptId,
        barcode: canonicalGtin,
        jobId: job.jobId,
        destination: job.destination,
      });
      if (imageResults.length > 0 && imageResults.every(result => result.status === 'confirmed')) {
        terminal.images = 'confirmed';
      } else if (imageResults.every(result => result.status === 'blocked')) {
        terminal.images = 'blocked';
      } else if (imageResults.some(result => result.status === 'rejected')) {
        terminal.images = 'mismatch';
      } else {
        terminal.images = 'manual_review';
      }
      await ops.recordTrack(pool, {
        jobId: job.jobId,
        track: 'images',
        fence,
        status: terminal.images,
        detail: JSON.stringify(imageResults).slice(0, 1000),
      });
    }
  } else if (
    imageOutcome &&
    ['dispatching', 'uncertain', 'readback_required'].includes(imageOutcome.status)
  ) {
    terminal.images = 'manual_review';
    await ops.recordTrack(pool, {
      jobId: job.jobId,
      track: 'images',
      fence,
      status: 'manual_review',
      detail: 'npf_image_dispatch_not_replayed',
    });
  } else if (imageOutcome?.status === 'blocked') {
    terminal.images = 'blocked';
  } else if (
    imageOutcome?.status === 'confirmed' ||
    imageOutcome?.status === 'mismatch' ||
    imageOutcome?.status === 'manual_review'
  ) {
    terminal.images = imageOutcome.status;
  }

  // 13–14. Aggregate honestly and close only under the same reservation fence.
  const status: NpfPublicationSequenceResult['status'] =
    terminal.ea_admission === 'blocked' ||
    terminal.identity_fields === 'blocked' ||
    terminal.images === 'blocked'
      ? 'blocked'
      : Object.values(terminal).every(value => value === 'confirmed')
        ? 'completed'
        : 'manual_review';
  const summary = JSON.stringify(terminal);
  const finished = await ops.finishJob(pool, {
    jobId: job.jobId,
    fence,
    status,
    summary,
  });
  if (!finished) throw new Error('npf_publication_fence_lost');
  await ops.updateLifecycle(
    pool,
    candidate.receiptId,
    status === 'completed' ? 'available' : 'delayed',
    status === 'completed' ? 'published' : 'accepted_candidate'
  );
  return { jobId: job.jobId, status, tracks: terminal };
}

