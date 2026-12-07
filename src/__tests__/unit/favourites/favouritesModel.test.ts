import {
  SHOPPING_LIST_ID,
  buildFavoriteFromProduct,
  countInList,
  ensureBuiltInLists,
  favoriteItemToStored,
  filterFavourites,
  isRemoteImageUrl,
  migrateStoredFavourites,
  normalizeBarcode,
  parseListsDocument,
  pickFavouriteImageUrl,
  reconcileMemberships,
  sortFavourites,
  storedToFavoriteItem,
  validateListName,
} from '../../../favourites/favouritesModel';
import type { ProductWithTrustScore } from '../../../types/product';

describe('favouritesModel migration and identity', () => {
  it('preserves leading zeros and packaging-level barcodes', () => {
    expect(normalizeBarcode('00123456')).toBe('00123456');
    expect(normalizeBarcode('9414997006678')).toBe('9414997006678');
    expect(normalizeBarcode(' 941 ')).toBeNull();
    expect(normalizeBarcode(9414997006678 as unknown)).toBeNull();
  });

  it('migrates legacy rows and drops only malformed entries', () => {
    const migrated = migrateStoredFavourites([
      { barcode: '001', productName: 'Zero', trustScore: 55, addedAt: 10 },
      { barcode: '', productName: 'bad' },
      null,
      { barcode: '002', productName: 'Two', addedAt: 20, brand: 'Brand', imageUrl: 'https://cdn.example/a.jpg' },
      { barcode: '001', productName: 'Duplicate ignored', addedAt: 99 },
      { not: 'a favourite' },
    ]);
    expect(migrated.map((row) => row.barcode)).toEqual(['001', '002']);
    expect(migrated[0].trustScore).toBe(55);
    expect(migrated[0].productName).toBe('Zero');
    expect(migrated[1].brand).toBe('Brand');
    expect(migrated[1].imageUrl).toBe('https://cdn.example/a.jpg');
  });

  it('never treats local paths as durable images', () => {
    expect(isRemoteImageUrl('https://images.openfoodfacts.org/a.jpg')).toBe(true);
    expect(isRemoteImageUrl('http://cdn.example/b.png')).toBe(true);
    expect(isRemoteImageUrl('file:///data/local/tmp/x.jpg')).toBe(false);
    expect(isRemoteImageUrl('/storage/emulated/0/DCIM/x.jpg')).toBe(false);
    expect(pickFavouriteImageUrl({ image_url: 'file:///tmp/x.jpg' } as ProductWithTrustScore)).toBeNull();
  });

  it('round-trips display fields without writing trustScore on new saves', () => {
    const item = storedToFavoriteItem({
      barcode: '001',
      productName: 'Milk',
      trustScore: 70,
      addedAt: 5,
      brand: 'Farm',
      imageUrl: 'https://cdn.example/m.jpg',
      note: 'buy 2',
      listIds: [SHOPPING_LIST_ID],
      shoppingChecked: true,
    });
    expect(item.product.product_name).toBe('Milk');
    expect(item.brand).toBe('Farm');
    expect(item.imageUrl).toBe('https://cdn.example/m.jpg');
    const stored = favoriteItemToStored(item);
    expect(stored.trustScore).toBeUndefined();
    expect(stored.note).toBe('buy 2');
    expect(stored.listIds).toEqual([SHOPPING_LIST_ID]);
  });

  it('builds from a Result product without inventing scores', () => {
    const product = {
      barcode: '941',
      product_name: 'Jam',
      brands: 'Barkers',
      image_front_small_url: 'https://cdn.example/j.jpg',
      trust_score: 88,
    } as ProductWithTrustScore;
    const item = buildFavoriteFromProduct('941', product, 1000);
    expect(item.barcode).toBe('941');
    expect(item.brand).toBe('Barkers');
    expect(item.imageUrl).toBe('https://cdn.example/j.jpg');
    expect(favoriteItemToStored(item).trustScore).toBeUndefined();
  });
});

describe('favouritesModel lists and view', () => {
  const lists = ensureBuiltInLists([
    { id: 'list_a', name: 'Breakfast', kind: 'custom', createdAt: 1, updatedAt: 1 },
  ]);

  const items = [
    storedToFavoriteItem({ barcode: 'b', productName: 'Bread', addedAt: 2, brand: 'Bakery', listIds: ['list_a'] }),
    storedToFavoriteItem({
      barcode: 'a',
      productName: 'Apple',
      addedAt: 3,
      brand: 'Orchard',
      listIds: [SHOPPING_LIST_ID],
      shoppingChecked: true,
    }),
    storedToFavoriteItem({ barcode: 'c', productName: '', addedAt: 1, brand: '' }),
  ];

  it('keeps Shopping permanent and validates names', () => {
    expect(lists[0].id).toBe(SHOPPING_LIST_ID);
    expect(validateListName('Breakfast', lists).ok).toBe(false);
    expect(validateListName('Shopping', lists).ok).toBe(false);
    expect(validateListName('  Snacks  ', lists)).toEqual({ ok: true });
    expect(validateListName('', lists).ok).toBe(false);
  });

  it('searches and sorts deterministically', () => {
    expect(filterFavourites(items, 'orch', 'all').map((i) => i.barcode)).toEqual(['a']);
    expect(filterFavourites(items, '00', 'all')).toEqual([]);
    expect(filterFavourites(items, 'apple', 'all').map((i) => i.barcode)).toEqual(['a']);
    expect(filterFavourites(items, 'bread', 'all').map((i) => i.barcode)).toEqual(['b']);
    expect(filterFavourites(items, '941', 'all')).toEqual([]);
    expect(filterFavourites(items, '', 'shopping').map((i) => i.barcode)).toEqual(['a']);
    expect(filterFavourites(items, '', 'list_a').map((i) => i.barcode)).toEqual(['b']);
    expect(sortFavourites(items, 'recent').map((i) => i.barcode)).toEqual(['a', 'b', 'c']);
    expect(sortFavourites(items, 'name').map((i) => i.barcode)).toEqual(['a', 'b', 'c']);
    expect(sortFavourites(items, 'brand').map((i) => i.barcode)).toEqual(['b', 'a', 'c']);
  });

  it('reconciles stale list memberships', () => {
    const dirty = [
      storedToFavoriteItem({ barcode: 'x', productName: 'X', addedAt: 1, listIds: ['gone', SHOPPING_LIST_ID] }),
    ];
    const cleaned = reconcileMemberships(dirty, lists);
    expect(cleaned[0].listIds).toEqual([SHOPPING_LIST_ID]);
    expect(countInList(cleaned, SHOPPING_LIST_ID)).toBe(1);
  });

  it('parses list documents safely', () => {
    const parsed = parseListsDocument({
      version: 1,
      lists: [{ id: 'list_z', name: 'Z', kind: 'custom', createdAt: 1, updatedAt: 1 }, { id: '', name: 'bad' }],
    });
    expect(parsed[0].id).toBe(SHOPPING_LIST_ID);
    expect(parsed.some((list) => list.id === 'list_z')).toBe(true);
  });
});
