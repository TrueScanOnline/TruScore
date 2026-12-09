/**
 * Server-side unknown-product eligibility for candidate intake.
 * Uses the approved OFF product-read host. A lookup failure is NOT treated as unknown.
 */

import { offProductApiUrl } from '../truescan-src/services/offReadTarget';

export type UnknownProductGateResult =
  | { ok: true }
  | { ok: false; reason: 'product_already_known' | 'identity_lookup_unavailable'; status: number; message: string };

/**
 * Fail closed: only status=0 (not found) allows candidate intake.
 * status=1 rejects. Network/API errors reject with 503.
 */
export async function assertUnknownProductForIntake(
  barcode: string,
  fetchImpl: typeof fetch = fetch
): Promise<UnknownProductGateResult> {
  const code = (barcode || '').trim();
  if (!/^\d{8,14}$/.test(code)) {
    return {
      ok: false,
      reason: 'identity_lookup_unavailable',
      status: 400,
      message: 'Barcode is not valid for identity lookup.',
    };
  }
  try {
    const url = `${offProductApiUrl(code, process.env.RVEEL_EVIDENCE_AUTHORITY_ENV, 'v2')}?fields=code`;
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { 'User-Agent': 'Rveel/1.0.0 (truescan@example.com)', Accept: 'application/json' },
    });
    if (!response.ok) {
      return {
        ok: false,
        reason: 'identity_lookup_unavailable',
        status: 503,
        message: 'Product identity lookup is temporarily unavailable. Try again later.',
      };
    }
    const body = (await response.json()) as { status?: number };
    if (body.status === 1) {
      return {
        ok: false,
        reason: 'product_already_known',
        status: 409,
        message: 'This barcode already has a product record. Use the normal contribution path.',
      };
    }
    if (body.status === 0) return { ok: true };
    return {
      ok: false,
      reason: 'identity_lookup_unavailable',
      status: 503,
      message: 'Product identity lookup is temporarily unavailable. Try again later.',
    };
  } catch {
    return {
      ok: false,
      reason: 'identity_lookup_unavailable',
      status: 503,
      message: 'Product identity lookup is temporarily unavailable. Try again later.',
    };
  }
}
