/**
 * NPF post-receipt handoff — ARCHITECTURALLY ISOLATED (recovery 2026-12-09).
 *
 * Founder adjudication rejected anonymous EA admission, server-minted contributor
 * bypass of MVP eligibility, and unauthorised shared OFF protocol changes.
 * This module must not mint contributor credentials, admit evidence, or write live OFF.
 *
 * Candidate receipts remain durable in rveel_product_intake_candidates only.
 * Status rows record isolation so retries cannot re-enter governed pathways.
 */

import type { Pool } from 'pg';
import {
  ensureProductIntakeHandoffSchema,
  getIntakeHandoff,
  upsertIntakeHandoff,
  type IntakeHandoffRecord,
} from './productIntakeHandoffPg';
import type { IntakeRecord } from './productIntakePg';

export const HANDOFF_ISOLATION_STATUS = 'skipped_architecture_recovery' as const;
export const HANDOFF_ISOLATION_DETAIL =
  'NPF EA/OFF handoff isolated — anonymous admission and elevated OFF paths are not authorised. Candidate remains segregated.';

/**
 * Idempotent no-op for governed handoff. Never mints credentials or admits evidence.
 */
export async function runProductIntakeHandoff(
  pool: Pool,
  record: IntakeRecord
): Promise<IntakeHandoffRecord> {
  await ensureProductIntakeHandoffSchema(pool);
  const existing = await getIntakeHandoff(pool, record.receiptId);
  console.log(
    '[product-intake-handoff-isolated]',
    JSON.stringify({
      receiptId: record.receiptId,
      barcode: record.barcode,
      priorEa: existing?.eaStatus || null,
    })
  );
  return upsertIntakeHandoff(pool, {
    receiptId: record.receiptId,
    barcode: record.barcode,
    eaStatus: HANDOFF_ISOLATION_STATUS,
    eaSubmissionKey: existing?.eaSubmissionKey || null,
    eaDetail: HANDOFF_ISOLATION_DETAIL,
    offFieldsStatus: HANDOFF_ISOLATION_STATUS,
    offFieldsDetail: HANDOFF_ISOLATION_DETAIL,
    offImageStatus: HANDOFF_ISOLATION_STATUS,
    offImageDetail: HANDOFF_ISOLATION_DETAIL,
  });
}

export function handoffPublicView(row: IntakeHandoffRecord | null) {
  if (!row) return null;
  return {
    eaStatus: row.eaStatus,
    offFieldsStatus: row.offFieldsStatus,
    offImageStatus: row.offImageStatus,
    eaDetail: row.eaDetail,
    offFieldsDetail: row.offFieldsDetail,
    offImageDetail: row.offImageDetail,
    updatedAt: row.updatedAt.toISOString(),
  };
}
