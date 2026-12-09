/**
 * Server-side unknown-product eligibility for candidate intake.
 *
 * Reuses the approved World OFF product-resolution contract via fetchProductFromOFF
 * (barcode variants, product-payload hit, HTTP 404 → not_found, transient fail-closed).
 * Does not invent a competing unknown-product definition.
 * Confined to NPF eligibility — does not alter the shared resolution pipeline.
 */

import { toWorldOffLookupBarcode } from '../truescan-src/utils/barcodeNormalization';
import { fetchProductFromOFF } from '../truescan-src/services/openFoodFacts';
import type { OffFetchResult } from '../truescan-src/services/offRetrievalOutcome';

export type UnknownProductGateResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'product_already_known' | 'identity_lookup_unavailable';
      status: number;
      message: string;
    };

export type ProductResolutionFn = (barcode: string) => Promise<OffFetchResult>;

/**
 * Permit candidate intake only when approved resolution returns authoritative not_found.
 * hit → reject (use normal Product Page / contribution).
 * retrieval_error / invalid → fail closed (retry / error), never treat as unknown.
 */
export async function assertUnknownProductForIntake(
  barcode: string,
  resolveProduct: ProductResolutionFn = fetchProductFromOFF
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
    // Same lookup barcode contract as Result / productServiceOptimized (no double-normalisation).
    const lookupBarcode = toWorldOffLookupBarcode(code);
    const result = await resolveProduct(lookupBarcode);

    if (result.kind === 'not_found') {
      return { ok: true };
    }
    if (result.kind === 'hit') {
      return {
        ok: false,
        reason: 'product_already_known',
        status: 409,
        message:
          'This barcode already has a product record. Open the normal Product Page and use existing contribution.',
      };
    }
    // retrieval_error — network/service/ambiguous. Not unknown.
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
