/**
 * POST/GET /api/product-intake
 *
 * Segregated native product-intake (candidate records only).
 * Never writes evidence_responses, canonical products, or EA tables.
 * Never schedules anonymous EA admission or elevated OFF handoff.
 * Default OFF via RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED !== '1'.
 * Never exposes uploaded photos as public URLs or public barcode→candidate lookup.
 *
 * Mandatory on POST: productName, front_of_pack photo, nutritionText, ingredientsText.
 * Optional: originsText, claimsText, certificationsText.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handoffPublicView } from '../lib/productIntakeHandoff';
import { ensureProductIntakeHandoffSchema, getIntakeHandoff } from '../lib/productIntakeHandoffPg';
import {
  checkIntakeRateLimit,
  ensureProductIntakeSchema,
  findByIdempotency,
  getIntakeByReceipt,
  insertIntakeCandidate,
  newReceiptPair,
  updateIntakeLifecycle,
} from '../lib/productIntakePg';
import { assertUnknownProductForIntake } from '../lib/productIntakeUnknownGate';
import {
  ensureNpfEvidenceSchema,
  getNpfEvidenceImages,
  insertNpfEvidenceImages,
} from '../lib/npfEvidenceStore';
import {
  evaluateIdempotentReplay,
  fingerprintSubmissionPayload,
} from '../lib/npfSubmissionContext';
import { evaluateNpfGate1 } from '../lib/npfVerificationProtocol';
import {
  PRODUCT_INTAKE_BARCODE_RE,
  cleanIntakeText,
  validateIntakeMandatoryTexts,
  validateIntakePhotos,
} from '../lib/productIntakeValidation';

function handleCORS(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Idempotency-Key, X-Rveel-Intake-Receipt-Token'
  );
}

function intakeEnabled(): boolean {
  return process.env.RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1';
}

function clientKey(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) return String(forwarded[0]);
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return 'unknown';
}

function receiptTokenFromRequest(req: VercelRequest): string {
  const header = req.headers['x-rveel-intake-receipt-token'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  if (Array.isArray(header) && header[0]) return String(header[0]).trim();
  // Legacy query token accepted only to read existing receipts; prefer header.
  return typeof req.query.token === 'string' ? req.query.token : '';
}

async function getPool() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) throw new Error('product_intake_database_unconfigured');
  const { Pool } = await import('pg');
  return new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  handleCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (!intakeEnabled()) {
    if (req.method === 'GET' && !req.query.receiptId) {
      return res.status(200).json({ ok: true, enabled: false });
    }
    return res.status(503).json({
      ok: false,
      reason: 'not_enabled',
      message: 'Native product intake is not enabled on this deployment.',
    });
  }

  try {
    if (req.method === 'GET') {
      const receiptId = typeof req.query.receiptId === 'string' ? req.query.receiptId : '';
      const token = receiptTokenFromRequest(req);
      if (!receiptId) {
        return res.status(200).json({ ok: true, enabled: true });
      }
      if (!token) {
        return res
          .status(400)
          .json({ ok: false, reason: 'validation', message: 'Receipt credential required.' });
      }
      // retryHandoff is intentionally ignored — EA/OFF handoff remains architecturally isolated.
      if (
        req.query.retryHandoff === '1' ||
        req.query.retryHandoff === 'true' ||
        req.query.retryHandoff === 'yes'
      ) {
        console.log(
          '[product-intake-handoff-isolated]',
          JSON.stringify({ receiptId, retryIgnored: true })
        );
      }
      const pool = await getPool();
      try {
        await ensureProductIntakeSchema(pool);
        await ensureNpfEvidenceSchema(pool);
        await ensureProductIntakeHandoffSchema(pool);
        const record = await getIntakeByReceipt(pool, receiptId, token);
        if (!record) {
          return res
            .status(404)
            .json({ ok: false, reason: 'not_found', message: 'Receipt not found.' });
        }
        const evidenceImages = await getNpfEvidenceImages(pool, record.receiptId);
        const frontEvidence = evidenceImages.find(image => image.kind === 'front_of_pack');
        const photoMeta = Array.isArray(record.photoMeta) ? record.photoMeta : [];
        const hasFrontPhoto =
          Boolean(frontEvidence) ||
          photoMeta.some(
            (p: { kind?: string; bytesStored?: boolean }) =>
              p &&
              p.kind === 'front_of_pack' &&
              (p.bytesStored === true || p.bytesStored === undefined)
          );
        const durableFrontBytes =
          Boolean(frontEvidence?.bytes.length) ||
          (Buffer.isBuffer(record.photoBytes)
            ? record.photoBytes.length > 0
            : record.photoBytes != null);
        const includePhoto =
          req.query.includePhoto === '1' ||
          req.query.includePhoto === 'true' ||
          req.query.includePhoto === 'yes';
        let frontPhotoBase64: string | null = null;
        let frontPhotoMimeType: 'image/jpeg' | 'image/png' | 'image/webp' | null = null;
        const durableFront = frontEvidence?.bytes ?? record.photoBytes;
        if (includePhoto && durableFrontBytes === true && durableFront) {
          const buf = Buffer.isBuffer(durableFront)
            ? durableFront
            : Buffer.from(durableFront as ArrayBuffer);
          if (buf.length > 0 && buf.length <= 2_500_000) {
            frontPhotoBase64 = buf.toString('base64');
            const metaFront = photoMeta.find(
              (p: { kind?: string; mimeType?: string }) => p && p.kind === 'front_of_pack'
            ) as { mimeType?: string } | undefined;
            const mime = frontEvidence?.mimeType ?? metaFront?.mimeType;
            frontPhotoMimeType =
              mime === 'image/png' || mime === 'image/webp' || mime === 'image/jpeg'
                ? mime
                : 'image/jpeg';
          }
        }
        const handoff = handoffPublicView(await getIntakeHandoff(pool, record.receiptId));
        return res.status(200).json({
          ok: true,
          receiptId: record.receiptId,
          barcode: record.barcode,
          status: record.status,
          lifecycleStatus: record.lifecycleStatus,
          productName: record.productName,
          brand: record.brand,
          brandUnknown: record.brandUnknown === true,
          ingredientsText: record.ingredientsText,
          nutritionText: record.nutritionText,
          originsText: record.originsText,
          claimsText: record.claimsText,
          certificationsText: record.certificationsText,
          hasFrontPhoto,
          durableFrontPhotoBytes: durableFrontBytes === true,
          photoMeta,
          frontPhotoBase64,
          frontPhotoMimeType,
          handoff,
          receivedAt: record.receivedAt.toISOString(),
        });
      } finally {
        await pool.end().catch(() => undefined);
      }
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, reason: 'method', message: 'Method not allowed.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string'
        ? req.headers['idempotency-key'].trim()
        : '';
    const idempotencyKey =
      (typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '') || headerIdem;
    const barcode = typeof body.barcode === 'string' ? body.barcode : '';

    if (!PRODUCT_INTAKE_BARCODE_RE.test(barcode)) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Barcode is missing or invalid.' });
    }
    if (!idempotencyKey || idempotencyKey.length > 120) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Idempotency key required.' });
    }
    const submissionId = typeof body.submissionId === 'string' ? body.submissionId.trim() : '';
    const authorityEnv = typeof body.authorityEnv === 'string' ? body.authorityEnv.trim() : '';
    const backendOrigin = typeof body.backendOrigin === 'string' ? body.backendOrigin.trim() : '';
    if (!/^pis_[A-Za-z0-9_-]{32}$/.test(submissionId)) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Submission identity required.' });
    }
    if (
      !['uat', 'production', 'unconfigured'].includes(authorityEnv) ||
      !/^https:\/\//i.test(backendOrigin)
    ) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Submission environment is invalid.' });
    }
    const serverAuthorityEnv = process.env.RVEEL_EVIDENCE_AUTHORITY_ENV;
    if (
      (serverAuthorityEnv === 'uat' || serverAuthorityEnv === 'production') &&
      authorityEnv !== serverAuthorityEnv
    ) {
      return res.status(409).json({
        ok: false,
        reason: 'environment_conflict',
        message: 'Submission environment does not match this service.',
      });
    }

    const productNameRaw = cleanIntakeText(body.productName) ?? '';
    const brandUnknown = body.brandUnknown === true;
    const brand = brandUnknown ? null : cleanIntakeText(body.brand);
    const ingredientsText = cleanIntakeText(body.ingredientsText);
    const nutritionText = cleanIntakeText(body.nutritionText);
    const originsText = cleanIntakeText(body.originsText);
    const claimsText = cleanIntakeText(body.claimsText);
    const certificationsText = cleanIntakeText(body.certificationsText);

    const mandatory = validateIntakeMandatoryTexts({
      productName: productNameRaw,
      ingredientsText,
      nutritionText,
    });
    if (!mandatory.ok) {
      return res.status(400).json(mandatory);
    }

    const photosIn = Array.isArray(body.photos) ? body.photos : [];
    const photos = validateIntakePhotos(photosIn);
    if (!photos.ok) {
      return res.status(400).json(photos);
    }

    let payloadFingerprint: string;
    try {
      payloadFingerprint = fingerprintSubmissionPayload({
        ...body,
        barcode,
        idempotencyKey,
        submissionId,
        authorityEnv,
        backendOrigin,
      }).fingerprint;
    } catch {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Submission payload is invalid.' });
    }

    const requestClientKey = clientKey(req);
    const pool = await getPool();
    try {
      await ensureProductIntakeSchema(pool);
      await ensureNpfEvidenceSchema(pool);

      // Replay is evaluated before the external unknown-product lookup. IP is
      // deliberately not an authorization input.
      const existing = await findByIdempotency(pool, idempotencyKey);
      if (existing) {
        const replay = evaluateIdempotentReplay({
          existingFingerprint: existing.payloadFingerprint,
          requestFingerprint: payloadFingerprint,
          existingSubmissionId: existing.submissionId,
          requestSubmissionId: submissionId,
          existingReceiptToken: existing.receiptToken,
        });
        if (!replay.ok) {
          return res.status(replay.status).json({
            ok: false,
            reason: replay.reason,
            message: replay.message,
          });
        }
        return res.status(200).json({
          ok: true,
          receiptId: existing.receiptId,
          receiptToken: existing.receiptToken,
          barcode: existing.barcode,
          status: existing.status,
          lifecycleStatus: existing.lifecycleStatus,
          receivedAt: existing.receivedAt.toISOString(),
          idempotentReplay: true,
          handoffScheduled: false,
        });
      }

      // Server-side unknown-product gate applies only to a genuinely new intake.
      // Retrieval failure is not treated as unknown.
      const unknownGate = await assertUnknownProductForIntake(barcode);
      if (!unknownGate.ok) {
        return res.status(unknownGate.status).json({
          ok: false,
          reason: unknownGate.reason,
          message: unknownGate.message,
        });
      }

      const allowed = await checkIntakeRateLimit(pool, requestClientKey);
      if (!allowed) {
        return res
          .status(429)
          .json({ ok: false, reason: 'rate_limited', message: 'Too many submissions.' });
      }

      const { receiptId, receiptToken, receiptTokenHash } = newReceiptPair();
      const tx = await pool.connect();
      let record;
      try {
        await tx.query('BEGIN');
        record = await insertIntakeCandidate(tx, {
          receiptId,
          receiptTokenHash,
          receiptToken,
          barcode,
          productName: mandatory.fields.productName,
          brand,
          brandUnknown,
          ingredientsText: mandatory.fields.ingredientsText,
          nutritionText: mandatory.fields.nutritionText,
          originsText,
          claimsText,
          certificationsText,
          photoMeta: photos.photos.photoMeta,
          photoBytes: photos.photos.frontBytes,
          status: 'received',
          lifecycleStatus: 'pending_evidence',
          idempotencyKey,
          payloadFingerprint,
          submissionId,
          contributorIdHash: null,
          authorityEnv,
          // IP remains only in the rate-limit table.
          clientKey: null,
        });
        const stored = await insertNpfEvidenceImages(tx, receiptId, photos.photos.allPhotos);
        const mandatoryFront = stored.find(
          image => image.kind === 'front_of_pack' && image.bytes.length > 0
        );
        const gate1 = evaluateNpfGate1({
          mandatoryTextValid: true,
          mandatoryEvidenceBytesStored: Boolean(mandatoryFront),
          evidenceHashesVerified:
            stored.length === photos.photos.allPhotos.length &&
            stored.every(image => /^[a-f0-9]{64}$/.test(image.sha256)),
        });
        if (!gate1.ok) throw new Error(`npf_gate1_failed:${gate1.reasons.join(',')}`);
        await updateIntakeLifecycle(tx, receiptId, gate1.lifecycleStatus);
        await tx.query('COMMIT');
      } catch (error) {
        await tx.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        tx.release();
      }

      return res.status(201).json({
        ok: true,
        receiptId: record.receiptId,
        receiptToken,
        barcode: record.barcode,
        status: 'received',
        lifecycleStatus: 'received',
        receivedAt: record.receivedAt.toISOString(),
        durableFrontPhotoBytes: true,
        additionalPhotosStored: photos.photos.nonFrontPhotoCount,
        handoffScheduled: false,
      });
    } finally {
      await pool.end().catch(() => undefined);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'server_error';
    if (message.includes('unconfigured')) {
      return res.status(503).json({
        ok: false,
        reason: 'unavailable',
        message: 'Intake storage is not configured on this deployment.',
      });
    }
    console.error('[product-intake]', message);
    return res.status(500).json({
      ok: false,
      reason: 'server',
      message: 'Server could not accept this submission.',
    });
  }
}
