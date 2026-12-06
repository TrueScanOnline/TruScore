/**
 * SH-13 — one prepared-share object per Review step.
 * Review UI and final handoff must use the same object.
 */

import type { ShareCardLayoutVariant } from '../../components/ShareProductStoryCard';
import type { ShareableItem } from './types';

export type PreparedShareMethod = 'link' | 'image';

export interface PreparedSharePayload {
  schema_version: 'share2.prepared.v1';
  share_id: string;
  barcode: string;
  product_name: string;
  brand: string | null;
  product_image_url: string | null;
  share_context: ShareableItem;
  method: PreparedShareMethod;
  note: string | null;
  /** Outbound caption for link mode (includes note when present). */
  caption: string | null;
  https_url: string;
  layout_variant: ShareCardLayoutVariant | null;
  /** Captured PNG URI for image mode. Null until capture succeeds. */
  image_uri: string | null;
  /** Public-safe OG preview URL (no scores). */
  og_preview_url: string;
  /** Fingerprint of publication state at prepare time. */
  publication_fingerprint: string;
  prepared_at_ms: number;
}

export function firstBrandLabel(brands: string | null | undefined): string | null {
  const raw = String(brands || '').trim();
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim();
  return first || null;
}

export function resolveShareProductImageUrl(product: {
  image_url?: string | null;
  image_front_url?: string | null;
  image_front_small_url?: string | null;
}): string | null {
  const candidates = [product.image_url, product.image_front_url, product.image_front_small_url];
  for (const c of candidates) {
    const u = String(c || '').trim();
    if (u.startsWith('https://') || u.startsWith('http://')) return u;
  }
  return null;
}

export function buildPublicationFingerprint(args: {
  publicationSettled?: boolean;
  scoreCaption: string;
  scoreValueText: string | null;
}): string {
  const settled = args.publicationSettled === false ? 'checking' : 'settled';
  return `${settled}|${args.scoreCaption}|${args.scoreValueText ?? 'null'}`;
}

/** Keep in sync with backend/vercel/lib/shareOgRaster.ts SHARE_OG_ASSET_VERSION. */
export const SHARE_OG_ASSET_VERSION = 'sh14a';

export function buildPublicOgPreviewUrl(args: {
  origin: string;
  barcode: string;
  shareContext: string;
}): string {
  const origin = args.origin.replace(/\/+$/, '');
  const ctx = encodeURIComponent(args.shareContext || 'truScore');
  const barcode = encodeURIComponent(args.barcode);
  return `${origin}/api/share-og-image?barcode=${barcode}&ctx=${ctx}&v=${SHARE_OG_ASSET_VERSION}`;
}

export function buildPreparedSharePayload(args: {
  share_id: string;
  barcode: string;
  product_name: string;
  brand: string | null;
  product_image_url: string | null;
  share_context: ShareableItem;
  method: PreparedShareMethod;
  note: string | null;
  caption: string | null;
  https_url: string;
  layout_variant: ShareCardLayoutVariant | null;
  image_uri: string | null;
  og_preview_url: string;
  publication_fingerprint: string;
  prepared_at_ms?: number;
}): PreparedSharePayload {
  if (args.method === 'link') {
    if (!args.caption || !args.https_url) {
      throw new Error('Prepared link share requires caption and https_url');
    }
  }
  if (args.method === 'image' && !args.layout_variant) {
    throw new Error('Prepared image share requires layout_variant');
  }
  return {
    schema_version: 'share2.prepared.v1',
    share_id: args.share_id,
    barcode: args.barcode,
    product_name: args.product_name,
    brand: args.brand,
    product_image_url: args.product_image_url,
    share_context: args.share_context,
    method: args.method,
    note: args.note,
    caption: args.method === 'link' ? args.caption : null,
    https_url: args.https_url,
    layout_variant: args.method === 'image' ? args.layout_variant : null,
    image_uri: args.method === 'image' ? args.image_uri : null,
    og_preview_url: args.og_preview_url,
    publication_fingerprint: args.publication_fingerprint,
    prepared_at_ms: args.prepared_at_ms ?? Date.now(),
  };
}

/** True when Review may hand off this prepared object. */
export function preparedPayloadIsReady(p: PreparedSharePayload | null | undefined): boolean {
  if (!p) return false;
  if (p.method === 'link') return Boolean(p.caption && p.https_url);
  return Boolean(p.image_uri && p.layout_variant);
}

export function publicationFingerprintMatches(
  prepared: PreparedSharePayload,
  currentFingerprint: string
): boolean {
  return prepared.publication_fingerprint === currentFingerprint;
}
