/**
 * Fenced NPF publication sequence (Instruction 005).
 *
 * Ordering:
 *  fence → bindings → Gate2 → durable EA auth (if present) →
 *  OFF preflight → identity create only on authoritative not_found →
 *  images only after identity confirmed →
 *  OFF ingredients/nutrition fields only after identity + EA confirmed
 *  (separate from EA admission; independent read-back required) →
 *  honest lifecycle.
 *
 * External OFF create-or-update race remains: local reservation cannot stop
 * concurrent third-party OFF editors. Containment = preflight + read-back +
 * no blind overwrite.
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
  writeNpfOffPublicIdentity,
} from './npfOffIdentityTransport';
import { publishNpfEvidenceImages } from './npfOffImageOrchestrator';
import {
  admissionKeyFromEaTrackDetail,
  redeemNpfEaAdmissionIfAuthorized,
} from './npfEaAdmissionRedeem';
import {
  buildNpfApprovedOffFieldsFromCandidate,
  isRecoverableOffFieldsDetail,
  publishNpfOffFieldsWithReadback,
} from './npfOffFieldsPublication';

export const NPF_EA_TRACK_BLOCK = 'NPF_EA_DURABLE_AUTHORIZATION_REQUIRED' as const;

type TrackTerminal =
  | 'confirmed'
  | 'blocked'
  | 'manual_review'
  | 'mismatch'
  | 'awaiting_auth'
  | 'readback_required';

export type NpfPublicationSequenceResult = {
  jobId: string;
  status: 'completed' | 'blocked' | 'manual_review' | 'awaiting_auth' | 'awaiting_off_fields';
  tracks: Record<NpfPublicationTrack, TrackTerminal>;
  /** Catalogue may be available while processing incomplete. */
  productAvailable: boolean;
  processingComplete: boolean;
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
  redeemEa?: typeof redeemNpfEaAdmissionIfAuthorized;
  publishOffFields?: typeof publishNpfOffFieldsWithReadback;
};

function outcomeFor(
  outcomes: NpfPublicationOutcome[],
  track: NpfPublicationTrack
): NpfPublicationOutcome | undefined {
  return outcomes.find(outcome => outcome.track === track);
}

function intentFields(job: NpfPublicationJob, candidate: { productName: string | null; brand: string | null }) {
  return {
    jobId: job.jobId,
    productName: String(job.intent.productName || candidate.productName || ''),
    brands:
      typeof job.intent.brands === 'string' || job.intent.brands === null
        ? (job.intent.brands as string | null)
        : candidate.brand,
  };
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
    writeIdentity:
      input.overrides?.writeIdentity ??
      (async args =>
        args.destination === 'public'
          ? writeNpfOffPublicIdentity(args)
          : writeNpfOffIdentity(args)),
    readIdentity: input.overrides?.readIdentity ?? readBackNpfOffIdentity,
    publishImages: input.overrides?.publishImages ?? publishNpfEvidenceImages,
    updateLifecycle: input.overrides?.updateLifecycle ?? updateIntakeLifecycle,
    redeemEa: input.overrides?.redeemEa ?? redeemNpfEaAdmissionIfAuthorized,
    publishOffFields: input.overrides?.publishOffFields ?? publishNpfOffFieldsWithReadback,
  };
  const fence: NpfPublicationFence = {
    ownerId: job.reservationOwnerId,
    fencingVersion: job.reservationFencingVersion,
  };

  const fenced = await ops.assertFence(pool as never, {
    canonicalGtin: job.canonicalGtin,
    destination: job.destination,
    ...fence,
  });
  if (!fenced) throw new Error('npf_publication_fence_lost');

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
    ea_admission: 'awaiting_auth',
    identity_fields: 'manual_review',
    images: 'manual_review',
    off_fields: 'manual_review',
  };
  const intent = intentFields(job, candidate);

  // --- EA redeem (non-fatal if auth missing) ---
  const eaOutcome = outcomeFor(outcomes, 'ea_admission');
  if (eaOutcome?.status === 'intent_persisted') {
    const claimed = await ops.claimTrack(pool as never, job.jobId, 'ea_admission', fence);
    if (claimed) {
      const redeemed = await ops.redeemEa({
        pool,
        job,
        candidate,
        fence,
      });
      terminal.ea_admission =
        redeemed.status === 'confirmed'
          ? 'confirmed'
          : redeemed.status === 'awaiting_auth'
            ? 'awaiting_auth'
            : redeemed.status === 'blocked'
              ? 'blocked'
              : 'manual_review';
      await ops.recordTrack(pool, {
        jobId: job.jobId,
        track: 'ea_admission',
        fence,
        status: terminal.ea_admission === 'awaiting_auth' ? 'intent_persisted' : terminal.ea_admission,
        detail: redeemed.detail,
      });
    }
  } else if (
    eaOutcome?.status === 'confirmed' ||
    eaOutcome?.status === 'blocked' ||
    eaOutcome?.status === 'manual_review'
  ) {
    terminal.ea_admission = eaOutcome.status as TrackTerminal;
  }

  // --- Identity: PREFLIGHT before any write (F1) ---
  let wroteIdentityThisInvocation = false;
  const identityOutcome = outcomeFor(outcomes, 'identity_fields');

  if (identityOutcome?.status === 'intent_persisted') {
    const claimed = await ops.claimTrack(pool as never, job.jobId, 'identity_fields', fence);
    if (claimed) {
      const preflight = await ops.readIdentity({
        barcode: canonicalGtin,
        destination: job.destination,
      });

      if (preflight.retrievalFailed) {
        await ops.recordUncertain(
          pool,
          job.jobId,
          'identity_fields',
          fence,
          'npf_off_preflight_retrieval_failed'
        );
        terminal.identity_fields = 'manual_review';
      } else if (preflight.available) {
        const priorConfirmed =
          typeof identityOutcome.detail === 'string' &&
          identityOutcome.detail.includes('off_identity_class_A') &&
          identityOutcome.detail.includes(job.jobId);
        const classification = classifyNpfOffIdentityOutcome({
          intent,
          readback: preflight,
          rveelConfirmedSameJob: priorConfirmed,
        });
        if (classification === 'A') {
          terminal.identity_fields = 'confirmed';
          await ops.recordTrack(pool, {
            jobId: job.jobId,
            track: 'identity_fields',
            fence,
            status: 'confirmed',
            detail: `off_identity_class_A;job=${job.jobId};preflight`,
          });
        } else if (classification === 'C') {
          terminal.identity_fields = 'mismatch';
          await ops.recordTrack(pool, {
            jobId: job.jobId,
            track: 'identity_fields',
            fence,
            status: 'mismatch',
            detail: `off_identity_class_C;job=${job.jobId};preflight`,
          });
        } else {
          // B — independently established compatible product: no NPF create.
          terminal.identity_fields = 'manual_review';
          await ops.recordTrack(pool, {
            jobId: job.jobId,
            track: 'identity_fields',
            fence,
            status: 'manual_review',
            detail: `off_identity_class_B;job=${job.jobId};existing_product_no_create`,
          });
        }
      } else {
        // Authoritative not_found → eligible create (residual external race documented).
        const dispatched = await ops.writeIdentity({
          jobId: job.jobId,
          barcode: canonicalGtin,
          productName: intent.productName,
          brands: intent.brands,
          destination: job.destination,
        });
        if (!dispatched.ok) {
          if (dispatched.status === 'uncertain') {
            await ops.recordUncertain(pool, job.jobId, 'identity_fields', fence, dispatched.reason);
            terminal.identity_fields = 'manual_review';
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
          wroteIdentityThisInvocation = true;
        }
      }
    }
  }

  const refreshedIdentity = outcomeFor(await ops.loadOutcomes(pool, job.jobId), 'identity_fields');
  if (
    refreshedIdentity &&
    ['dispatching', 'uncertain', 'readback_required'].includes(refreshedIdentity.status)
  ) {
    const readback = await ops.readIdentity({
      barcode: canonicalGtin,
      destination: job.destination,
    });
    const rveelConfirmedSameJob =
      wroteIdentityThisInvocation ||
      (typeof refreshedIdentity.detail === 'string' &&
        refreshedIdentity.detail.includes('off_identity_class_A') &&
        refreshedIdentity.detail.includes(job.jobId));
    const classification = classifyNpfOffIdentityOutcome({
      intent,
      readback,
      rveelConfirmedSameJob,
    });
    terminal.identity_fields =
      classification === 'A' ? 'confirmed' : classification === 'C' ? 'mismatch' : 'manual_review';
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

  // --- Images only after identity confirmed (F2) ---
  const identityOk = terminal.identity_fields === 'confirmed';
  const imageOutcome = outcomeFor(outcomes, 'images');
  if (!identityOk) {
    terminal.images = 'manual_review';
    if (imageOutcome?.status === 'intent_persisted') {
      await ops.recordTrack(pool, {
        jobId: job.jobId,
        track: 'images',
        fence,
        status: 'manual_review',
        detail: `npf_images_blocked_until_identity;identity=${terminal.identity_fields}`,
      });
    }
  } else if (imageOutcome?.status === 'intent_persisted') {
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

  // --- OFF ingredients/nutrition fields: only after identity + EA (F1/F2/021) ---
  const refreshedOutcomes = await ops.loadOutcomes(pool, job.jobId);
  const offFieldsOutcome = outcomeFor(refreshedOutcomes, 'off_fields');
  const eaConfirmed = terminal.ea_admission === 'confirmed';
  const identityConfirmed = terminal.identity_fields === 'confirmed';
  const offFieldsRetryable =
    !!offFieldsOutcome &&
    ['intent_persisted', 'readback_required', 'mismatch', 'manual_review'].includes(
      offFieldsOutcome.status
    ) &&
    (offFieldsOutcome.status === 'intent_persisted' ||
      isRecoverableOffFieldsDetail(offFieldsOutcome.detail));

  if (!identityConfirmed || !eaConfirmed) {
    terminal.off_fields = 'manual_review';
    if (offFieldsOutcome?.status === 'intent_persisted') {
      await ops.recordTrack(pool, {
        jobId: job.jobId,
        track: 'off_fields',
        fence,
        status: 'manual_review',
        detail: `npf_off_fields_blocked_until_identity_and_ea;identity=${terminal.identity_fields};ea=${terminal.ea_admission}`,
      });
    }
  } else if (offFieldsOutcome?.status === 'confirmed') {
    terminal.off_fields = 'confirmed';
  } else if (offFieldsOutcome?.status === 'blocked') {
    terminal.off_fields = 'blocked';
  } else if (offFieldsRetryable) {
    const eaDetail =
      outcomeFor(refreshedOutcomes, 'ea_admission')?.detail ||
      outcomeFor(outcomes, 'ea_admission')?.detail ||
      '';
    const submissionKey = admissionKeyFromEaTrackDetail(eaDetail);
    const approvedFields = buildNpfApprovedOffFieldsFromCandidate({
      barcode: job.canonicalGtin,
      ingredientsText: candidate.ingredientsText,
      nutritionText: candidate.nutritionText,
    });

    const runPublish = async () => {
      if (!submissionKey) {
        terminal.off_fields = 'manual_review';
        await ops.recordTrack(pool, {
          jobId: job.jobId,
          track: 'off_fields',
          fence,
          status: 'manual_review',
          detail: 'npf_off_fields_admission_key_missing',
        });
        return;
      }
      if (!approvedFields) {
        terminal.off_fields = 'manual_review';
        await ops.recordTrack(pool, {
          jobId: job.jobId,
          track: 'off_fields',
          fence,
          status: 'manual_review',
          detail: 'npf_off_fields_intent_incomplete:approved_payload_unbuildable',
        });
        return;
      }
      const published = await ops.publishOffFields({
        pool,
        barcode: job.canonicalGtin,
        submissionKey,
        destination: job.destination,
        approvedFields,
      });
      terminal.off_fields =
        published.status === 'confirmed'
          ? 'confirmed'
          : published.status === 'mismatch'
            ? 'mismatch'
            : published.status === 'readback_required'
              ? 'readback_required'
              : published.status === 'blocked'
                ? 'blocked'
                : 'manual_review';
      await ops.recordTrack(pool, {
        jobId: job.jobId,
        track: 'off_fields',
        fence,
        status:
          terminal.off_fields === 'readback_required'
            ? 'readback_required'
            : terminal.off_fields,
        detail: published.detail,
      });
    };

    if (offFieldsOutcome.status === 'intent_persisted') {
      const claimed = await ops.claimTrack(pool as never, job.jobId, 'off_fields', fence);
      if (claimed) await runPublish();
    } else {
      // Already dispatched / interrupted read-back / recoverable mismatch — reconcile without resealing.
      await runPublish();
    }
  }

  const productAvailable = terminal.identity_fields === 'confirmed';
  const processingComplete =
    terminal.identity_fields === 'confirmed' &&
    terminal.images === 'confirmed' &&
    terminal.ea_admission === 'confirmed' &&
    terminal.off_fields === 'confirmed';

  const offFieldsRecoverableIncomplete =
    !processingComplete &&
    eaConfirmed &&
    identityConfirmed &&
    terminal.off_fields !== 'blocked' &&
    terminal.off_fields !== 'confirmed' &&
    isRecoverableOffFieldsDetail(
      outcomeFor(await ops.loadOutcomes(pool, job.jobId), 'off_fields')?.detail ||
        terminal.off_fields
    );

  // Do not permanently seal awaiting_auth / recoverable OFF-field states.
  const status: NpfPublicationSequenceResult['status'] = processingComplete
    ? 'completed'
    : terminal.ea_admission === 'awaiting_auth' &&
        terminal.identity_fields === 'confirmed' &&
        (terminal.images === 'confirmed' || terminal.images === 'manual_review')
      ? 'awaiting_auth'
      : offFieldsRecoverableIncomplete
        ? 'awaiting_off_fields'
        : terminal.identity_fields === 'blocked' ||
            terminal.images === 'blocked' ||
            terminal.off_fields === 'blocked'
          ? 'blocked'
          : 'manual_review';

  const finished = await ops.finishJob(pool, {
    jobId: job.jobId,
    fence,
    status:
      status === 'awaiting_auth'
        ? 'awaiting_auth'
        : status === 'awaiting_off_fields'
          ? 'awaiting_off_fields'
          : status,
    summary: JSON.stringify({ ...terminal, productAvailable, processingComplete }),
    executionOwnerId: job.executionOwnerId,
  });
  if (!finished) throw new Error('npf_publication_fence_lost');

  await ops.updateLifecycle(
    pool,
    candidate.receiptId,
    productAvailable
      ? 'available'
      : status === 'awaiting_auth' || status === 'awaiting_off_fields'
        ? 'processing'
        : 'delayed',
    productAvailable && processingComplete
      ? 'published'
      : productAvailable
        ? 'accepted_candidate'
        : 'under_review'
  );

  return {
    jobId: job.jobId,
    status,
    tracks: terminal,
    productAvailable,
    processingComplete,
  };
}
