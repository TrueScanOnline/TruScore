/**
 * Barcode rules for Search.
 *
 * GTIN lengths are 8, 12, 13 and 14 (GS1). The check digit uses the GS1 mod-10 rule;
 * 8-digit codes may also be UPC-E, whose check digit is computed on the expanded UPC-A.
 * The barcode the user typed is never rewritten: leading zeros stay, and lookups and
 * navigation use the exact digits (same contract as `toWorldOffLookupBarcode`).
 */

import { compactDigits, isNumericQuery } from './searchText';

export type GtinFormat = 'GTIN-8' | 'UPC-E' | 'GTIN-12' | 'GTIN-13' | 'GTIN-14';

export type BarcodeQueryState =
  | { kind: 'text' }
  /** Digits that could still become a valid GTIN while the user types. */
  | { kind: 'incomplete'; digits: string }
  | { kind: 'valid'; digits: string; format: GtinFormat }
  | { kind: 'invalid'; digits: string; reason: 'length' | 'checksum' };

/** Routes accept 8–14 digits (`app/result/[barcode].tsx`). */
export const RESULT_ROUTE_BARCODE = /^\d{8,14}$/;

export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = body.length - 1, weight = 3; i >= 0; i--, weight = weight === 3 ? 1 : 3) {
    sum += Number(body[i]) * weight;
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidGs1CheckDigit(digits: string): boolean {
  if (!/^\d{8,14}$/.test(digits)) return false;
  return gs1CheckDigit(digits.slice(0, -1)) === Number(digits[digits.length - 1]);
}

/** Expand an 8-digit UPC-E (number system 0 or 1) to its 12-digit UPC-A, or null. */
export function expandUpcE(digits: string): string | null {
  if (!/^[01]\d{7}$/.test(digits)) return null;
  const ns = digits[0];
  const m = digits.slice(1, 7);
  const check = digits[7];
  const last = m[5];
  let body: string;
  if (last === '0' || last === '1' || last === '2') {
    body = `${ns}${m[0]}${m[1]}${last}0000${m[2]}${m[3]}${m[4]}`;
  } else if (last === '3') {
    body = `${ns}${m[0]}${m[1]}${m[2]}00000${m[3]}${m[4]}`;
  } else if (last === '4') {
    body = `${ns}${m[0]}${m[1]}${m[2]}${m[3]}00000${m[4]}`;
  } else {
    body = `${ns}${m[0]}${m[1]}${m[2]}${m[3]}${m[4]}0000${last}`;
  }
  return `${body}${check}`;
}

function validFormat(digits: string): GtinFormat | null {
  switch (digits.length) {
    case 8: {
      if (hasValidGs1CheckDigit(digits)) return 'GTIN-8';
      const upcA = expandUpcE(digits);
      return upcA && hasValidGs1CheckDigit(upcA) ? 'UPC-E' : null;
    }
    case 12:
      return hasValidGs1CheckDigit(digits) ? 'GTIN-12' : null;
    case 13:
      return hasValidGs1CheckDigit(digits) ? 'GTIN-13' : null;
    case 14:
      return hasValidGs1CheckDigit(digits) ? 'GTIN-14' : null;
    default:
      return null;
  }
}

/**
 * Classify a query while typing (`submitted = false`) or on deliberate submit.
 * While typing, digit runs that could still grow into a GTIN are `incomplete`, never `invalid`.
 */
export function classifyBarcodeQuery(query: string, submitted: boolean): BarcodeQueryState {
  if (!isNumericQuery(query)) return { kind: 'text' };
  const digits = compactDigits(query);
  const format = validFormat(digits);
  if (format) return { kind: 'valid', digits, format };
  if (digits.length > 14) return { kind: 'invalid', digits, reason: 'length' };
  if (!submitted && digits.length < 14) return { kind: 'incomplete', digits };
  const reason = [8, 12, 13, 14].includes(digits.length) ? 'checksum' : 'length';
  return { kind: 'invalid', digits, reason };
}

/**
 * Identity key for de-duplication. GTIN-8/12/13/14 share the GS1 14-digit form, so
 * the same GTIN from two sources merges, while different packaging-level indicators
 * (first digit of a GTIN-14) stay distinct. Non-GTIN codes are compared verbatim.
 */
export function canonicalBarcodeKey(barcode: string): string {
  const digits = typeof barcode === 'string' ? barcode.trim() : '';
  if (/^\d+$/.test(digits) && [8, 12, 13, 14].includes(digits.length)) {
    return digits.padStart(14, '0');
  }
  return `raw:${digits}`;
}

export function barcodesShareIdentity(a: string, b: string): boolean {
  return canonicalBarcodeKey(a) === canonicalBarcodeKey(b);
}

/** A barcode the Result route will accept. */
export function isOpenableBarcode(barcode: unknown): barcode is string {
  return typeof barcode === 'string' && RESULT_ROUTE_BARCODE.test(barcode);
}
