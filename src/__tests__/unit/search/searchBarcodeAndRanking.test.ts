import {
  canonicalBarcodeKey,
  classifyBarcodeQuery,
  expandUpcE,
  gs1CheckDigit,
  hasValidGs1CheckDigit,
  isOpenableBarcode,
} from '../../../search/searchBarcode';
import { matchTier, rankedCandidates } from '../../../search/searchRanking';
import { normalizeSearchText, sanitizeSearchQuery, MAX_SEARCH_QUERY_LENGTH } from '../../../search/searchText';
import {
  buildLocalCandidates,
  dedupeCandidates,
  matchLocalCandidates,
  mergeWithLocal,
  refreshLocalContext,
} from '../../../search/searchCandidates';
import { offProductToCandidate } from '../../../services/productSearchService';
import type { SearchCandidate } from '../../../search/searchTypes';

function withCheck(body: string): string {
  return `${body}${gs1CheckDigit(body)}`;
}

function cand(over: Partial<SearchCandidate> & { barcode: string }): SearchCandidate {
  return {
    key: canonicalBarcodeKey(over.barcode),
    name: null,
    brand: null,
    imageUrl: null,
    source: 'openfoodfacts',
    inHistory: false,
    historyTimestamp: null,
    isFavourite: false,
    catalogue: null,
    publishedScore: null,
    ...over,
  };
}

describe('barcode rules', () => {
  it('validates real GS1 check digits for the acceptance products', () => {
    expect(hasValidGs1CheckDigit('9414732208565')).toBe(true);
    expect(hasValidGs1CheckDigit('9417606000470')).toBe(true);
    expect(hasValidGs1CheckDigit('9414997006678')).toBe(true);
    expect(hasValidGs1CheckDigit('9414732208566')).toBe(false);
  });

  it('keeps leading zeros exactly as typed', () => {
    const upcA = withCheck('03600029145');
    expect(upcA.startsWith('0')).toBe(true);
    const state = classifyBarcodeQuery(upcA, true);
    expect(state).toEqual({ kind: 'valid', digits: upcA, format: 'GTIN-12' });
    const ean = `0${upcA}`;
    expect(classifyBarcodeQuery(ean, true)).toEqual({ kind: 'valid', digits: ean, format: 'GTIN-13' });
  });

  it('treats a partially typed barcode as incomplete, never invalid, until submitted', () => {
    expect(classifyBarcodeQuery('941760600', false)).toEqual({ kind: 'incomplete', digits: '941760600' });
    expect(classifyBarcodeQuery('941760600', true)).toEqual({ kind: 'invalid', digits: '941760600', reason: 'length' });
    expect(classifyBarcodeQuery('9417606000471', true)).toEqual({ kind: 'invalid', digits: '9417606000471', reason: 'checksum' });
    expect(classifyBarcodeQuery('123456789012345', false)).toMatchObject({ kind: 'invalid', reason: 'length' });
  });

  it('accepts spaced or hyphenated barcodes and leaves words as text', () => {
    expect(classifyBarcodeQuery('9414 7322 08565', true)).toMatchObject({ kind: 'valid', digits: '9414732208565' });
    expect(classifyBarcodeQuery('pesto', true)).toEqual({ kind: 'text' });
    expect(classifyBarcodeQuery('7up', true)).toEqual({ kind: 'text' });
  });

  it('recognises UPC-E by its expanded check digit', () => {
    const upcA = expandUpcE('04252614');
    expect(upcA).toBe('042100005264');
    expect(classifyBarcodeQuery('04252614', true)).toMatchObject({ kind: 'valid', format: 'UPC-E' });
  });

  it('shares identity across GTIN lengths but keeps packaging levels distinct', () => {
    const upcA = withCheck('03600029145');
    expect(canonicalBarcodeKey(upcA)).toBe(canonicalBarcodeKey(`0${upcA}`));
    const caseLevel = withCheck(`10${upcA.slice(0, 11)}`);
    expect(caseLevel).toHaveLength(14);
    expect(canonicalBarcodeKey(caseLevel)).not.toBe(canonicalBarcodeKey(upcA));
  });

  it('opens only barcodes the Result route accepts', () => {
    expect(isOpenableBarcode('9414732208565')).toBe(true);
    expect(isOpenableBarcode('1234567')).toBe(false);
    expect(isOpenableBarcode('abc')).toBe(false);
    expect(isOpenableBarcode(9414732208565)).toBe(false);
  });
});

describe('query sanitising', () => {
  it('trims, collapses whitespace, strips control characters and caps length', () => {
    expect(sanitizeSearchQuery('  fresh \n\t basil  ')).toBe('fresh basil');
    expect(sanitizeSearchQuery('a'.repeat(300)).length).toBe(MAX_SEARCH_QUERY_LENGTH);
    expect(normalizeSearchText("Barker's Café & Co")).toBe('barkers cafe and co');
  });
});

describe('ranking', () => {
  const pool = [
    cand({ barcode: '9414732209517', name: "Barker's raspberries", brand: "Barker's" }),
    cand({ barcode: '9414732208565', name: "Barker's THREE BERRY jam", brand: 'Anathoth Farm' }),
    cand({ barcode: '9334864006115', name: 'Summer citrus chicken breasts', brand: 'Mt Barker' }),
    cand({ barcode: '9414732213491', name: 'Barkers wildberry sauce', brand: null }),
    cand({ barcode: '9300000000000', name: 'Unrelated biscuit', brand: 'Other' }),
  ];

  it('orders by tier: exact barcode, exact name, strong name+brand, prefix, partial, weaker', () => {
    expect(matchTier('9414732208565', pool[1])).toBe(1);
    expect(matchTier("barker's three berry jam", pool[1])).toBe(2);
    expect(matchTier('barkers raspberries', pool[0])).toBe(2);
    expect(matchTier('mt barker chicken', pool[2])).toBe(3);
    expect(matchTier('barkers', pool[3])).toBe(4);
    expect(matchTier('berry', pool[1])).toBe(4);
    expect(matchTier('bark rasp', pool[0])).toBe(5);
    expect(matchTier('barkers', pool[4])).toBe(6);
  });

  it('is independent of provider response order', () => {
    const forward = rankedCandidates('barkers', pool).map((c) => c.barcode);
    const reversed = rankedCandidates('barkers', [...pool].reverse()).map((c) => c.barcode);
    const shuffled = rankedCandidates('barkers', [pool[2], pool[4], pool[0], pool[3], pool[1]]).map((c) => c.barcode);
    expect(reversed).toEqual(forward);
    expect(shuffled).toEqual(forward);
  });

  it('uses favourite and recent context only to break ties within a tier', () => {
    const plain = cand({ barcode: '9400000000011', name: 'Pesto rosso', brand: 'A' });
    const favourite = cand({ barcode: '9400000000028', name: 'Pesto verde', brand: 'B', isFavourite: true });
    const exact = cand({ barcode: '9400000000035', name: 'Pesto', brand: 'C' });
    const order = rankedCandidates('pesto', [plain, favourite, exact]).map((c) => c.barcode);
    expect(order[0]).toBe(exact.barcode);
    expect(order.indexOf(favourite.barcode)).toBeLessThan(order.indexOf(plain.barcode));
  });

  it('does not boost a result because of its provider', () => {
    const off = cand({ barcode: '9400000000042', name: 'Oat milk', source: 'openfoodfacts' });
    const usda = cand({ barcode: '9400000000059', name: 'Oat milk', source: 'usda_branded' });
    const a = rankedCandidates('oat milk', [off, usda]).map((c) => c.barcode);
    const b = rankedCandidates('oat milk', [usda, off]).map((c) => c.barcode);
    expect(a).toEqual(b);
  });
});

describe('de-duplication and identity', () => {
  it('merges the same GTIN across lengths and prefers the row with a name', () => {
    const upcA = withCheck('03600029145');
    const out = dedupeCandidates([cand({ barcode: upcA, name: null }), cand({ barcode: `0${upcA}`, name: 'Named' })]);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Named');
  });

  it('keeps the catalogue identity whole and only adds device context', () => {
    const remote = cand({ barcode: '9414732208565', name: 'Catalogue name', brand: 'Catalogue brand', imageUrl: 'https://img/x.jpg' });
    const local = cand({ barcode: '9414732208565', name: 'Device name', source: 'history', inHistory: true, historyTimestamp: 5 });
    const [merged] = mergeWithLocal([remote], [], [local]);
    expect(merged).toMatchObject({ name: 'Catalogue name', brand: 'Catalogue brand', imageUrl: 'https://img/x.jpg', source: 'openfoodfacts', inHistory: true });
  });

  it('refreshes favourite and history context without reordering', () => {
    const a = cand({ barcode: '9414732208565', name: 'A' });
    const b = cand({ barcode: '9417606000470', name: 'B', isFavourite: true });
    const locals = buildLocalCandidates([], [{ barcode: '9414732208565', product: { product_name: 'A' } as never }]);
    const refreshed = refreshLocalContext([a, b], locals);
    expect(refreshed.map((c) => c.barcode)).toEqual([a.barcode, b.barcode]);
    expect(refreshed[0].isFavourite).toBe(true);
    expect(refreshed[1].isFavourite).toBe(false);
  });
});

describe('local matching', () => {
  const history = [
    { barcode: '9414732208565', productName: "Barker's THREE BERRY jam", timestamp: 10 },
    { barcode: '9414997006678', productName: 'Sour Cream', timestamp: 20 },
    { barcode: 'not-a-barcode', productName: 'Broken entry', timestamp: 30 },
  ];

  it('suggests device matches by name and barcode prefix, skipping unopenable entries', () => {
    const locals = buildLocalCandidates(history as never, []);
    expect(locals.map((c) => c.barcode)).not.toContain('not-a-barcode');
    expect(matchLocalCandidates('barker', locals).map((c) => c.barcode)).toEqual(['9414732208565']);
    expect(matchLocalCandidates('941499', locals).map((c) => c.barcode)).toEqual(['9414997006678']);
    expect(matchLocalCandidates('zzz', locals)).toEqual([]);
  });

  it('includes a favourite that is not in history', () => {
    const locals = buildLocalCandidates(history as never, [
      { barcode: '9417606000470', product: { product_name: 'Fresh Basil Pesto', brands: 'Genoese' } as never },
    ]);
    const pesto = matchLocalCandidates('pesto', locals);
    expect(pesto).toHaveLength(1);
    expect(pesto[0]).toMatchObject({ isFavourite: true, inHistory: false, brand: 'Genoese' });
  });
});

describe('malformed upstream data', () => {
  it('drops rows that cannot be opened and never throws', () => {
    expect(offProductToCandidate(null)).toBeNull();
    expect(offProductToCandidate('x')).toBeNull();
    expect(offProductToCandidate({ code: '' })).toBeNull();
    expect(offProductToCandidate({ code: 'abc', product_name: 'X' })).toBeNull();
    expect(offProductToCandidate({ code: '12', product_name: 'X' })).toBeNull();
  });

  it('cleans odd field types and rejects non-https images', () => {
    const c = offProductToCandidate({
      code: 9414732208565,
      product_name: '   ',
      product_name_en: 42,
      generic_name: 'Generic jam',
      brands: 'Barker’s, Other',
      image_front_small_url: 'http://insecure/x.jpg',
      countries_tags: ['en:new-zealand', 7, null],
      labels_tags: 'not-an-array',
      allergens_tags: undefined,
      nova_group: '9',
      nutriscore_grade: 'unknown',
    });
    expect(c).toMatchObject({
      barcode: '9414732208565',
      name: 'Generic jam',
      brand: 'Barker’s',
      imageUrl: null,
      catalogue: { countriesTags: ['en:new-zealand'], labelsTags: [], allergensTags: null, novaGroup: null, nutriscoreGrade: null },
      publishedScore: null,
    });
  });

  it('excludes non-food catalogue rows from the food journey', () => {
    expect(offProductToCandidate({ code: '9414732208565', product_name: 'Shampoo', product_type: 'beauty' })).toBeNull();
    expect(offProductToCandidate({ code: '9414732208565', product_name: 'Dog food', product_type: 'petfood' })).toBeNull();
    expect(offProductToCandidate({ code: '9414732208565', product_name: 'Jam', product_type: 'food' })).not.toBeNull();
  });
});
