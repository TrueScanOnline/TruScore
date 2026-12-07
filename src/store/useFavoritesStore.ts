/**
 * Favourites 2.0 store (AMBER shared consumer store).
 *
 * Keeps the public API used by Result, Search, History, Account and Privacy & Data.
 * Persistence follows History 2.0: one serialised queue, hydrate-before-mutate, no stale
 * read can restore a removed favourite. Storage stays a readable `@truescan_favorites` array
 * plus a separate `@rveel_favourite_lists_v1` document for named lists.
 *
 * Invariants touched:
 * - Exact barcode identity (leading zeros, packaging-level barcodes).
 * - Personal notes/lists/shopping never leave the device (not EA / OFF / SHARE / scoring).
 * - `trustScore` may be read from legacy rows only; never shown as published score.
 * - clearFavorites removes favourites + lists + notes + shopping memberships.
 */
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ProductWithTrustScore } from '../types/product';
import {
  FAVOURITE_LISTS_STORAGE_KEY,
  FAVOURITES_STORAGE_KEY,
  SHOPPING_LIST_ID,
  MAX_CUSTOM_LISTS,
  MAX_NOTE_LENGTH,
  buildFavoriteFromProduct,
  createListId,
  ensureBuiltInLists,
  favoriteItemToStored,
  isRemoteImageUrl,
  listsDocument,
  migrateStoredFavourites,
  parseListsDocument,
  reconcileMemberships,
  storedToFavoriteItem,
  validateListName,
  type FavoriteItem,
  type FavouriteListRecord,
  type FavouritesOpResult,
} from '../favourites/favouritesModel';

export type { FavoriteItem, FavouritesOpResult, FavouriteListRecord };

interface FavoritesStore {
  favorites: FavoriteItem[];
  lists: FavouriteListRecord[];
  /** True once stored favourites have been read (or the read has failed). */
  favoritesLoaded: boolean;
  /** Set when the favourites array could not be read. */
  loadError: boolean;
  addFavorite: (barcode: string, product: ProductWithTrustScore) => Promise<FavouritesOpResult>;
  removeFavorite: (barcode: string) => Promise<FavouritesOpResult>;
  isFavorite: (barcode: string) => boolean;
  clearFavorites: () => Promise<FavouritesOpResult>;
  initializeStore: () => Promise<void>;
  createList: (name: string) => Promise<FavouritesOpResult & { listId?: string }>;
  renameList: (listId: string, name: string) => Promise<FavouritesOpResult>;
  deleteList: (listId: string) => Promise<FavouritesOpResult>;
  addToList: (barcode: string, listId: string) => Promise<FavouritesOpResult>;
  removeFromList: (barcode: string, listId: string) => Promise<FavouritesOpResult>;
  setShoppingChecked: (barcode: string, checked: boolean) => Promise<FavouritesOpResult>;
  setNote: (barcode: string, note: string) => Promise<FavouritesOpResult>;
  /** Persist display-only image URLs for exact barcodes (no score fields). */
  enrichImageUrls: (patches: Array<{ barcode: string; imageUrl: string }>) => Promise<FavouritesOpResult>;
}

let queue: Promise<void> = Promise.resolve();
let hydrated = false;

function enqueue(op: () => Promise<void>): Promise<void> {
  const run = queue.then(op);
  queue = run.catch(() => undefined);
  return run;
}

async function readFavouritesRaw(): Promise<{ records: ReturnType<typeof migrateStoredFavourites>; failed: boolean }> {
  try {
    const stored = await AsyncStorage.getItem(FAVOURITES_STORAGE_KEY);
    if (!stored) return { records: [], failed: false };
    const parsed: unknown = JSON.parse(stored);
    return { records: migrateStoredFavourites(parsed), failed: false };
  } catch (error) {
    console.error('Failed to load favourites:', error);
    return { records: [], failed: true };
  }
}

async function readListsRaw(): Promise<FavouriteListRecord[]> {
  try {
    const stored = await AsyncStorage.getItem(FAVOURITE_LISTS_STORAGE_KEY);
    if (!stored) return ensureBuiltInLists([]);
    return parseListsDocument(JSON.parse(stored));
  } catch (error) {
    console.error('Failed to load favourite lists:', error);
    return ensureBuiltInLists([]);
  }
}

async function persistFavourites(items: FavoriteItem[]): Promise<boolean> {
  try {
    const payload = items.map(favoriteItemToStored);
    await AsyncStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (error) {
    console.error('Failed to save favourites:', error);
    return false;
  }
}

async function persistLists(lists: FavouriteListRecord[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(FAVOURITE_LISTS_STORAGE_KEY, JSON.stringify(listsDocument(lists)));
    return true;
  } catch (error) {
    console.error('Failed to save favourite lists:', error);
    return false;
  }
}

export const useFavoritesStore = create<FavoritesStore>((set, get) => {
  const hydrate = async (force: boolean) => {
    if (hydrated && !force) return;
    const [{ records, failed }, lists] = await Promise.all([readFavouritesRaw(), readListsRaw()]);
    hydrated = true;
    if (failed) {
      set({ favoritesLoaded: true, loadError: true });
      return;
    }
    const memory = get().favorites;
    const inMemory = new Set(memory.map((item) => item.barcode));
    // Memory wins for barcodes already changed before hydration finished.
    const fromDisk = records
      .filter((row) => !inMemory.has(row.barcode))
      .map(storedToFavoriteItem);
    const merged = reconcileMemberships([...memory, ...fromDisk], lists);
    set({
      favorites: merged,
      lists: ensureBuiltInLists(lists),
      favoritesLoaded: true,
      loadError: false,
    });
  };

  const replaceAll = async (
    nextFavorites: FavoriteItem[],
    nextLists: FavouriteListRecord[],
    previousFavorites: FavoriteItem[],
    previousLists: FavouriteListRecord[]
  ): Promise<FavouritesOpResult> => {
    const reconciled = reconcileMemberships(nextFavorites, nextLists);
    set({ favorites: reconciled, lists: ensureBuiltInLists(nextLists), loadError: false });
    const favOk = await persistFavourites(reconciled);
    const listsOk = await persistLists(nextLists);
    if (!favOk || !listsOk) {
      set({ favorites: previousFavorites, lists: previousLists });
      // Best-effort restore of previous disk state so UI and storage stay aligned.
      await persistFavourites(previousFavorites);
      await persistLists(previousLists);
      return { ok: false, reason: 'storage_failed' };
    }
    return { ok: true };
  };

  return {
    favorites: [],
    lists: ensureBuiltInLists([]),
    favoritesLoaded: false,
    loadError: false,

    addFavorite: (barcode, product) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const exact = typeof barcode === 'string' ? barcode : '';
          if (!exact) {
            resolve({ ok: false, reason: 'invalid' });
            return;
          }
          const previous = get().favorites;
          const lists = get().lists;
          const existing = previous.find((item) => item.barcode === exact) ?? null;
          const nextItem = buildFavoriteFromProduct(exact, product, Date.now(), existing);
          const updated = [nextItem, ...previous.filter((item) => item.barcode !== exact)];
          resolve(await replaceAll(updated, lists, previous, lists));
        });
      }),

    removeFavorite: (barcode) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previous = get().favorites;
          const lists = get().lists;
          if (!previous.some((item) => item.barcode === barcode)) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const updated = previous.filter((item) => item.barcode !== barcode);
          resolve(await replaceAll(updated, lists, previous, lists));
        });
      }),

    isFavorite: (barcode) => get().favorites.some((item) => item.barcode === barcode),

    clearFavorites: () =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          const emptyLists = ensureBuiltInLists([]);
          set({ favorites: [], lists: emptyLists, loadError: false });
          try {
            await AsyncStorage.multiRemove([FAVOURITES_STORAGE_KEY, FAVOURITE_LISTS_STORAGE_KEY]);
            // Re-write the built-in Shopping list shell so the organisation UI still has Shopping.
            const listsOk = await persistLists(emptyLists);
            if (!listsOk) {
              set({ favorites: previousFavorites, lists: previousLists });
              await persistFavourites(previousFavorites);
              await persistLists(previousLists);
              resolve({ ok: false, reason: 'storage_failed' });
              return;
            }
            resolve({ ok: true });
          } catch (error) {
            console.error('Failed to clear favourites:', error);
            set({ favorites: previousFavorites, lists: previousLists });
            await persistFavourites(previousFavorites);
            await persistLists(previousLists);
            resolve({ ok: false, reason: 'storage_failed' });
          }
        });
      }),

    initializeStore: () => enqueue(() => hydrate(true)),

    createList: (name) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          const validation = validateListName(name, previousLists);
          if (!validation.ok) {
            resolve(validation);
            return;
          }
          const customCount = previousLists.filter((list) => list.kind === 'custom').length;
          if (customCount >= MAX_CUSTOM_LISTS) {
            resolve({ ok: false, reason: 'limit' });
            return;
          }
          const now = Date.now();
          const listId = createListId(now);
          const nextLists = ensureBuiltInLists([
            ...previousLists,
            {
              id: listId,
              name: name.trim(),
              kind: 'custom',
              createdAt: now,
              updatedAt: now,
            },
          ]);
          const result = await replaceAll(previousFavorites, nextLists, previousFavorites, previousLists);
          resolve(result.ok ? { ok: true, listId } : result);
        });
      }),

    renameList: (listId, name) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          if (listId === SHOPPING_LIST_ID) {
            resolve({ ok: false, reason: 'invalid' });
            return;
          }
          const target = previousLists.find((list) => list.id === listId && list.kind === 'custom');
          if (!target) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const validation = validateListName(name, previousLists, listId);
          if (!validation.ok) {
            resolve(validation);
            return;
          }
          const nextLists = previousLists.map((list) =>
            list.id === listId ? { ...list, name: name.trim(), updatedAt: Date.now() } : list
          );
          resolve(await replaceAll(previousFavorites, nextLists, previousFavorites, previousLists));
        });
      }),

    deleteList: (listId) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          if (listId === SHOPPING_LIST_ID) {
            resolve({ ok: false, reason: 'invalid' });
            return;
          }
          if (!previousLists.some((list) => list.id === listId && list.kind === 'custom')) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const nextLists = previousLists.filter((list) => list.id !== listId);
          const nextFavorites = previousFavorites.map((item) => ({
            ...item,
            listIds: item.listIds.filter((id) => id !== listId),
          }));
          resolve(await replaceAll(nextFavorites, nextLists, previousFavorites, previousLists));
        });
      }),

    addToList: (barcode, listId) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          if (!previousLists.some((list) => list.id === listId)) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const item = previousFavorites.find((row) => row.barcode === barcode);
          if (!item) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          if (item.listIds.includes(listId)) {
            resolve({ ok: true });
            return;
          }
          const nextFavorites = previousFavorites.map((row) =>
            row.barcode === barcode
              ? {
                  ...row,
                  listIds: [...row.listIds, listId],
                  shoppingChecked: listId === SHOPPING_LIST_ID ? row.shoppingChecked : row.shoppingChecked,
                }
              : row
          );
          resolve(await replaceAll(nextFavorites, previousLists, previousFavorites, previousLists));
        });
      }),

    removeFromList: (barcode, listId) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          const item = previousFavorites.find((row) => row.barcode === barcode);
          if (!item) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const nextFavorites = previousFavorites.map((row) =>
            row.barcode === barcode
              ? {
                  ...row,
                  listIds: row.listIds.filter((id) => id !== listId),
                  shoppingChecked: listId === SHOPPING_LIST_ID ? false : row.shoppingChecked,
                }
              : row
          );
          resolve(await replaceAll(nextFavorites, previousLists, previousFavorites, previousLists));
        });
      }),

    setShoppingChecked: (barcode, checked) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          const item = previousFavorites.find((row) => row.barcode === barcode);
          if (!item) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const nextFavorites = previousFavorites.map((row) => {
            if (row.barcode !== barcode) return row;
            const listIds = checked
              ? Array.from(new Set([...row.listIds, SHOPPING_LIST_ID]))
              : row.listIds.includes(SHOPPING_LIST_ID)
                ? row.listIds
                : row.listIds;
            return { ...row, listIds, shoppingChecked: checked };
          });
          resolve(await replaceAll(nextFavorites, previousLists, previousFavorites, previousLists));
        });
      }),

    setNote: (barcode, note) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          if (!previousFavorites.some((row) => row.barcode === barcode)) {
            resolve({ ok: false, reason: 'not_found' });
            return;
          }
          const cleaned = note.trim().slice(0, MAX_NOTE_LENGTH);
          const nextFavorites = previousFavorites.map((row) =>
            row.barcode === barcode ? { ...row, note: cleaned } : row
          );
          resolve(await replaceAll(nextFavorites, previousLists, previousFavorites, previousLists));
        });
      }),

    enrichImageUrls: (patches) =>
      new Promise((resolve) => {
        void enqueue(async () => {
          await hydrate(false);
          const previousFavorites = get().favorites;
          const previousLists = get().lists;
          if (!patches.length) {
            resolve({ ok: true });
            return;
          }
          const byBarcode = new Map(
            patches
              .filter(
                (p) =>
                  typeof p.barcode === 'string' &&
                  p.barcode &&
                  typeof p.imageUrl === 'string' &&
                  isRemoteImageUrl(p.imageUrl)
              )
              .map((p) => [p.barcode, p.imageUrl.trim()])
          );
          let changed = false;
          const nextFavorites = previousFavorites.map((row) => {
            const url = byBarcode.get(row.barcode);
            if (!url || row.imageUrl) return row;
            changed = true;
            return {
              ...row,
              imageUrl: url,
              product: {
                ...row.product,
                image_url: row.product.image_url || url,
                image_front_url: row.product.image_front_url || url,
                image_front_small_url: row.product.image_front_small_url || url,
              },
            };
          });
          if (!changed) {
            resolve({ ok: true });
            return;
          }
          resolve(await replaceAll(nextFavorites, previousLists, previousFavorites, previousLists));
        });
      }),
  };
});
