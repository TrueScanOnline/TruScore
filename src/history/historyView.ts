/**
 * History presentation rules.
 *
 * History is the device's list of recently viewed products (`useScanStore`): one row per
 * barcode, newest first, at most 100. A row holds only barcode, time and recorded name.
 * It has no publication snapshot, so nothing here reads or shows a score.
 */

import { cleanText, safeImageUrl } from '../search/searchCandidates';
import { isOpenableBarcode } from '../search/searchBarcode';
import { normalizeSearchText, sanitizeSearchQuery } from '../search/searchText';

export type HistorySort = 'recent' | 'name';
export type HistoryFilter = 'all' | 'favourites';
export type HistoryDateGroup = 'today' | 'yesterday' | 'thisWeek' | 'older' | 'undated';

export const HISTORY_GROUP_ORDER: HistoryDateGroup[] = ['today', 'yesterday', 'thisWeek', 'older', 'undated'];

/** A stored row exactly as read from the device. Older builds may have written other shapes. */
export interface StoredHistoryRow {
  barcode?: unknown;
  timestamp?: unknown;
  productName?: unknown;
}

/** A favourite as held by `useFavoritesStore`; only its barcode and photo URLs are read. */
export interface HistoryFavouriteSource {
  barcode: string;
  product?: { image_front_small_url?: unknown; image_url?: unknown } | null;
}

export interface HistoryEntry {
  key: string;
  /** The stored row object, used to remove exactly this row. */
  row: StoredHistoryRow;
  /** The exact stored barcode when the Result route accepts it, otherwise null. */
  openBarcode: string | null;
  /** Barcode text for display; empty when nothing usable was stored. */
  barcodeText: string;
  name: string | null;
  /** Stored time when it is a real, non-future moment; otherwise null. */
  viewedAt: number | null;
  isFavourite: boolean;
  imageUrl: string | null;
  /** Position in the stored list (0 = most recently recorded). */
  storedIndex: number;
}

export interface HistorySection {
  group: HistoryDateGroup | 'all';
  data: HistoryEntry[];
}

const DAY_MS = 86_400_000;

export function startOfLocalDay(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole local calendar days from `earlier` to `later` (DST-safe). */
function calendarDaysBetween(earlier: number, later: number): number {
  return Math.round((startOfLocalDay(later) - startOfLocalDay(earlier)) / DAY_MS);
}

/**
 * A stored time is shown only when it is a finite positive number that is not later than
 * the end of today on this device. The stored value itself is never changed.
 */
export function usableViewedAt(timestamp: unknown, now: number): number | null {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) return null;
  const tomorrow = new Date(startOfLocalDay(now));
  tomorrow.setDate(tomorrow.getDate() + 1);
  return timestamp < tomorrow.getTime() ? timestamp : null;
}

/** Local-calendar group. Weeks start on Monday. */
export function historyDateGroup(viewedAt: number | null, now: number): HistoryDateGroup {
  if (viewedAt === null) return 'undated';
  const days = calendarDaysBetween(viewedAt, now);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  const today = new Date(startOfLocalDay(now));
  const daysSinceMonday = (today.getDay() + 6) % 7;
  if (days <= daysSinceMonday) return 'thisWeek';
  return 'older';
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatClockTime(time: number): string {
  const d = new Date(time);
  const hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`;
}

export function formatCalendarDate(time: number, now: number): string {
  const d = new Date(time);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`;
}

export interface ViewedLabelWords {
  today: string;
  yesterday: string;
  unavailable: string;
}

/**
 * Row date text. Under a date heading, Today and Yesterday rows show only the time;
 * without headings (name order) the day is always included.
 */
export function formatViewedLabel(
  viewedAt: number | null,
  now: number,
  words: ViewedLabelWords,
  underDateHeading: boolean
): string {
  if (viewedAt === null) return words.unavailable;
  const group = historyDateGroup(viewedAt, now);
  const time = formatClockTime(viewedAt);
  switch (group) {
    case 'today':
      return underDateHeading ? time : `${words.today}, ${time}`;
    case 'yesterday':
      return underDateHeading ? time : `${words.yesterday}, ${time}`;
    case 'thisWeek':
      return `${WEEKDAYS[new Date(viewedAt).getDay()]}, ${time}`;
    default:
      return formatCalendarDate(viewedAt, now);
  }
}

function displayBarcode(value: unknown): string {
  if (typeof value === 'string') return cleanText(value, 40) ?? '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/**
 * One entry per stored row, in stored order. Rows are never dropped here: a row whose
 * barcode the Result route cannot accept is kept with `openBarcode = null`.
 */
export function buildHistoryEntries(
  rows: readonly StoredHistoryRow[],
  favourites: readonly HistoryFavouriteSource[],
  now: number
): HistoryEntry[] {
  const favouriteImage = new Map<string, string | null>();
  for (const fav of favourites) {
    if (typeof fav.barcode !== 'string' || favouriteImage.has(fav.barcode)) continue;
    favouriteImage.set(
      fav.barcode,
      safeImageUrl(fav.product?.image_front_small_url) ?? safeImageUrl(fav.product?.image_url)
    );
  }

  const seen = new Map<string, number>();
  return rows.map((row, storedIndex) => {
    const openBarcode = isOpenableBarcode(row.barcode) ? row.barcode : null;
    const barcodeText = displayBarcode(row.barcode);
    const baseKey = `${barcodeText || 'none'}|${typeof row.timestamp === 'number' ? row.timestamp : 'none'}`;
    const occurrence = seen.get(baseKey) ?? 0;
    seen.set(baseKey, occurrence + 1);
    const isFavourite = openBarcode !== null && favouriteImage.has(openBarcode);
    return {
      key: occurrence === 0 ? baseKey : `${baseKey}#${occurrence}`,
      row,
      openBarcode,
      barcodeText,
      name: cleanText(row.productName),
      viewedAt: usableViewedAt(row.timestamp, now),
      isFavourite,
      imageUrl: isFavourite ? favouriteImage.get(openBarcode!) ?? null : null,
      storedIndex,
    };
  });
}

/** Case-, accent- and spacing-insensitive match on recorded name or barcode digits. */
export function matchesHistoryQuery(entry: HistoryEntry, rawQuery: string): boolean {
  const query = sanitizeSearchQuery(rawQuery);
  if (!query) return true;
  const digits = query.replace(/[\s-]/g, '');
  if (/^\d+$/.test(digits) && entry.barcodeText.includes(digits)) return true;
  const needle = normalizeSearchText(query);
  if (!needle) return entry.barcodeText.toLowerCase().includes(query.toLowerCase());
  return normalizeSearchText(entry.name).includes(needle) || entry.barcodeText.toLowerCase().includes(query.toLowerCase());
}

export function filterHistoryEntries(entries: readonly HistoryEntry[], query: string, filter: HistoryFilter): HistoryEntry[] {
  return entries.filter((e) => (filter === 'all' || e.isFavourite) && matchesHistoryQuery(e, query));
}

function compareRecent(a: HistoryEntry, b: HistoryEntry): number {
  if (a.viewedAt !== null && b.viewedAt !== null && a.viewedAt !== b.viewedAt) return b.viewedAt - a.viewedAt;
  if ((a.viewedAt === null) !== (b.viewedAt === null)) return a.viewedAt === null ? 1 : -1;
  return a.storedIndex - b.storedIndex;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareName(a: HistoryEntry, b: HistoryEntry): number {
  const an = normalizeSearchText(a.name);
  const bn = normalizeSearchText(b.name);
  if (!an !== !bn) return an ? -1 : 1;
  return compareText(an, bn) || compareText(a.barcodeText, b.barcodeText) || a.storedIndex - b.storedIndex;
}

/** Recent order is grouped by local calendar day; name order has no date headings. */
export function arrangeHistory(entries: readonly HistoryEntry[], sort: HistorySort, now: number): HistorySection[] {
  if (sort === 'name') {
    const data = [...entries].sort(compareName);
    return data.length ? [{ group: 'all', data }] : [];
  }
  const sorted = [...entries].sort(compareRecent);
  const byGroup = new Map<HistoryDateGroup, HistoryEntry[]>();
  for (const entry of sorted) {
    const group = historyDateGroup(entry.viewedAt, now);
    const list = byGroup.get(group) ?? [];
    list.push(entry);
    byGroup.set(group, list);
  }
  return HISTORY_GROUP_ORDER.filter((g) => byGroup.has(g)).map((group) => ({ group, data: byGroup.get(group)! }));
}
