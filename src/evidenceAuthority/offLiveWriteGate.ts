/**
 * Fail-closed gate for every outbound live Open Food Facts write.
 * Unrestricted OFF execution is not authorised — only explicit barcode allowlist.
 */

import { isSyntheticIntakeBarcode } from '../productIntake/handoffParse';

export type OffLiveWriteGateResult =
  | { allowed: true }
  | { allowed: false; reason: 'production' | 'synthetic' | 'not_allowlisted' | 'execute_unset' | 'invalid_barcode' };

export function parseOffLiveBarcodeAllowlist(raw?: string | null): string[] {
  return (raw || '')
    .split(',')
    .map((row) => row.trim())
    .filter((row) => /^\d{8,14}$/.test(row));
}

/**
 * Central safeguard for product_jqm2.pl and product_image_upload.pl network writes.
 * Requires:
 * - non-production authority env
 * - OFF_LIVE_WRITE_EXECUTE=1 (credentials path armed)
 * - barcode on RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES
 * - non-synthetic barcode
 */
export function offLiveWriteAllowedForBarcode(input: {
  barcode: string;
  authorityEnv?: string | null;
  executeFlag?: string | null;
  allowlistRaw?: string | null;
}): OffLiveWriteGateResult {
  const barcode = (input.barcode || '').trim();
  if (!/^\d{8,14}$/.test(barcode)) return { allowed: false, reason: 'invalid_barcode' };
  if ((input.authorityEnv || '').trim() === 'production') return { allowed: false, reason: 'production' };
  if (isSyntheticIntakeBarcode(barcode)) return { allowed: false, reason: 'synthetic' };
  if ((input.executeFlag || '').trim() !== '1') return { allowed: false, reason: 'execute_unset' };
  const allowlist = parseOffLiveBarcodeAllowlist(input.allowlistRaw);
  if (!allowlist.includes(barcode)) return { allowed: false, reason: 'not_allowlisted' };
  return { allowed: true };
}

export function offLiveWriteGateFromEnv(
  barcode: string,
  env: NodeJS.ProcessEnv = process.env
): OffLiveWriteGateResult {
  return offLiveWriteAllowedForBarcode({
    barcode,
    authorityEnv: env.RVEEL_EVIDENCE_AUTHORITY_ENV,
    executeFlag: env.OFF_LIVE_WRITE_EXECUTE,
    allowlistRaw: env.RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES,
  });
}
