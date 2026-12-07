/**
 * Deterministic Search ranking. Order depends only on the query and candidate
 * content, never on provider or network response order.
 *
 * Tiers (lower ranks first):
 *   1 exact barcode, 2 exact name, 3 strong name/brand, 4 prefix/phrase,
 *   5 partial/token, 6 weaker (returned by a provider without a visible match).
 * Ties: favourite, then recently viewed (newest first), then earlier match
 * position, shorter name, name, and finally the canonical barcode key.
 */

import { canonicalBarcodeKey } from './searchBarcode';
import { compactDigits, isNumericQuery, normalizeSearchText, searchTokens } from './searchText';
import type { SearchCandidate } from './searchTypes';

export type MatchTier = 1 | 2 | 3 | 4 | 5 | 6;
export const NO_VISIBLE_MATCH: MatchTier = 6;

function hasPhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  return ` ${haystack} `.includes(` ${phrase} `);
}

export function matchTier(query: string, candidate: Pick<SearchCandidate, 'barcode' | 'name' | 'brand'>): MatchTier {
  if (isNumericQuery(query)) {
    const digits = compactDigits(query);
    if (canonicalBarcodeKey(digits) === canonicalBarcodeKey(candidate.barcode) && digits.length >= 8) return 1;
    if (candidate.barcode.startsWith(digits)) return 4;
    if (candidate.barcode.includes(digits)) return 5;
    return NO_VISIBLE_MATCH;
  }

  const q = normalizeSearchText(query);
  if (!q) return NO_VISIBLE_MATCH;
  const qTokens = q.split(' ');
  const name = normalizeSearchText(candidate.name);
  const brand = normalizeSearchText(candidate.brand);
  const nameTokens = name ? name.split(' ') : [];
  const brandTokens = brand ? brand.split(' ') : [];
  const allTokens = [...nameTokens, ...brandTokens];

  if (name && (name === q || `${brand} ${name}`.trim() === q || `${name} ${brand}`.trim() === q)) return 2;

  const wholeInName = qTokens.filter((t) => nameTokens.includes(t)).length;
  const wholeInBrand = qTokens.filter((t) => brandTokens.includes(t)).length;
  const everyWhole = qTokens.every((t) => nameTokens.includes(t) || brandTokens.includes(t));
  if (brand && brand === q) return 3;
  if (qTokens.length >= 2 && everyWhole && wholeInName > 0 && wholeInBrand > 0) return 3;

  if (name.startsWith(q) || hasPhrase(name, q)) return 4;
  if (qTokens.length === 1 && nameTokens.some((t) => t.startsWith(q))) return 4;

  const everyPrefix = qTokens.every((t) => allTokens.some((w) => w.startsWith(t)));
  if (everyPrefix || (everyWhole && qTokens.length > 0)) return 5;
  if (qTokens.length > 1 && (wholeInName + wholeInBrand) * 2 >= qTokens.length) return 5;

  return NO_VISIBLE_MATCH;
}

function matchPosition(query: string, name: string | null): number {
  const n = normalizeSearchText(name);
  const q = normalizeSearchText(query);
  if (!n || !q) return Number.MAX_SAFE_INTEGER;
  const exact = n.indexOf(q);
  if (exact >= 0) return exact;
  const first = searchTokens(query).map((t) => n.indexOf(t)).filter((i) => i >= 0);
  return first.length ? Math.min(...first) : Number.MAX_SAFE_INTEGER;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export interface RankedCandidate {
  candidate: SearchCandidate;
  tier: MatchTier;
}

export function rankCandidates(query: string, candidates: SearchCandidate[]): RankedCandidate[] {
  const keyed = candidates.map((candidate) => ({
    candidate,
    tier: matchTier(query, candidate),
    context: candidate.isFavourite ? 0 : candidate.inHistory ? 1 : 2,
    recency: candidate.historyTimestamp ?? 0,
    position: matchPosition(query, candidate.name),
    nameLength: normalizeSearchText(candidate.name).length || Number.MAX_SAFE_INTEGER,
    name: normalizeSearchText(candidate.name),
  }));
  keyed.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.context - b.context ||
      b.recency - a.recency ||
      a.position - b.position ||
      a.nameLength - b.nameLength ||
      compareText(a.name, b.name) ||
      compareText(a.candidate.key, b.candidate.key)
  );
  return keyed.map(({ candidate, tier }) => ({ candidate, tier }));
}

export function rankedCandidates(query: string, candidates: SearchCandidate[]): SearchCandidate[] {
  return rankCandidates(query, candidates).map((r) => r.candidate);
}
