/**
 * Favourites 2.0 store: migration, serialised writes, hydration races, lists, notes, clear-all.
 */
type Store = typeof import('../../../store/useFavoritesStore');
type Storage = {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
  multiRemove: jest.Mock;
};

const FAV_KEY = '@truescan_favorites';
const LISTS_KEY = '@rveel_favourite_lists_v1';
const SHOPPING = 'shopping';
const disk = new Map<string, string>();
let writeDelays: number[] = [];
let readDelays: number[] = [];

function wireStorage(storage: Storage) {
  storage.getItem.mockImplementation(async (k: string) => {
    const delay = readDelays.shift() ?? 0;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    return disk.has(k) ? disk.get(k)! : null;
  });
  storage.setItem.mockImplementation(async (k: string, v: string) => {
    const delay = writeDelays.shift() ?? 0;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    disk.set(k, v);
  });
  storage.removeItem.mockImplementation(async (k: string) => {
    disk.delete(k);
  });
  storage.multiRemove.mockImplementation(async (keys: string[]) => {
    for (const key of keys) disk.delete(key);
  });
}

function launch(): { store: Store['useFavoritesStore']; storage: Storage } {
  let loaded!: { store: Store['useFavoritesStore']; storage: Storage };
  jest.isolateModules(() => {
    const storage = require('@react-native-async-storage/async-storage') as Storage;
    wireStorage(storage);
    loaded = {
      store: (require('../../../store/useFavoritesStore') as Store).useFavoritesStore,
      storage,
    };
  });
  return loaded;
}

function product(barcode: string, name: string, brand = '', image?: string) {
  return {
    barcode,
    product_name: name,
    brands: brand || undefined,
    image_front_small_url: image,
  };
}

const storedFavs = () => (disk.has(FAV_KEY) ? JSON.parse(disk.get(FAV_KEY)!) : null);

beforeEach(() => {
  disk.clear();
  writeDelays = [];
  readDelays = [];
});

describe('Favourites 2.0 store', () => {
  it('migrates legacy rows and preserves public membership helpers', async () => {
    disk.set(
      FAV_KEY,
      JSON.stringify([
        { barcode: '00123', productName: 'Yoghurt', trustScore: 40, addedAt: 11 },
        { barcode: '9414997006678', productName: 'Jam', addedAt: 22 },
      ])
    );
    const { store } = launch();
    await store.getState().initializeStore();
    expect(store.getState().favorites.map((f) => f.barcode)).toEqual(['00123', '9414997006678']);
    expect(store.getState().isFavorite('00123')).toBe(true);
    expect(store.getState().isFavorite('999')).toBe(false);
    expect(store.getState().lists[0].id).toBe(SHOPPING);
  });

  it('serialises overlapping add/remove so a slow write cannot restore a removed item', async () => {
    const { store } = launch();
    await store.getState().initializeStore();
    writeDelays = [40];
    const add = store.getState().addFavorite('111', product('111', 'One') as never);
    const remove = store.getState().removeFavorite('111');
    await Promise.all([add, remove]);
    expect(store.getState().isFavorite('111')).toBe(false);
    expect((storedFavs() || []).find((row: { barcode: string }) => row.barcode === '111')).toBeUndefined();
  });

  it('keeps a favourite added before hydration finishes', async () => {
    disk.set(FAV_KEY, JSON.stringify([{ barcode: 'old', productName: 'Old', addedAt: 1 }]));
    readDelays = [40, 0];
    const { store } = launch();
    const init = store.getState().initializeStore();
    const add = store.getState().addFavorite(
      'new',
      product('new', 'New', 'Brand', 'https://cdn.example/n.jpg') as never
    );
    await Promise.all([init, add]);
    const barcodes = store.getState().favorites.map((f) => f.barcode);
    expect(barcodes).toContain('new');
    expect(barcodes).toContain('old');
    expect(store.getState().favorites.find((f) => f.barcode === 'new')?.imageUrl).toBe('https://cdn.example/n.jpg');
  });

  it('reports save failure honestly and does not keep the failed favourite', async () => {
    const { store, storage } = launch();
    await store.getState().initializeStore();
    storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    const result = await store.getState().addFavorite('x', product('x', 'X') as never);
    expect(result).toEqual({ ok: false, reason: 'storage_failed' });
    expect(store.getState().favorites).toEqual([]);
  });

  it('persists display fields, notes, shopping and lists across restart', async () => {
    const first = launch();
    await first.store.getState().initializeStore();
    await first.store.getState().addFavorite(
      '941',
      product('941', 'Jam', 'Barkers', 'https://cdn.example/j.jpg') as never
    );
    const created = await first.store.getState().createList('Breakfast');
    expect(created.ok).toBe(true);
    await first.store.getState().addToList('941', created.listId!);
    await first.store.getState().addToList('941', SHOPPING);
    await first.store.getState().setShoppingChecked('941', true);
    await first.store.getState().setNote('941', 'Get the large jar');

    const second = launch();
    await second.store.getState().initializeStore();
    const item = second.store.getState().favorites.find((f) => f.barcode === '941');
    expect(item?.product.product_name).toBe('Jam');
    expect(item?.brand).toBe('Barkers');
    expect(item?.imageUrl).toBe('https://cdn.example/j.jpg');
    expect(item?.note).toBe('Get the large jar');
    expect(item?.listIds).toEqual(expect.arrayContaining([SHOPPING, created.listId!]));
    expect(item?.shoppingChecked).toBe(true);
    expect(second.store.getState().lists.some((l) => l.name === 'Breakfast')).toBe(true);
    expect(JSON.parse(disk.get(FAV_KEY)!).find((row: { barcode: string }) => row.barcode === '941').trustScore).toBeUndefined();
  });

  it('deletes a custom list without removing favourites', async () => {
    const { store } = launch();
    await store.getState().initializeStore();
    await store.getState().addFavorite('1', product('1', 'One') as never);
    const created = await store.getState().createList('Temp');
    await store.getState().addToList('1', created.listId!);
    expect((await store.getState().deleteList(created.listId!)).ok).toBe(true);
    expect(store.getState().isFavorite('1')).toBe(true);
    expect(store.getState().favorites[0].listIds).not.toContain(created.listId!);
  });

  it('clearFavorites removes favourites data and keeps Shopping available', async () => {
    disk.set(
      FAV_KEY,
      JSON.stringify([{ barcode: '9', productName: 'Nine', addedAt: 1, note: 'x', listIds: [SHOPPING] }])
    );
    const { store } = launch();
    await store.getState().initializeStore();
    await store.getState().createList('Keep structure');
    expect((await store.getState().clearFavorites()).ok).toBe(true);
    expect(store.getState().favorites).toEqual([]);
    expect(disk.has(FAV_KEY)).toBe(false);
    expect(store.getState().lists.map((l) => l.id)).toEqual([SHOPPING]);
    expect(disk.has(LISTS_KEY)).toBe(true);
  });

  it('rejects renaming or deleting Shopping', async () => {
    const { store } = launch();
    await store.getState().initializeStore();
    expect(await store.getState().renameList(SHOPPING, 'Cart')).toEqual({ ok: false, reason: 'invalid' });
    expect(await store.getState().deleteList(SHOPPING)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('Favourites screen and privacy contracts', () => {
  const read = (rel: string) =>
    require('fs').readFileSync(require('path').join(__dirname, '../../../..', rel), 'utf8');

  it('does not re-hydrate on every Favs focus and never shows unpublished scores from trustScore', () => {
    const screen = read('app/favourites.tsx');
    expect(screen).not.toMatch(/initializeStore/);
    expect(screen).not.toMatch(/useFocusEffect/);
    expect(screen).not.toMatch(/listPublishedOverallScore|trust_score|trustScore/);
    expect(screen).toContain("t('favorites.titleShort')");
    expect(screen).toContain("t('favorites.searchPlaceholder')");
  });

  it('Privacy clearFavourites checks the operation result', () => {
    const privacy = read('src/screens/account/PrivacyDataScreen.tsx');
    expect(privacy).toMatch(/const result = await clearFavorites\(\)/);
    expect(privacy).toMatch(/if \(!result\.ok\)/);
  });

  it('Result heart reports save failure honestly', () => {
    const result = read('app/result/[barcode].tsx');
    expect(result).toMatch(/const result = isFavorite\(barcode\)/);
    expect(result).toMatch(/favorites\.saveFailed/);
  });
});
