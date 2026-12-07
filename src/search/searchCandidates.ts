/**
 * Building, matching and merging Search candidates.
 *
 * Identity (name, brand, image) always comes from a single source. When the same
 * GTIN is found on the device and in a catalogue, the catalogue row keeps its own
 * identity and only gains device context (recently viewed, favourite, published score).
 */

import type { ProductWithTrustScore } from '../types/product';
import { listPublishedOverallScore } from '../utils/listPublishedScore';
import { canonicalBarcodeKey, isOpenableBarcode } from './searchBarcode';
import { NO_VISIBLE_MATCH, rankCandidates } from './searchRanking';
import type { SearchCandidate } from './searchTypes';

export interface LocalHistoryItem {
  barcode: string;
  timestamp: number;
  productName: string | null;
}

export interface LocalFavouriteItem {
  barcode: string;
  product: ProductWithTrustScore | null | undefined;
  addedAt: number;
}

export function cleanText(value: unknown, maxLength = 200): string | null {
  if (Array.isArray(value)) {
    const parts = value.map((v) => cleanText(v, maxLength)).filter((v): v is string => !!v);
    return parts.length ? parts.join(', ').slice(0, maxLength) : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, maxLength) : null;
}

/** Only absolute https image URLs are shown; anything else falls back to the placeholder. */
export function safeImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  return /^https:\/\/[^\s]+$/i.test(url) ? url : null;
}

export function buildLocalCandidates(history: LocalHistoryItem[], favourites: LocalFavouriteItem[]): SearchCandidate[] {
  const byKey = new Map<string, SearchCandidate>();

  for (const fav of favourites) {
    if (!isOpenableBarcode(fav.barcode)) continue;
    const key = canonicalBarcodeKey(fav.barcode);
    if (byKey.has(key)) continue;
    const product = fav.product ?? null;
    byKey.set(key, {
      key,
      barcode: fav.barcode,
      name: cleanText(product?.product_name),
      brand: cleanText(product?.brands),
      imageUrl: safeImageUrl(product?.image_front_small_url) ?? safeImageUrl(product?.image_url),
      source: 'favourites',
      inHistory: false,
      historyTimestamp: null,
      isFavourite: true,
      catalogue: null,
      publishedScore: listPublishedOverallScore(product),
    });
  }

  for (const scan of history) {
    if (!isOpenableBarcode(scan.barcode)) continue;
    const key = canonicalBarcodeKey(scan.barcode);
    const existing = byKey.get(key);
    if (existing) {
      if (existing.historyTimestamp === null || scan.timestamp > existing.historyTimestamp) {
        byKey.set(key, { ...existing, inHistory: true, historyTimestamp: scan.timestamp });
      }
      continue;
    }
    byKey.set(key, {
      key,
      barcode: scan.barcode,
      name: cleanText(scan.productName),
      brand: null,
      imageUrl: null,
      source: 'history',
      inHistory: true,
      historyTimestamp: scan.timestamp,
      isFavourite: false,
      catalogue: null,
      publishedScore: null,
    });
  }

  return Array.from(byKey.values());
}

/** Device matches for the typed text, best first. Weak matches are not suggested. */
export function matchLocalCandidates(query: string, locals: SearchCandidate[], limit = 8): SearchCandidate[] {
  if (!query.trim()) return [];
  return rankCandidates(query, locals)
    .filter((r) => r.tier < NO_VISIBLE_MATCH)
    .slice(0, limit)
    .map((r) => r.candidate);
}

/** Keep the first occurrence of each GTIN, preferring a row that has a name. */
export function dedupeCandidates(candidates: SearchCandidate[]): SearchCandidate[] {
  const byKey = new Map<string, SearchCandidate>();
  for (const c of candidates) {
    const existing = byKey.get(c.key);
    if (!existing || (!existing.name && c.name)) byKey.set(c.key, c);
  }
  return Array.from(byKey.values());
}

/**
 * Attach device context to catalogue rows and add device matches the catalogue did not return.
 * A catalogue row with no name falls back to the device identity as a whole.
 */
export function mergeWithLocal(remote: SearchCandidate[], localMatches: SearchCandidate[], allLocals: SearchCandidate[]): SearchCandidate[] {
  const localByKey = new Map(allLocals.map((c) => [c.key, c]));
  const merged = dedupeCandidates(remote).map((r) => {
    const local = localByKey.get(r.key);
    if (!local) return r;
    const context = {
      inHistory: local.inHistory,
      historyTimestamp: local.historyTimestamp,
      isFavourite: local.isFavourite,
      publishedScore: local.publishedScore,
    };
    if (!r.name && local.name) {
      return { ...local, ...context, catalogue: r.catalogue };
    }
    return { ...r, ...context };
  });
  const seen = new Set(merged.map((c) => c.key));
  for (const local of localMatches) {
    if (!seen.has(local.key)) {
      merged.push(local);
      seen.add(local.key);
    }
  }
  return merged;
}

/**
 * Re-read favourite, history and published-score context from the device as it is now,
 * so rows stay accurate after the user favourites or clears history. Order is unchanged.
 */
export function refreshLocalContext(results: SearchCandidate[], allLocals: SearchCandidate[]): SearchCandidate[] {
  const localByKey = new Map(allLocals.map((c) => [c.key, c]));
  return results.map((r) => {
    const local = localByKey.get(r.key);
    const next = {
      inHistory: local?.inHistory ?? false,
      historyTimestamp: local?.historyTimestamp ?? null,
      isFavourite: local?.isFavourite ?? false,
      publishedScore: local?.publishedScore ?? null,
    };
    if (
      next.inHistory === r.inHistory &&
      next.historyTimestamp === r.historyTimestamp &&
      next.isFavourite === r.isFavourite &&
      next.publishedScore === r.publishedScore
    ) {
      return r;
    }
    return { ...r, ...next };
  });
}
