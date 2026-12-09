/**
 * Authenticated NPF Gate 2 decision.
 *
 * Reviewer identity always comes from a founder admin secret or an
 * allowlisted authenticated EA contributor; body-supplied reviewer ids are
 * ignored and rejected.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateNpfReviewer, npfPool } from '../lib/npfContributorAuth';
import { chooseNpfGtinIdentity } from '../lib/npfGtinIdentity';
import {
  ensureNpfReviewSchema,
  saveNpfVerificationDecision,
} from '../lib/npfReviewStore';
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  }
  try {
    const actor = await authenticateNpfReviewer(req.headers);
    if (!actor) return res.status(403).json({ ok: false, reason: 'reviewer_not_authorized' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    if ('reviewerId' in body) {
      return res.status(400).json({ ok: false, reason: 'reviewer_identity_is_server_derived' });
    }
    const receiptId = typeof body.receiptId === 'string' ? body.receiptId : '';
    const decision = typeof body.decision === 'string' ? body.decision : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    const findings = body.findings;
    if (
      !/^pir_[a-f0-9]{24}$/.test(receiptId) ||
      !['approved', 'more_info', 'reject', 'human_review'].includes(decision) ||
      !notes
    ) {
      return res.status(400).json({ ok: false, reason: 'review_decision_invalid' });
    }
    if (decision === 'approved' && (findings == null || typeof findings !== 'object')) {
      return res.status(400).json({
        ok: false,
        reason: 'substantive_findings_required',
        message:
          'Approved Gate 2 decisions require explicit NPF-VP-0 findings for every verification item.',
      });
    }
    const pool = await npfPool();
    try {
      await ensureProductIntakeSchema(pool);
      await ensureNpfReviewSchema(pool);
      const candidate = await getIntakeByReceiptForReview(pool, receiptId);
      if (!candidate) return res.status(404).json({ ok: false, reason: 'receipt_not_found' });
      if (!candidate.payloadFingerprint || !candidate.contributorIdHash) {
        return res.status(409).json({ ok: false, reason: 'receipt_not_promotion_eligible' });
      }
      const canonicalGtin = chooseNpfGtinIdentity(candidate.barcode).primaryReservationKey;
      if (
        (typeof body.canonicalGtin === 'string' && body.canonicalGtin !== canonicalGtin) ||
        (typeof body.evidenceFingerprint === 'string' &&
          body.evidenceFingerprint !== candidate.payloadFingerprint)
      ) {
        return res.status(409).json({ ok: false, reason: 'review_binding_conflict' });
      }
      const stored = await saveNpfVerificationDecision(pool, {
        receiptId,
        canonicalGtin,
        evidenceFingerprint: candidate.payloadFingerprint,
        reviewerId: actor.reviewerId,
        decision: decision as 'approved' | 'more_info' | 'reject' | 'human_review',
        notes,
        findings,
      });
      return res.status(201).json({
        ok: true,
        decisionId: stored.decisionId,
        receiptId: stored.receiptId,
        canonicalGtin: stored.canonicalGtin,
        evidenceFingerprint: stored.evidenceFingerprint,
        protocolVersion: stored.protocolVersion,
        decision: stored.decision,
        decidedAt: stored.decidedAt,
        findings: stored.findings,
      });
    } finally {
      await pool.end().catch(() => undefined);
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'npf_review_failed';
    const status = reason.includes('unconfigured') ? 503 : reason.includes('invalid') ? 400 : 500;
    console.error('[npf-review]', reason);
    return res.status(status).json({ ok: false, reason });
  }
}

