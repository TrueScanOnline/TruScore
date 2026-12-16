/**
 * Issue durable NPF EA contribution authorisation while contributor is online.
 * Does not admit evidence and does not mint credentials.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateNpfContributor, npfPool } from '../lib/npfContributorAuth';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../lib/npfDurableEaAuthorization';
import { chooseNpfGtinIdentity } from '../lib/npfGtinIdentity';
import { ensureProductIntakeSchema, getIntakeByReceipt } from '../lib/productIntakePg';
import { serverSubmissionBinding } from '../lib/npfSubmissionContext';
import { assertOriginalContributorOwnership } from '../lib/npfEaAdmissionRedeem';

function cors(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Rveel-Intake-Receipt-Token'
  );
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  }

  const contributorId = await authenticateNpfContributor(req.headers);
  if (!contributorId) {
    return res.status(401).json({ ok: false, reason: 'contributor_credential_required' });
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const receiptId = typeof body.receiptId === 'string' ? body.receiptId : '';
  const receiptToken =
    (typeof req.headers['x-rveel-intake-receipt-token'] === 'string'
      ? req.headers['x-rveel-intake-receipt-token']
      : '') || (typeof body.receiptToken === 'string' ? body.receiptToken : '');
  if (!/^pir_[a-f0-9]{24}$/.test(receiptId) || !receiptToken) {
    return res.status(400).json({ ok: false, reason: 'validation', message: 'Receipt required.' });
  }

  const pool = await npfPool();
  try {
    await ensureProductIntakeSchema(pool);
    await ensureNpfDurableEaAuthSchema(pool);
    const record = await getIntakeByReceipt(pool, receiptId, receiptToken);
    if (!record || !record.payloadFingerprint || !record.contributorIdHash) {
      return res.status(404).json({ ok: false, reason: 'not_found' });
    }
    // Receipt possession alone does not grant another contributor EA authorisation.
    if (
      !assertOriginalContributorOwnership({
        authenticatedContributorId: contributorId,
        storedContributorIdHash: record.contributorIdHash,
      })
    ) {
      return res.status(403).json({
        ok: false,
        reason: 'original_contributor_required',
        message: 'Only the original verified contributor may authorise processing.',
      });
    }
    const { authorityEnv, backendOrigin } = serverSubmissionBinding();
    const issued = await issueNpfDurableEaAuthorization(pool, {
      contributorAuthenticated: true,
      contributorId,
      receiptId: record.receiptId,
      canonicalGtin: chooseNpfGtinIdentity(record.barcode).primaryReservationKey,
      evidenceFingerprint: record.payloadFingerprint,
      permittedDomains: [
        'ingredients_nutrition',
        'origins',
        'packet_claims',
        'certifications',
      ],
      permittedOperation: 'submit_reviewed_units',
      authorityEnv,
      backendOrigin,
    });
    return res.status(201).json({
      ok: true,
      authorizationId: issued.authorizationId,
      token: issued.token,
      expiresAt: issued.expiresAt.toISOString(),
      note: 'Durable processing authorisation for this exact contribution only.',
    });
  } finally {
    await pool.end().catch(() => undefined);
  }
}
