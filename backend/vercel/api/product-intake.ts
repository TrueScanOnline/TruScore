/**
 * POST/GET /api/product-intake
 *
 * Segregated native product-intake (candidate records only on insert).
 * Never writes evidence_responses, canonical products, or EA tables from the insert path.
 * After durable receipt, a founder-authorised handoff module may invoke existing EA/OFF
 * contracts asynchronously (UAT-gated) without changing admission rules.
 * Default OFF via RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED !== '1'.
 * Never exposes uploaded photos as public URLs or public barcode→candidate lookup.
 *
 * Mandatory on POST: productName, front_of_pack photo, nutritionText, ingredientsText.
 * Optional: originsText, claimsText, certificationsText.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { continueAfterResponse } from '../lib/continueAfterResponse';
import { handoffPublicView, runProductIntakeHandoff } from '../lib/productIntakeHandoff';
import { ensureProductIntakeHandoffSchema, getIntakeHandoff } from '../lib/productIntakeHandoffPg';
import {
  checkIntakeRateLimit,
  ensureProductIntakeSchema,
  findByIdempotency,
  getIntakeByReceipt,
  insertIntakeCandidate,
  newReceiptPair,
  type IntakeRecord,
} from '../lib/productIntakePg';
import {
  PRODUCT_INTAKE_BARCODE_RE,
  cleanIntakeText,
  evaluateIdempotentReplay,
  validateIntakeMandatoryTexts,
  validateIntakePhotos,
} from '../lib/productIntakeValidation';

function handleCORS(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key');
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

function scheduleHandoff(poolFactory: () => Promise<import('pg').Pool>, record: IntakeRecord): void {
  continueAfterResponse(
    (async () => {
      const pool = await poolFactory();
      try {
        await runProductIntakeHandoff(pool, record);
      } finally {
        await pool.end().catch(() => undefined);
      }
    })().catch((error) => {
      console.error('[product-intake-handoff]', error instanceof Error ? error.message : error);
    })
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
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      if (!receiptId) {
        return res.status(200).json({ ok: true, enabled: true });
      }
      if (!token) {
        return res.status(400).json({ ok: false, reason: 'validation', message: 'Receipt credential required.' });
      }
      const pool = await getPool();
      try {
        await ensureProductIntakeSchema(pool);
        await ensureProductIntakeHandoffSchema(pool);
        const record = await getIntakeByReceipt(pool, receiptId, token);
        if (!record) {
          return res.status(404).json({ ok: false, reason: 'not_found', message: 'Receipt not found.' });
        }
        const retryHandoff =
          req.query.retryHandoff === '1' ||
          req.query.retryHandoff === 'true' ||
          req.query.retryHandoff === 'yes';
        if (retryHandoff) {
          // Token-gated retry only — never exposes private candidates by barcode alone.
          await runProductIntakeHandoff(pool, record);
        }
        const photoMeta = Array.isArray(record.photoMeta) ? record.photoMeta : [];
        const hasFrontPhoto = photoMeta.some(
          (p: { kind?: string; bytesStored?: boolean }) =>
            p && p.kind === 'front_of_pack' && (p.bytesStored === true || p.bytesStored === undefined)
        );
        const durableFrontBytes = Buffer.isBuffer(record.photoBytes)
          ? record.photoBytes.length > 0
          : record.photoBytes != null;
        const includePhoto =
          req.query.includePhoto === '1' ||
          req.query.includePhoto === 'true' ||
          req.query.includePhoto === 'yes';
        let frontPhotoBase64: string | null = null;
        let frontPhotoMimeType: 'image/jpeg' | 'image/png' | 'image/webp' | null = null;
        if (includePhoto && durableFrontBytes === true && record.photoBytes) {
          const buf = Buffer.isBuffer(record.photoBytes)
            ? record.photoBytes
            : Buffer.from(record.photoBytes as ArrayBuffer);
          if (buf.length > 0 && buf.length <= 2_500_000) {
            frontPhotoBase64 = buf.toString('base64');
            const metaFront = photoMeta.find(
              (p: { kind?: string; mimeType?: string }) => p && p.kind === 'front_of_pack'
            ) as { mimeType?: string } | undefined;
            const mime = metaFront?.mimeType;
            frontPhotoMimeType =
              mime === 'image/png' || mime === 'image/webp' || mime === 'image/jpeg'
                ? mime
                : 'image/jpeg';
          }
        }
        const handoff = handoffPublicView(await getIntakeHandoff(pool, record.receiptId));
        // Token-gated candidate restore fields only — never a public product URL or catalogue insert.
        return res.status(200).json({
          ok: true,
          receiptId: record.receiptId,
          barcode: record.barcode,
          status: record.status,
          productName: record.productName,
          brand: record.brand,
          brandUnknown: record.brandUnknown === true,
          ingredientsText: record.ingredientsText,
          nutritionText: record.nutritionText,
          originsText: record.originsText,
          claimsText: record.claimsText,
          certificationsText: record.certificationsText,
          hasFrontPhoto,
          /** True when front-of-pack BYTEA is present. Other photo kinds are metadata-only. */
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

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const headerIdem =
      typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
    const idempotencyKey =
      (typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '') || headerIdem;
    const barcode = typeof body.barcode === 'string' ? body.barcode : '';

    if (!PRODUCT_INTAKE_BARCODE_RE.test(barcode)) {
      return res.status(400).json({ ok: false, reason: 'validation', message: 'Barcode is missing or invalid.' });
    }
    if (!idempotencyKey || idempotencyKey.length > 120) {
      return res.status(400).json({ ok: false, reason: 'validation', message: 'Idempotency key required.' });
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

    const requestClientKey = clientKey(req);
    const pool = await getPool();
    try {
      await ensureProductIntakeSchema(pool);

      const existing = await findByIdempotency(pool, idempotencyKey);
      if (existing) {
        const replay = evaluateIdempotentReplay({
          existingBarcode: existing.barcode,
          requestBarcode: barcode,
          existingClientKey: existing.clientKey,
          requestClientKey: requestClientKey,
          existingReceiptToken: existing.receiptToken,
        });
        if (!replay.ok) {
          return res.status(replay.status).json({
            ok: false,
            reason: replay.reason,
            message: replay.message,
          });
        }
        // Same key + same context: return original candidate. Never overwrite with a new payload.
        // Retry incomplete downstream handoff without duplicating the candidate.
        scheduleHandoff(getPool, existing);
        return res.status(200).json({
          ok: true,
          receiptId: existing.receiptId,
          receiptToken: existing.receiptToken,
          barcode: existing.barcode,
          status: existing.status,
          receivedAt: existing.receivedAt.toISOString(),
          idempotentReplay: true,
          handoffScheduled: true,
        });
      }

      const allowed = await checkIntakeRateLimit(pool, requestClientKey);
      if (!allowed) {
        return res.status(429).json({ ok: false, reason: 'rate_limited', message: 'Too many submissions.' });
      }

      const { receiptId, receiptToken, receiptTokenHash } = newReceiptPair();
      const record = await insertIntakeCandidate(pool, {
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
        idempotencyKey,
        clientKey: requestClientKey,
      });

      // Durable receipt first; EA/OFF handoff is independent follow-up work.
      scheduleHandoff(getPool, record);

      return res.status(201).json({
        ok: true,
        receiptId: record.receiptId,
        receiptToken,
        barcode: record.barcode,
        status: 'received',
        receivedAt: record.receivedAt.toISOString(),
        durableFrontPhotoBytes: true,
        additionalPhotosMetadataOnly: photos.photos.nonFrontPhotoCount > 0,
        handoffScheduled: true,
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
