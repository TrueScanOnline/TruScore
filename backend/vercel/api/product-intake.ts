/**
 * POST/GET /api/product-intake
 *
 * Segregated native product-intake (candidate records only).
 * Default OFF via RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED !== '1'.
 * Never writes evidence_responses, canonical products, or EA tables.
 * Never exposes uploaded photos as public URLs.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  checkIntakeRateLimit,
  ensureProductIntakeSchema,
  findByIdempotency,
  getIntakeByReceipt,
  insertIntakeCandidate,
  newReceiptPair,
} from '../lib/productIntakePg';

const MAX_TEXT = 4000;
const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 2_500_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BARCODE_RE = /^\d{8,14}$/;
const PHOTO_KINDS = new Set([
  'front_of_pack',
  'ingredients',
  'nutrition',
  'origins',
  'claims',
  'certifications',
  'other',
]);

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

function cleanText(value: unknown, max = MAX_TEXT): string | null {
  if (typeof value !== 'string') return null;
  const t = value.replace(/\u0000/g, '').trim().slice(0, max);
  return t.length ? t : null;
}

function decodeBase64(raw: string): Buffer | null {
  try {
    const buf = Buffer.from(raw, 'base64');
    if (!buf.length) return null;
    return buf;
  } catch {
    return null;
  }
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
        const record = await getIntakeByReceipt(pool, receiptId, token);
        if (!record) {
          return res.status(404).json({ ok: false, reason: 'not_found', message: 'Receipt not found.' });
        }
        const photoMeta = Array.isArray(record.photoMeta) ? record.photoMeta : [];
        const hasFrontPhoto = photoMeta.some(
          (p: any) => p && p.kind === 'front_of_pack'
        );
        return res.status(200).json({
          ok: true,
          receiptId: record.receiptId,
          barcode: record.barcode,
          status: record.status,
          productName: record.productName,
          brand: record.brand,
          hasFrontPhoto,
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

    if (!BARCODE_RE.test(barcode)) {
      return res.status(400).json({ ok: false, reason: 'validation', message: 'Barcode is missing or invalid.' });
    }
    if (!idempotencyKey || idempotencyKey.length > 120) {
      return res.status(400).json({ ok: false, reason: 'validation', message: 'Idempotency key required.' });
    }

    const productName = cleanText(body.productName) ?? '';
    const brandUnknown = body.brandUnknown === true;
    const brand = brandUnknown ? null : cleanText(body.brand);
    const ingredientsText = cleanText(body.ingredientsText);
    const nutritionText = cleanText(body.nutritionText);
    const originsText = cleanText(body.originsText);
    const claimsText = cleanText(body.claimsText);
    const certificationsText = cleanText(body.certificationsText);

    const photosIn = Array.isArray(body.photos) ? body.photos : [];
    if (photosIn.length > MAX_PHOTOS) {
      return res.status(400).json({ ok: false, reason: 'validation', message: 'Too many photos.' });
    }

    const photoMeta: Array<{ kind: string; mimeType: string; byteLength: number }> = [];
    let frontBytes: Buffer | null = null;
    let hasFront = false;

    for (const raw of photosIn) {
      if (!raw || typeof raw !== 'object') {
        return res.status(400).json({ ok: false, reason: 'validation', message: 'Invalid photo payload.' });
      }
      const photo = raw as Record<string, unknown>;
      const kind = typeof photo.kind === 'string' ? photo.kind : '';
      const mimeType = typeof photo.mimeType === 'string' ? photo.mimeType : '';
      const base64 = typeof photo.base64 === 'string' ? photo.base64 : '';
      if (!PHOTO_KINDS.has(kind) || !ALLOWED_MIME.has(mimeType) || !base64) {
        return res.status(400).json({ ok: false, reason: 'validation', message: 'Unsupported or incomplete photo.' });
      }
      const bytes = decodeBase64(base64);
      if (!bytes || bytes.length > MAX_PHOTO_BYTES) {
        return res.status(400).json({ ok: false, reason: 'validation', message: 'Photo too large or invalid.' });
      }
      photoMeta.push({ kind, mimeType, byteLength: bytes.length });
      if (kind === 'front_of_pack') {
        hasFront = true;
        if (!frontBytes) frontBytes = bytes;
      }
    }

    if (!productName && !hasFront) {
      return res.status(400).json({
        ok: false,
        reason: 'validation',
        message: 'Add a product name or a front-of-pack photo.',
      });
    }

    const pool = await getPool();
    try {
      await ensureProductIntakeSchema(pool);

      const existing = await findByIdempotency(pool, idempotencyKey);
      if (existing) {
        if (existing.barcode !== barcode) {
          return res.status(409).json({
            ok: false,
            reason: 'duplicate',
            message: 'Idempotency key already used for a different barcode.',
          });
        }
        if (!existing.receiptToken) {
          return res.status(500).json({
            ok: false,
            reason: 'server',
            message: 'Prior receipt could not be replayed safely.',
          });
        }
        return res.status(200).json({
          ok: true,
          receiptId: existing.receiptId,
          receiptToken: existing.receiptToken,
          barcode: existing.barcode,
          status: existing.status,
          receivedAt: existing.receivedAt.toISOString(),
          idempotentReplay: true,
        });
      }

      const allowed = await checkIntakeRateLimit(pool, clientKey(req));
      if (!allowed) {
        return res.status(429).json({ ok: false, reason: 'rate_limited', message: 'Too many submissions.' });
      }

      const { receiptId, receiptToken, receiptTokenHash } = newReceiptPair();
      const record = await insertIntakeCandidate(pool, {
        receiptId,
        receiptTokenHash,
        receiptToken,
        barcode,
        productName: productName || null,
        brand,
        brandUnknown,
        ingredientsText,
        nutritionText,
        originsText,
        claimsText,
        certificationsText,
        photoMeta,
        photoBytes: frontBytes,
        status: 'received',
        idempotencyKey,
        clientKey: clientKey(req),
      });

      return res.status(201).json({
        ok: true,
        receiptId: record.receiptId,
        receiptToken,
        barcode: record.barcode,
        status: 'received',
        receivedAt: record.receivedAt.toISOString(),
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
