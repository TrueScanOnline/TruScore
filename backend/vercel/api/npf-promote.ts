/**
 * Authenticated Gate 2 → durable publication queue promotion.
 *
 * This endpoint never publishes directly. It re-proves every binding, acquires
 * a fenced GTIN reservation, and commits a durable queued job for the worker.
 */

import { randomBytes } from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateNpfReviewer, npfPool } from '../lib/npfContributorAuth';
import { chooseNpfGtinIdentity } from '../lib/npfGtinIdentity';
import {
  ensureNpfGtinReservationSchema,
  reserveNpfGtin,
} from '../lib/npfGtinReservation';
import {
  createNpfPublicationJob,
  ensureNpfPublicationJobSchema,
  findActiveNpfPublicationJob,
} from '../lib/npfPublicationJobs';
import {
  ensureNpfReviewSchema,
  getBoundNpfVerificationDecision,
} from '../lib/npfReviewStore';
import { canonicalJson } from '../lib/npfSubmissionContext';
import { evaluateNpfGate2ForUat } from '../lib/npfVerificationProtocol';
import {
  ensureProductIntakeSchema,
  getIntakeByReceiptForReview,
} from '../lib/productIntakePg';

function cors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Rveel-Founder-Admin'
  );
}

function publicationDestination(): 'staging' | 'public' | 'blocked' {
  const isolated =
    process.env.NPF_ISOLATED_DEPLOYMENT === '1' || process.env.NPF4_ISOLATED_UAT === '1';
  if (!isolated) return 'blocked';
  // Public arm remains opt-in and barcode-scoped; default stays staging when enabled.
  if (
    process.env.NPF_PUBLICATION_DESTINATION === 'public' &&
    process.env.OFF_LIVE_WRITE_EXECUTE === '1' &&
    process.env.NPF_PUBLIC_OFF_WRITES === '1' &&
    process.env.NPF_PUBLIC_OFF_CONSENT === '1'
  ) {
    return 'public';
  }
  if (
    process.env.NPF_PUBLICATION_DESTINATION === 'staging' &&
    process.env.NPF_OFF_STAGING_WRITE_ENABLED === '1'
  ) {
    return 'staging';
  }
  return 'blocked';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  }
  if (process.env.NPF_PUBLICATION_ENABLED !== '1') {
    return res.status(503).json({ ok: false, reason: 'npf_publication_not_enabled' });
  }
  try {
    const actor = await authenticateNpfReviewer(req.headers);
    if (!actor) return res.status(403).json({ ok: false, reason: 'reviewer_not_authorized' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const receiptId = typeof body.receiptId === 'string' ? body.receiptId : '';
    if (!/^pir_[a-f0-9]{24}$/.test(receiptId)) {
      return res.status(400).json({ ok: false, reason: 'receipt_invalid' });
    }
    const pool = await npfPool();
    try {
      await ensureProductIntakeSchema(pool);
      await ensureNpfReviewSchema(pool);
      await ensureNpfGtinReservationSchema(pool);
      await ensureNpfPublicationJobSchema(pool);
      const candidate = await getIntakeByReceiptForReview(pool, receiptId);
      if (!candidate || !candidate.payloadFingerprint || !candidate.contributorIdHash) {
        return res.status(409).json({ ok: false, reason: 'receipt_not_promotion_eligible' });
      }
      const identity = chooseNpfGtinIdentity(candidate.barcode);
      const decision = await getBoundNpfVerificationDecision(pool, {
        receiptId,
        canonicalGtin: identity.primaryReservationKey,
        evidenceFingerprint: candidate.payloadFingerprint,
      });
      const gate2 = evaluateNpfGate2ForUat({ humanDecision: decision });
      if (gate2.ok === false || !gate2.publishable || !decision) {
        return res.status(409).json({ ok: false, reason: 'gate2_approval_required' });
      }
      const active = await findActiveNpfPublicationJob(pool, {
        receiptId,
        intentSha256: candidate.payloadFingerprint,
      });
      if (active) {
        return res.status(200).json({
          ok: true,
          jobId: active.jobId,
          status: active.status,
          idempotentReplay: true,
        });
      }
      const destination = publicationDestination();
      const ownerId = `npfo_${randomBytes(12).toString('hex')}`;
      const reserved = await reserveNpfGtin(pool, {
        identity,
        destination,
        ownerId,
        leaseMs: 30 * 60 * 1000,
      });
      if (!reserved.ok) {
        return res.status(409).json({
          ok: false,
          reason: reserved.reason,
          conflicts: reserved.conflicts,
        });
      }
      const intent = {
        receiptId,
        canonicalGtin: identity.primaryReservationKey,
        contributorIdHash: candidate.contributorIdHash,
        evidenceFingerprint: candidate.payloadFingerprint,
        protocolVersion: decision.protocolVersion,
        reviewerDecisionId: decision.decisionId,
        productName: candidate.productName,
        brands: candidate.brand,
        evidence: candidate.photoMeta,
        destination,
        promotedAt: new Date().toISOString(),
      };
      // Canonicalization rejects non-JSON values before the durable job insert.
      canonicalJson(intent);
      const created = await createNpfPublicationJob(pool, {
        receiptId,
        canonicalGtin: identity.primaryReservationKey,
        destination,
        reservationOwnerId: reserved.lease.ownerId,
        reservationFencingVersion: reserved.lease.fencingVersion,
        intentSha256: candidate.payloadFingerprint,
        intent,
        reviewerDecisionId: decision.decisionId,
      });
      return res.status(202).json({
        ok: true,
        jobId: created.jobId,
        status: 'queued',
        destination,
      });
    } finally {
      await pool.end().catch(() => undefined);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'npf_promotion_failed';
    const status = reason.includes('unconfigured') ? 503 : 500;
    console.error('[npf-promote]', reason);
    return res.status(status).json({ ok: false, reason });
  }
}

