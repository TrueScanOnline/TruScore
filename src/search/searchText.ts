/**
 * Search query text helpers: sanitising user input and normalising product text
 * so matching is deterministic across sources, case, accents and apostrophes.
 */

/** Longest query sent to a provider. Longer input is truncated, not rejected. */
export const MAX_SEARCH_QUERY_LENGTH = 100;

/** Trim, drop control characters and collapse whitespace. Keeps the user's characters otherwise. */
export function sanitizeSearchQuery(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SEARCH_QUERY_LENGTH)
    .trim();
}

/** Lowercase, strip accents and apostrophes, and reduce punctuation to single spaces. */
export function normalizeSearchText(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function searchTokens(raw: string | null | undefined): string[] {
  const normalized = normalizeSearchText(raw);
  return normalized ? normalized.split(' ') : [];
}

/** True when the sanitised query is made only of digits (spaces and hyphens ignored). */
export function isNumericQuery(query: string): boolean {
  const compact = query.replace(/[\s-]/g, '');
  return compact.length > 0 && /^\d+$/.test(compact);
}

/** Digits of a numeric query with spaces and hyphens removed. Leading zeros are kept. */
export function compactDigits(query: string): string {
  return query.replace(/[\s-]/g, '');
}
