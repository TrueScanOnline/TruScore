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
import { authenticateNpfContributor } from '../lib/npfContributorAuth';
import { handoffPublicView } from '../lib/productIntakeHandoff';
import { ensureProductIntakeHandoffSchema, getIntakeHandoff } from '../lib/productIntakeHandoffPg';
import {
  checkIntakeRateLimit,
  ensureProductIntakeSchema,
  findByIdempotency,
  getIntakeByReceipt,
  insertIntakeCandidate,
  encryptReceiptToken,
  newReceiptPair,
  updateIntakeLifecycle,
} from '../lib/productIntakePg';
import { assertUnknownProductForIntake } from '../lib/productIntakeUnknownGate';
import {
  ensureNpfEvidenceSchema,
  bindFinalizedNpfEvidence,
  getNpfEvidenceImages,
  insertNpfEvidenceImages,
} from '../lib/npfEvidenceStore';
import {
  evaluateIdempotentReplay,
  fingerprintSubmissionPayload,
  serverSubmissionBinding,
  hashContributorId,
} from '../lib/npfSubmissionContext';
import { evaluateNpfGate1 } from '../lib/npfVerificationProtocol';
import {
  PRODUCT_INTAKE_BARCODE_RE,
  cleanIntakeText,
  validateIntakeMandatoryTexts,
  validateIntakePhotos,
} from '../lib/productIntakeValidation';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../lib/npfDurableEaAuthorization';
import { chooseNpfGtinIdentity } from '../lib/npfGtinIdentity';

function handleCORS(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Idempotency-Key, X-Rveel-Intake-Receipt-Token'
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

function receiptTokenFromRequest(req: VercelRequest): { token: string; legacyQuery: boolean } {
  const header = req.headers['x-rveel-intake-receipt-token'];
  if (typeof header === 'string' && header.trim()) {
    return { token: header.trim(), legacyQuery: false };
  }
  if (Array.isArray(header) && header[0]) {
    return { token: String(header[0]).trim(), legacyQuery: false };
  }
  // Legacy query token accepted only for rows created before Instruction 004.
  const legacy = typeof req.query.token === 'string' ? req.query.token : '';
  if (legacy && !legacyQueryTokenLogged) {
    legacyQueryTokenLogged = true;
    console.warn('[product-intake] deprecated query receipt token used');
  }
  return { token: legacy, legacyQuery: Boolean(legacy) };
}

let legacyQueryTokenLogged = false;

const PRODUCT_INTAKE_MAX_INLINE_AGGREGATE_BYTES = 2_500_000;

function isIdempotencyUniqueViolation(error: unknown): boolean {
  const row = error as { code?: string; constraint?: string };
  return (
    row?.code === '23505' &&
    (row.constraint === 'rveel_product_intake_candidates_idempotency_key_key' ||
      String(row.constraint || '').includes('idempotency'))
  );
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
      const credential = receiptTokenFromRequest(req);
      const token = credential.token;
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
        if (credential.legacyQuery && record.receiptTokenCiphertext) {
          return res.status(400).json({
            ok: false,
            reason: 'receipt_header_required',
            message: 'Send the receipt credential in the request header.',
          });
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

    const contributorId = await authenticateNpfContributor(req.headers);
    if (!contributorId) {
      return res.status(401).json({
        ok: false,
        reason: 'contributor_credential_required',
        message: 'An authenticated contributor credential is required.',
      });
    }
    const contributorIdHash = hashContributorId(contributorId);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    // Vercel commonly rejects request bodies around 4.5 MB. Inline compatibility
    // is intentionally capped much lower; staged /api/npf-evidence-upload is preferred.
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 3_750_000) {
      return res.status(413).json({
        ok: false,
        reason: 'payload_too_large',
        message: 'Stage photos before submitting this receipt.',
      });
    }
    if ('authorityEnv' in body || 'backendOrigin' in body) {
      return res.status(400).json({
        ok: false,
        reason: 'server_authority_required',
        message: 'Submission authority is derived by the server.',
      });
    }
    const { authorityEnv, backendOrigin } = serverSubmissionBinding();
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
    if (!/^pis_[A-Za-z0-9_-]{32}$/.test(submissionId)) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Submission identity required.' });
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
    const stagedAssets = Array.isArray(body.evidenceAssets)
      ? body.evidenceAssets
          .filter(asset => asset && typeof asset === 'object')
          .map(asset => ({
            assetId:
              typeof (asset as Record<string, unknown>).assetId === 'string'
                ? String((asset as Record<string, unknown>).assetId)
                : '',
            sha256:
              typeof (asset as Record<string, unknown>).sha256 === 'string'
                ? String((asset as Record<string, unknown>).sha256)
                : '',
          }))
      : [];
    if ((!photos.ok && photosIn.length > 0) || (!photos.ok && !stagedAssets.length)) {
      return res.status(400).json(photos);
    }
    if (
      stagedAssets.some(
        asset => !/^npfea_[a-f0-9]{24}$/.test(asset.assetId) || !/^[a-f0-9]{64}$/.test(asset.sha256)
      )
    ) {
      return res
        .status(400)
        .json({ ok: false, reason: 'validation', message: 'Staged evidence is invalid.' });
    }
    if (
      photos.ok &&
      photos.photos.allPhotos.reduce((total, photo) => total + photo.bytes.length, 0) >
        PRODUCT_INTAKE_MAX_INLINE_AGGREGATE_BYTES
    ) {
      return res.status(413).json({
        ok: false,
        reason: 'payload_too_large',
        message: 'Stage photos before submitting this receipt.',
      });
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
        // Explicit original-contributor ownership before restoring a prior receipt.
        if (
          !existing.contributorIdHash ||
          existing.contributorIdHash !== contributorIdHash
        ) {
          return res.status(403).json({
            ok: false,
            reason: 'original_contributor_required',
            message: 'Only the original verified contributor may restore this receipt.',
          });
        }
        const replay = evaluateIdempotentReplay({
          existingFingerprint: existing.payloadFingerprint,
          requestFingerprint: payloadFingerprint,
          existingSubmissionId: existing.submissionId,
          requestSubmissionId: submissionId,
          existingReceiptToken: existing.receiptToken,
        });
        if (replay.ok === false) {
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
      if (unknownGate.ok === false) {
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
      const receiptTokenCiphertext = encryptReceiptToken(receiptToken);
      const tx = await pool.connect();
      let record;
      let additionalPhotosStored = 0;
      try {
        await tx.query('BEGIN');
        const stored = stagedAssets.length
          ? await bindFinalizedNpfEvidence(tx, {
              receiptId,
              contributorIdHash,
              barcode,
              assets: stagedAssets,
            })
          : [];
        if (photos.ok) {
          stored.push(
            ...(await insertNpfEvidenceImages(tx, receiptId, photos.photos.allPhotos))
          );
        }
        const mandatoryFront = stored.find(
          image => image.kind === 'front_of_pack' && image.bytes.length > 0
        );
        const photoMeta = stored.map(image => ({
          kind: image.kind,
          mimeType: image.mimeType,
          byteLength: image.byteLength,
          sha256: image.sha256,
          bytesStored: true,
        }));
        record = await insertIntakeCandidate(tx, {
          receiptId,
          receiptTokenHash,
          receiptToken: '',
          receiptTokenCiphertext,
          barcode,
          productName: mandatory.fields.productName,
          brand,
          brandUnknown,
          ingredientsText: mandatory.fields.ingredientsText,
          nutritionText: mandatory.fields.nutritionText,
          originsText,
          claimsText,
          certificationsText,
          photoMeta,
          photoBytes: mandatoryFront?.bytes ?? null,
          status: 'received',
          lifecycleStatus: 'pending_evidence',
          idempotencyKey,
          payloadFingerprint,
          submissionId,
          contributorIdHash,
          authorityEnv,
          // IP remains only in the rate-limit table.
          clientKey: null,
        });
        const gate1 = evaluateNpfGate1({
          mandatoryTextValid: true,
          mandatoryEvidenceBytesStored: Boolean(mandatoryFront),
          evidenceHashesVerified:
            stored.length === stagedAssets.length + (photos.ok ? photos.photos.allPhotos.length : 0) &&
            stored.every(image => /^[a-f0-9]{64}$/.test(image.sha256)),
        });
        if (gate1.ok === false) throw new Error(`npf_gate1_failed:${gate1.reasons.join(',')}`);
        await updateIntakeLifecycle(tx, receiptId, gate1.lifecycleStatus);
        additionalPhotosStored = stored.filter(image => image.kind !== 'front_of_pack').length;
        await tx.query('COMMIT');
      } catch (error) {
        await tx.query('ROLLBACK').catch(() => undefined);
        if (isIdempotencyUniqueViolation(error)) {
          const winner = await findByIdempotency(pool, idempotencyKey);
          if (!winner) {
            return res.status(500).json({
              ok: false,
              reason: 'replay_unavailable',
              message: 'Prior submission cannot be replayed safely.',
            });
          }
          if (!winner.contributorIdHash || winner.contributorIdHash !== contributorIdHash) {
            return res.status(403).json({
              ok: false,
              reason: 'original_contributor_required',
              message: 'Only the original verified contributor may restore this receipt.',
            });
          }
          const replay = evaluateIdempotentReplay({
            existingFingerprint: winner.payloadFingerprint,
            requestFingerprint: payloadFingerprint,
            existingSubmissionId: winner.submissionId,
            requestSubmissionId: submissionId,
            existingReceiptToken: winner.receiptToken,
          });
          if (replay.ok === false) {
            return res.status(replay.status).json({
              ok: false,
              reason: replay.reason,
              message: replay.message,
            });
          }
          return res.status(200).json({
            ok: true,
            receiptId: winner.receiptId,
            receiptToken: winner.receiptToken,
            barcode: winner.barcode,
            status: winner.status,
            lifecycleStatus: winner.lifecycleStatus,
            receivedAt: winner.receivedAt.toISOString(),
            idempotentReplay: true,
            handoffScheduled: false,
          });
        }
        throw error;
      } finally {
        tx.release();
      }

      // Server-side durable EA authorisation — survives app close (F3).
      let durableAuthorizationId: string | undefined;
      try {
        await ensureNpfDurableEaAuthSchema(pool);
        const issued = await issueNpfDurableEaAuthorization(pool, {
          contributorAuthenticated: true,
          contributorId,
          receiptId: record.receiptId,
          canonicalGtin: chooseNpfGtinIdentity(record.barcode).primaryReservationKey,
          evidenceFingerprint: payloadFingerprint,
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
        durableAuthorizationId = issued.authorizationId;
      } catch (authError) {
        console.error(
          '[product-intake] durable_ea_auth_issue_failed',
          authError instanceof Error ? authError.message : 'unknown'
        );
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
        additionalPhotosStored,
        handoffScheduled: false,
        durableAuthorizationId: durableAuthorizationId || null,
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
