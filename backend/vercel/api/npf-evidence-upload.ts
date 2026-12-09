/**
 * Authenticated staged NPF evidence upload.
 *
 * Each finalize request carries one bounded image, keeping the request below
 * Vercel's approximately 4.5 MB default body limit. Assets are private
 * Postgres rows and become receipt evidence only when final intake binds them.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticateNpfContributor, npfPool } from '../lib/npfContributorAuth';
import {
  authorizeNpfEvidenceUpload,
  ensureNpfEvidenceSchema,
  finalizeNpfEvidenceUpload,
} from '../lib/npfEvidenceStore';
import { hashContributorId } from '../lib/npfSubmissionContext';
import {
  PRODUCT_INTAKE_ALLOWED_MIME,
  PRODUCT_INTAKE_BARCODE_RE,
  PRODUCT_INTAKE_PHOTO_KINDS,
  decodeIntakeBase64,
} from '../lib/productIntakeValidation';

function cors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  }
  try {
    const contributorId = await authenticateNpfContributor(req.headers);
    if (!contributorId) {
      return res.status(401).json({ ok: false, reason: 'contributor_credential_required' });
    }
    const contributorIdHash = hashContributorId(contributorId);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const action = typeof body.action === 'string' ? body.action : '';
    const pool = await npfPool();
    try {
      await ensureNpfEvidenceSchema(pool);
      if (action === 'authorize') {
        const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
        const kind = typeof body.kind === 'string' ? body.kind : '';
        const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
        const sha256 = typeof body.sha256 === 'string' ? body.sha256 : '';
        if (
          !PRODUCT_INTAKE_BARCODE_RE.test(barcode) ||
          !PRODUCT_INTAKE_PHOTO_KINDS.has(kind) ||
          !PRODUCT_INTAKE_ALLOWED_MIME.has(mimeType) ||
          !/^[a-f0-9]{64}$/.test(sha256)
        ) {
          return res.status(400).json({ ok: false, reason: 'evidence_authorization_invalid' });
        }
        const asset = await authorizeNpfEvidenceUpload(pool, {
          contributorIdHash,
          barcode,
          kind,
          mimeType,
          sha256,
        });
        return res.status(201).json({
          ok: true,
          assetId: asset.assetId,
          sha256: asset.sha256,
          lifecycleStatus: asset.lifecycleStatus,
          expiresAt: asset.expiresAt.toISOString(),
        });
      }
      if (action === 'finalize') {
        const assetId = typeof body.assetId === 'string' ? body.assetId : '';
        const sha256 = typeof body.sha256 === 'string' ? body.sha256 : '';
        const bytes = decodeIntakeBase64(typeof body.base64 === 'string' ? body.base64 : '');
        if (!/^npfea_[a-f0-9]{24}$/.test(assetId) || !bytes || !/^[a-f0-9]{64}$/.test(sha256)) {
          return res.status(400).json({ ok: false, reason: 'evidence_finalize_invalid' });
        }
        const asset = await finalizeNpfEvidenceUpload(pool, {
          assetId,
          contributorIdHash,
          bytes,
          sha256,
        });
        if (!asset) {
          return res.status(409).json({ ok: false, reason: 'evidence_authorization_stale' });
        }
        return res.status(200).json({
          ok: true,
          assetId: asset.assetId,
          sha256: asset.sha256,
          byteLength: asset.byteLength,
        });
      }
      return res.status(400).json({ ok: false, reason: 'invalid_action' });
    } finally {
      await pool.end().catch(() => undefined);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'npf_evidence_upload_failed';
    const status = message.includes('unconfigured') ? 503 : message.includes('invalid') ? 400 : 500;
    console.error('[npf-evidence-upload]', message);
    return res.status(status).json({ ok: false, reason: message });
  }
}

