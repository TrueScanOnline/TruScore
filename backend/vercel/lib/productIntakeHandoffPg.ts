/**
 * Durable downstream handoff status for product-intake candidates.
 * Correlated by receipt_id — independent of EA/OFF tables.
 */

import type { Pool } from 'pg';

export type HandoffOpStatus =
  | 'pending'
  | 'ok'
  | 'failed'
  | 'skipped_synthetic'
  | 'skipped_unconfigured'
  | 'skipped_no_data'
  | 'pending_founder_live_approval'
  /** Architectural recovery: EA/OFF handoff must not execute. */
  | 'skipped_architecture_recovery';

export type IntakeHandoffRecord = {
  receiptId: string;
  barcode: string;
  eaStatus: HandoffOpStatus;
  eaSubmissionKey: string | null;
  eaDetail: string | null;
  offFieldsStatus: HandoffOpStatus;
  offFieldsDetail: string | null;
  offImageStatus: HandoffOpStatus;
  offImageDetail: string | null;
  updatedAt: Date;
};

const HANDOFF_DDL = `
CREATE TABLE IF NOT EXISTS rveel_product_intake_handoff (
  receipt_id TEXT PRIMARY KEY,
  barcode TEXT NOT NULL,
  ea_status TEXT NOT NULL DEFAULT 'pending',
  ea_submission_key TEXT,
  ea_detail TEXT,
  off_fields_status TEXT NOT NULL DEFAULT 'pending',
  off_fields_detail TEXT,
  off_image_status TEXT NOT NULL DEFAULT 'pending',
  off_image_detail TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rveel_product_intake_handoff_barcode
  ON rveel_product_intake_handoff (barcode);
`;

export async function ensureProductIntakeHandoffSchema(pool: Pool): Promise<void> {
  await pool.query(HANDOFF_DDL);
}

export async function upsertIntakeHandoff(
  pool: Pool,
  row: Omit<IntakeHandoffRecord, 'updatedAt'>
): Promise<IntakeHandoffRecord> {
  const { rows } = await pool.query(
    `INSERT INTO rveel_product_intake_handoff (
      receipt_id, barcode, ea_status, ea_submission_key, ea_detail,
      off_fields_status, off_fields_detail, off_image_status, off_image_detail
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT (receipt_id) DO UPDATE SET
      barcode = EXCLUDED.barcode,
      ea_status = EXCLUDED.ea_status,
      ea_submission_key = EXCLUDED.ea_submission_key,
      ea_detail = EXCLUDED.ea_detail,
      off_fields_status = EXCLUDED.off_fields_status,
      off_fields_detail = EXCLUDED.off_fields_detail,
      off_image_status = EXCLUDED.off_image_status,
      off_image_detail = EXCLUDED.off_image_detail,
      updated_at = NOW()
    RETURNING receipt_id, barcode, ea_status, ea_submission_key, ea_detail,
              off_fields_status, off_fields_detail, off_image_status, off_image_detail, updated_at`,
    [
      row.receiptId,
      row.barcode,
      row.eaStatus,
      row.eaSubmissionKey,
      row.eaDetail,
      row.offFieldsStatus,
      row.offFieldsDetail,
      row.offImageStatus,
      row.offImageDetail,
    ]
  );
  return mapHandoff(rows[0]);
}

export async function getIntakeHandoff(pool: Pool, receiptId: string): Promise<IntakeHandoffRecord | null> {
  const { rows } = await pool.query(
    `SELECT receipt_id, barcode, ea_status, ea_submission_key, ea_detail,
            off_fields_status, off_fields_detail, off_image_status, off_image_detail, updated_at
     FROM rveel_product_intake_handoff WHERE receipt_id = $1`,
    [receiptId]
  );
  if (!rows[0]) return null;
  return mapHandoff(rows[0]);
}

function mapHandoff(row: any): IntakeHandoffRecord {
  return {
    receiptId: row.receipt_id,
    barcode: row.barcode,
    eaStatus: row.ea_status,
    eaSubmissionKey: row.ea_submission_key,
    eaDetail: row.ea_detail,
    offFieldsStatus: row.off_fields_status,
    offFieldsDetail: row.off_fields_detail,
    offImageStatus: row.off_image_status,
    offImageDetail: row.off_image_detail,
    updatedAt: new Date(row.updated_at),
  };
}
