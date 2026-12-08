/**
 * Segregated Postgres storage for native product-intake candidates.
 * Never writes evidence_responses, canonical products, or EA tables.
 */

import type { Pool } from 'pg';
import { createHash, randomBytes } from 'crypto';

export type IntakeStatus =
  | 'received'
  | 'under_review'
  | 'needs_more_information'
  | 'accepted_candidate'
  | 'rejected'
  | 'published';

export type IntakeRecord = {
  receiptId: string;
  receiptTokenHash: string;
  /** Capability secret for status reads / idempotent replay. Never a public URL. */
  receiptToken: string;
  barcode: string;
  productName: string | null;
  brand: string | null;
  brandUnknown: boolean;
  ingredientsText: string | null;
  nutritionText: string | null;
  originsText: string | null;
  claimsText: string | null;
  certificationsText: string | null;
  photoMeta: unknown;
  /** Durable front-of-pack bytes only — additional photo kinds are metadata-only. */
  photoBytes: Buffer | null;
  status: IntakeStatus;
  idempotencyKey: string;
  /** Submission context key (typically edge IP). Used to bound idempotent token replay. */
  clientKey: string | null;
  receivedAt: Date;
};

const DDL = `
CREATE TABLE IF NOT EXISTS rveel_product_intake_candidates (
  receipt_id TEXT PRIMARY KEY,
  receipt_token_hash TEXT NOT NULL,
  receipt_token TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL,
  product_name TEXT,
  brand TEXT,
  brand_unknown BOOLEAN NOT NULL DEFAULT FALSE,
  ingredients_text TEXT,
  nutrition_text TEXT,
  origins_text TEXT,
  claims_text TEXT,
  certifications_text TEXT,
  photo_meta JSONB NOT NULL DEFAULT '[]'::jsonb,
  photo_bytes BYTEA,
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  client_key TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_barcode ON rveel_product_intake_candidates (barcode);
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_received ON rveel_product_intake_candidates (received_at DESC);
`;

const RATE_DDL = `
CREATE TABLE IF NOT EXISTS rveel_product_intake_rate (
  client_key TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 0
);
`;

export function hashReceiptToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newReceiptPair(): { receiptId: string; receiptToken: string; receiptTokenHash: string } {
  const receiptId = `pir_${randomBytes(12).toString('hex')}`;
  const receiptToken = randomBytes(24).toString('base64url');
  return { receiptId, receiptToken, receiptTokenHash: hashReceiptToken(receiptToken) };
}

export async function ensureProductIntakeSchema(pool: Pool): Promise<void> {
  await pool.query(DDL);
  await pool.query(RATE_DDL);
}

export async function checkIntakeRateLimit(
  pool: Pool,
  clientKey: string,
  limit = 20,
  windowMs = 60 * 60 * 1000
): Promise<boolean> {
  const now = new Date();
  const { rows } = await pool.query(
    `SELECT window_start, hit_count FROM rveel_product_intake_rate WHERE client_key = $1`,
    [clientKey]
  );
  if (!rows[0]) {
    await pool.query(
      `INSERT INTO rveel_product_intake_rate (client_key, window_start, hit_count) VALUES ($1, $2, 1)
       ON CONFLICT (client_key) DO UPDATE SET window_start = EXCLUDED.window_start, hit_count = 1`,
      [clientKey, now.toISOString()]
    );
    return true;
  }
  const start = new Date(rows[0].window_start);
  if (now.getTime() - start.getTime() > windowMs) {
    await pool.query(
      `UPDATE rveel_product_intake_rate SET window_start = $2, hit_count = 1 WHERE client_key = $1`,
      [clientKey, now.toISOString()]
    );
    return true;
  }
  if (Number(rows[0].hit_count) >= limit) return false;
  await pool.query(`UPDATE rveel_product_intake_rate SET hit_count = hit_count + 1 WHERE client_key = $1`, [
    clientKey,
  ]);
  return true;
}

export async function findByIdempotency(pool: Pool, idempotencyKey: string): Promise<IntakeRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, receipt_token_hash, receipt_token, barcode, product_name, brand, brand_unknown,
            ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
            photo_meta, photo_bytes, status, idempotency_key, client_key, received_at
     FROM rveel_product_intake_candidates WHERE idempotency_key = $1`,
    [idempotencyKey]
  );
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function insertIntakeCandidate(
  pool: Pool,
  record: Omit<IntakeRecord, 'receivedAt'> & { clientKey: string | null }
): Promise<IntakeRecord> {
  const { rows } = await pool.query(
    `INSERT INTO rveel_product_intake_candidates (
      receipt_id, receipt_token_hash, receipt_token, barcode, product_name, brand, brand_unknown,
      ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
      photo_meta, photo_bytes, status, idempotency_key, client_key
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17
    )
    RETURNING receipt_id, receipt_token_hash, receipt_token, barcode, product_name, brand, brand_unknown,
              ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
              photo_meta, photo_bytes, status, idempotency_key, client_key, received_at`,
    [
      record.receiptId,
      record.receiptTokenHash,
      record.receiptToken,
      record.barcode,
      record.productName,
      record.brand,
      record.brandUnknown,
      record.ingredientsText,
      record.nutritionText,
      record.originsText,
      record.claimsText,
      record.certificationsText,
      JSON.stringify(record.photoMeta ?? []),
      record.photoBytes,
      record.status,
      record.idempotencyKey,
      record.clientKey,
    ]
  );
  return mapRow(rows[0]);
}

export async function getIntakeByReceipt(
  pool: Pool,
  receiptId: string,
  receiptToken: string
): Promise<IntakeRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, receipt_token_hash, receipt_token, barcode, product_name, brand, brand_unknown,
            ingredients_text, nutrition_text, origins_text, claims_text, certifications_text,
            photo_meta, photo_bytes, status, idempotency_key, client_key, received_at
     FROM rveel_product_intake_candidates WHERE receipt_id = $1`,
    [receiptId]
  );
  if (!rows[0]) return null;
  const hash = hashReceiptToken(receiptToken);
  if (rows[0].receipt_token_hash !== hash) return null;
  return mapRow(rows[0]);
}

function mapRow(row: any): IntakeRecord {
  return {
    receiptId: row.receipt_id,
    receiptTokenHash: row.receipt_token_hash,
    receiptToken: typeof row.receipt_token === 'string' ? row.receipt_token : '',
    barcode: row.barcode,
    productName: row.product_name,
    brand: row.brand,
    brandUnknown: row.brand_unknown === true,
    ingredientsText: row.ingredients_text,
    nutritionText: row.nutrition_text,
    originsText: row.origins_text,
    claimsText: row.claims_text,
    certificationsText: row.certifications_text,
    photoMeta: row.photo_meta,
    photoBytes: row.photo_bytes ?? null,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    clientKey: typeof row.client_key === 'string' ? row.client_key : null,
    receivedAt: new Date(row.received_at),
  };
}
