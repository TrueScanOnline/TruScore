/**
 * Pure Favourites 2.0 model: storage shape, migration, lists, search and sort.
 * No I/O. The store persists the legacy `@truescan_favorites` array and a separate lists key.
 */

import type { ProductWithTrustScore } from '../types/product';

export const FAVOURITES_STORAGE_KEY = '@truescan_favorites';
export const FAVOURITE_LISTS_STORAGE_KEY = '@rveel_favourite_lists_v1';
export const SHOPPING_LIST_ID = 'shopping';
export const SHOPPING_LIST_NAME = 'Shopping';
export const MAX_LIST_NAME_LENGTH = 40;
export const MAX_NOTE_LENGTH = 280;
export const MAX_CUSTOM_LISTS = 40;

export type FavouritesOpResult =
  | { ok: true }
  | { ok: false; reason: 'storage_failed' | 'invalid' | 'not_found' | 'duplicate' | 'limit' };

/** On-disk row. New fields are optional so older builds can still read the array. */
export type StoredFavouriteRecord = {
  barcode: string;
  productName: string;
  /** Legacy only. May be present on old rows; never shown as an authoritative score. */
  trustScore?: number;
  addedAt: number;
  brand?: string;
  imageUrl?: string;
  note?: string;
  listIds?: string[];
  shoppingChecked?: boolean;
};

export type FavouriteListKind = 'shopping' | 'custom';

export type FavouriteListRecord = {
  id: string;
  name: string;
  kind: FavouriteListKind;
  createdAt: number;
  updatedAt: number;
};

export type FavouriteListsDocument = {
  version: 1;
  lists: FavouriteListRecord[];
};

/** In-memory favourite. `product` stays for Result/Search/History consumers. */
export type FavoriteItem = {
  barcode: string;
  product: ProductWithTrustScore;
  addedAt: number;
  brand: string;
  imageUrl: string | null;
  note: string;
  listIds: string[];
  shoppingChecked: boolean;
};

/** @deprecated Prefer FavouritesSortConfig from favouritesSort.ts */
export type FavouritesSort = 'recent' | 'name' | 'brand';

export function isRemoteImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function pickFavouriteImageUrl(product: ProductWithTrustScore | null | undefined): string | null {
  if (!product) return null;
  const candidates = [product.image_front_small_url, product.image_front_url, product.image_url];
  for (const candidate of candidates) {
    if (isRemoteImageUrl(candidate)) return candidate.trim();
  }
  return null;
}

export function normalizeBarcode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Exact routing identity: keep leading zeros; reject empty/whitespace-only.
  if (!value || value.trim() === '' || value !== value.trim()) return null;
  return value;
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asOptionalString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function normalizeStoredFavourite(
  row: unknown,
  now = Date.now()
): StoredFavouriteRecord | null {
  if (!row || typeof row !== 'object') return null;
  const raw = row as Record<string, unknown>;
  const barcode = normalizeBarcode(raw.barcode);
  if (!barcode) return null;

  const listIds = Array.isArray(raw.listIds)
    ? Array.from(
        new Set(
          raw.listIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )
    : [];

  const record: StoredFavouriteRecord = {
    barcode,
    productName: asOptionalString(raw.productName),
    addedAt: asFiniteNumber(raw.addedAt, now),
  };

  if (typeof raw.trustScore === 'number' && Number.isFinite(raw.trustScore)) {
    record.trustScore = raw.trustScore;
  }
  const brand = asOptionalString(raw.brand).trim();
  if (brand) record.brand = brand;
  if (isRemoteImageUrl(raw.imageUrl)) record.imageUrl = raw.imageUrl.trim();
  const note = asOptionalString(raw.note).trim().slice(0, MAX_NOTE_LENGTH);
  if (note) record.note = note;
  if (listIds.length > 0) record.listIds = listIds;
  if (raw.shoppingChecked === true) record.shoppingChecked = true;

  return record;
}

/** Keep every valid row; drop only malformed entries. Prefer the first occurrence of a barcode. */
export function migrateStoredFavourites(raw: unknown, now = Date.now()): StoredFavouriteRecord[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: StoredFavouriteRecord[] = [];
  for (const row of raw) {
    const normalized = normalizeStoredFavourite(row, now);
    if (!normalized || seen.has(normalized.barcode)) continue;
    seen.add(normalized.barcode);
    out.push(normalized);
  }
  return out;
}

export function storedToFavoriteItem(record: StoredFavouriteRecord): FavoriteItem {
  const brand = record.brand ?? '';
  const imageUrl = record.imageUrl && isRemoteImageUrl(record.imageUrl) ? record.imageUrl : null;
  const product = {
    barcode: record.barcode,
    product_name: record.productName || undefined,
    brands: brand || undefined,
    image_url: imageUrl || undefined,
    image_front_url: imageUrl || undefined,
    image_front_small_url: imageUrl || undefined,
    // Legacy compatibility only — never published as a consumer score from this field.
    trust_score: typeof record.trustScore === 'number' ? record.trustScore : undefined,
  } as ProductWithTrustScore;

  return {
    barcode: record.barcode,
    product,
    addedAt: record.addedAt,
    brand,
    imageUrl,
    note: record.note ?? '',
    listIds: record.listIds ? [...record.listIds] : [],
    shoppingChecked: record.shoppingChecked === true,
  };
}

export function favoriteItemToStored(item: FavoriteItem): StoredFavouriteRecord {
  const record: StoredFavouriteRecord = {
    barcode: item.barcode,
    productName: item.product?.product_name || '',
    addedAt: item.addedAt,
  };
  // Do not write trustScore on new saves (no raw/unpublished score persistence).
  if (item.brand.trim()) record.brand = item.brand.trim();
  if (item.imageUrl && isRemoteImageUrl(item.imageUrl)) record.imageUrl = item.imageUrl;
  if (item.note.trim()) record.note = item.note.trim().slice(0, MAX_NOTE_LENGTH);
  if (item.listIds.length > 0) record.listIds = [...item.listIds];
  if (item.shoppingChecked) record.shoppingChecked = true;
  return record;
}

export function buildFavoriteFromProduct(
  barcode: string,
  product: ProductWithTrustScore,
  now = Date.now(),
  previous?: FavoriteItem | null
): FavoriteItem {
  const name = (product.product_name || previous?.product?.product_name || '').trim();
  const brand = (product.brands || previous?.brand || '').trim();
  const imageUrl = pickFavouriteImageUrl(product) ?? previous?.imageUrl ?? null;
  return {
    barcode,
    product: {
      ...product,
      barcode,
      product_name: name || product.product_name,
      brands: brand || product.brands,
      image_url: imageUrl || product.image_url,
      image_front_url: imageUrl || product.image_front_url,
      image_front_small_url: imageUrl || product.image_front_small_url,
    },
    addedAt: previous?.addedAt ?? now,
    brand,
    imageUrl,
    note: previous?.note ?? '',
    listIds: previous?.listIds ? [...previous.listIds] : [],
    shoppingChecked: previous?.shoppingChecked === true,
  };
}

export function ensureBuiltInLists(lists: FavouriteListRecord[], now = Date.now()): FavouriteListRecord[] {
  const shopping = lists.find((list) => list.id === SHOPPING_LIST_ID || list.kind === 'shopping');
  const customs = lists.filter((list) => list.id !== SHOPPING_LIST_ID && list.kind !== 'shopping');
  const shoppingRecord: FavouriteListRecord = shopping
    ? { ...shopping, id: SHOPPING_LIST_ID, kind: 'shopping', name: SHOPPING_LIST_NAME }
    : {
        id: SHOPPING_LIST_ID,
        name: SHOPPING_LIST_NAME,
        kind: 'shopping',
        createdAt: now,
        updatedAt: now,
      };
  return [shoppingRecord, ...customs];
}

export function parseListsDocument(raw: unknown, now = Date.now()): FavouriteListRecord[] {
  if (!raw || typeof raw !== 'object') return ensureBuiltInLists([], now);
  const doc = raw as Partial<FavouriteListsDocument>;
  const lists = Array.isArray(doc.lists) ? doc.lists : [];
  const normalized: FavouriteListRecord[] = [];
  const seen = new Set<string>();
  for (const row of lists) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    normalized.push({
      id,
      name: id === SHOPPING_LIST_ID ? SHOPPING_LIST_NAME : name.slice(0, MAX_LIST_NAME_LENGTH),
      kind: id === SHOPPING_LIST_ID || row.kind === 'shopping' ? 'shopping' : 'custom',
      createdAt: asFiniteNumber(row.createdAt, now),
      updatedAt: asFiniteNumber(row.updatedAt, now),
    });
  }
  return ensureBuiltInLists(normalized, now);
}

export function listsDocument(lists: FavouriteListRecord[]): FavouriteListsDocument {
  return { version: 1, lists: ensureBuiltInLists(lists) };
}

/** Drop membership ids that no longer exist; keep Shopping membership via listIds or shoppingChecked. */
export function reconcileMemberships(
  items: FavoriteItem[],
  lists: FavouriteListRecord[]
): FavoriteItem[] {
  const valid = new Set(lists.map((list) => list.id));
  return items.map((item) => {
    const listIds = item.listIds.filter((id) => valid.has(id));
    const inShopping = listIds.includes(SHOPPING_LIST_ID) || item.shoppingChecked;
    const nextIds = inShopping
      ? Array.from(new Set([...listIds.filter((id) => id !== SHOPPING_LIST_ID), SHOPPING_LIST_ID]))
      : listIds.filter((id) => id !== SHOPPING_LIST_ID);
    return {
      ...item,
      listIds: nextIds,
      shoppingChecked: inShopping ? item.shoppingChecked : false,
    };
  });
}

export function validateListName(
  name: string,
  lists: FavouriteListRecord[],
  excludeId?: string
): FavouritesOpResult {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, reason: 'invalid' };
  if (trimmed.length > MAX_LIST_NAME_LENGTH) return { ok: false, reason: 'invalid' };
  if (trimmed.toLowerCase() === SHOPPING_LIST_NAME.toLowerCase() && excludeId !== SHOPPING_LIST_ID) {
    return { ok: false, reason: 'duplicate' };
  }
  const clash = lists.some(
    (list) =>
      list.id !== excludeId &&
      list.kind === 'custom' &&
      list.name.trim().toLowerCase() === trimmed.toLowerCase()
  );
  if (clash) return { ok: false, reason: 'duplicate' };
  return { ok: true };
}

export function createListId(now = Date.now()): string {
  return `list_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export type FavouriteViewFilter = 'all' | 'shopping' | string;

export function filterFavourites(
  items: FavoriteItem[],
  query: string,
  filter: FavouriteViewFilter
): FavoriteItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'shopping') {
      if (!item.listIds.includes(SHOPPING_LIST_ID) && !item.shoppingChecked) return false;
    } else if (filter !== 'all') {
      if (!item.listIds.includes(filter)) return false;
    }
    if (!q) return true;
    const name = (item.product?.product_name || '').toLowerCase();
    const brand = (item.brand || item.product?.brands || '').toLowerCase();
    const barcode = item.barcode.toLowerCase();
    return name.includes(q) || brand.includes(q) || barcode.includes(q);
  });
}

function compareText(a: string, b: string): number {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left && right) return 1;
  if (left && !right) return -1;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/** Stable deterministic sort with barcode as final tie-breaker (legacy three-way API). */
export function sortFavourites(items: FavoriteItem[], sort: FavouritesSort): FavoriteItem[] {
  const copy = [...items];
  copy.sort((a, b) => {
    if (sort === 'recent') {
      if (b.addedAt !== a.addedAt) return b.addedAt - a.addedAt;
    } else if (sort === 'name') {
      const byName = compareText(a.product?.product_name || '', b.product?.product_name || '');
      if (byName !== 0) return byName;
      const byBrand = compareText(a.brand || a.product?.brands || '', b.brand || b.product?.brands || '');
      if (byBrand !== 0) return byBrand;
    } else {
      const byBrand = compareText(a.brand || a.product?.brands || '', b.brand || b.product?.brands || '');
      if (byBrand !== 0) return byBrand;
      const byName = compareText(a.product?.product_name || '', b.product?.product_name || '');
      if (byName !== 0) return byName;
    }
    if (a.barcode < b.barcode) return -1;
    if (a.barcode > b.barcode) return 1;
    return 0;
  });
  return copy;
}

export function countInList(items: FavoriteItem[], listId: string): number {
  if (listId === SHOPPING_LIST_ID) {
    return items.filter((item) => item.listIds.includes(SHOPPING_LIST_ID) || item.shoppingChecked).length;
  }
  return items.filter((item) => item.listIds.includes(listId)).length;
}
