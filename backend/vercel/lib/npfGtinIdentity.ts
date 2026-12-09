/**
 * NPF GTIN reservation identity.
 *
 * The primary reservation key is the cleaned exact lookup digits from
 * toWorldOffLookupBarcode. Every variant returned by the existing
 * normalizeBarcode function is also indexed; this module does not change those
 * shared normalization rules.
 */

import {
  normalizeBarcode,
  toWorldOffLookupBarcode,
} from '../truescan-src/utils/barcodeNormalization';

export type NpfGtinIdentity = {
  primaryReservationKey: string;
  variants: string[];
};

export type ExistingVariantReservation = {
  variant: string;
  canonicalGtin: string;
};

export function chooseNpfGtinIdentity(barcode: string): NpfGtinIdentity {
  const primaryReservationKey = toWorldOffLookupBarcode(barcode);
  if (!/^\d{8,14}$/.test(primaryReservationKey)) throw new Error('npf_gtin_invalid');
  const variants = Array.from(
    new Set([primaryReservationKey, ...normalizeBarcode(primaryReservationKey)])
  ).filter(variant => /^\d{8,14}$/.test(variant));
  return { primaryReservationKey, variants };
}

export function findAmbiguousVariantReservations(
  identity: NpfGtinIdentity,
  reservations: ExistingVariantReservation[]
): ExistingVariantReservation[] {
  const allowedVariants = new Set(identity.variants);
  return reservations.filter(
    row => allowedVariants.has(row.variant) && row.canonicalGtin !== identity.primaryReservationKey
  );
}
