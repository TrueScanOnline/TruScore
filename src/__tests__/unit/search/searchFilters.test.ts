import {
  DEFAULT_SEARCH_FILTERS,
  activeSearchFilterCount,
  applySearchFilters,
  catalogueTagFilters,
  hasLoadedOnlyFilters,
  matchesAllergenFree,
  matchesPublishedScoreRange,
  matchesVerifiedCertification,
  normalizePublishedScoreRange,
  searchFiltersEqual,
  type SearchFilters,
} from '../../../utils/searchFilterUtils';
import { canonicalBarcodeKey } from '../../../search/searchBarcode';
import { buildLocalCandidates } from '../../../search/searchCandidates';
import type { CatalogueAttributes, SearchCandidate } from '../../../search/searchTypes';
import type { ProductWithTrustScore } from '../../../types/product';

function attrs(over: Partial<CatalogueAttributes> = {}): CatalogueAttributes {
  return { countriesTags: [], labelsTags: [], allergensTags: null, novaGroup: null, nutriscoreGrade: null, productType: 'food', ...over };
}

function row(barcode: string, catalogue: CatalogueAttributes | null, over: Partial<SearchCandidate> = {}): SearchCandidate {
  return {
    key: canonicalBarcodeKey(barcode),
    barcode,
    name: barcode,
    brand: null,
    imageUrl: null,
    source: 'openfoodfacts',
    inHistory: false,
    historyTimestamp: null,
    isFavourite: false,
    catalogue,
    publishedScore: null,
    ...over,
  };
}

const none: SearchFilters = { ...DEFAULT_SEARCH_FILTERS, labels: [] };
const ctx = { scannedBarcodes: new Set<string>(), favoriteBarcodes: new Set<string>() };
const only = (results: SearchCandidate[], f: Partial<SearchFilters>) => applySearchFilters(results, { ...none, ...f }, ctx).map((r) => r.barcode);

describe('recorded label filters', () => {
  const sourCream = row('9414997006678', attrs({ allergensTags: [], labelsTags: [] }));
  const noAllergenField = row('9400000000001', attrs({ allergensTags: null }));
  const lactoseFree = row('9400000000002', attrs({ labelsTags: ['en:lactose-free'] }));
  const labelledDairyFree = row('9400000000003', attrs({ labelsTags: ['en:no-milk'] }));
  const labelledGlutenFree = row('9400000000004', attrs({ labelsTags: ['en:no-gluten'] }));
  const all = [sourCream, noAllergenField, lactoseFree, labelledDairyFree, labelledGlutenFree];

  it('does not infer dairy-free or gluten-free from missing or empty allergen data', () => {
    expect(only(all, { labels: ['dairyFree'] })).toEqual(['9400000000003']);
    expect(only(all, { labels: ['glutenFree'] })).toEqual(['9400000000004']);
  });

  it('does not treat lactose-free as dairy-free', () => {
    expect(only([lactoseFree], { labels: ['dairyFree'] })).toEqual([]);
  });

  it('requires every selected label', () => {
    const both = row('9400000000005', attrs({ labelsTags: ['en:vegan', 'en:organic'] }));
    const veganOnly = row('9400000000006', attrs({ labelsTags: ['en:vegan'] }));
    expect(only([both, veganOnly], { labels: ['vegan', 'organic'] })).toEqual(['9400000000005']);
  });

  it('never matches a device row without catalogue attributes', () => {
    expect(only([row('9400000000007', null, { source: 'history' })], { labels: ['vegan'] })).toEqual([]);
  });
});

describe('dormant safety filters', () => {
  it('allergen-free never matches, whatever the allergen data says', () => {
    expect(matchesAllergenFree({ allergens_tags: [] })).toBe(false);
    expect(matchesAllergenFree({ allergens_tags: undefined })).toBe(false);
    expect(matchesAllergenFree(null)).toBe(false);
  });

  it('certification needs governed identity; an organic label is not a certification', () => {
    const organicLabelOnly = { labels_tags: ['en:organic', 'en:eu-organic'] } as unknown as ProductWithTrustScore;
    expect(matchesVerifiedCertification(organicLabelOnly, 'biogro')).toBe(false);
    expect(matchesVerifiedCertification({ rveelGovernedCertifications: ['biogro'] } as ProductWithTrustScore, 'biogro')).toBe(true);
  });
});

describe('market is not origin', () => {
  it('matches the catalogue market list only', () => {
    const soldInNz = row('9400000000010', attrs({ countriesTags: ['en:new-zealand'] }));
    const madeInNzSoldElsewhere = row('9400000000011', attrs({ countriesTags: ['en:australia'] }));
    expect(only([soldInNz, madeInNzSoldElsewhere], { market: 'new-zealand' })).toEqual(['9400000000010']);
  });

  it('sends the full Open Food Facts country tag to the source', () => {
    expect(catalogueTagFilters({ ...none, market: 'new-zealand' })).toEqual([{ tagType: 'countries', tag: 'en:new-zealand' }]);
  });
});

describe('Nutri-Score and NOVA', () => {
  it('filters by listed values and excludes unknown values', () => {
    const a = row('9400000000020', attrs({ nutriscoreGrade: 'a', novaGroup: 1 }));
    const d = row('9400000000021', attrs({ nutriscoreGrade: 'd', novaGroup: 4 }));
    const unknown = row('9400000000022', attrs());
    expect(only([a, d, unknown], { nutriscoreGrade: 'a' })).toEqual(['9400000000020']);
    expect(only([a, d, unknown], { novaMax: 3 })).toEqual(['9400000000020']);
  });
});

describe('filter scope and counts', () => {
  it('marks NOVA and device filters as applying only to loaded results', () => {
    expect(hasLoadedOnlyFilters({ ...none, market: 'australia', labels: ['vegan'], nutriscoreGrade: 'b' })).toBe(false);
    expect(hasLoadedOnlyFilters({ ...none, novaMax: 2 })).toBe(true);
    expect(hasLoadedOnlyFilters({ ...none, favoritesOnly: true })).toBe(true);
  });

  it('counts each applied filter once and compares label sets regardless of order', () => {
    const f: SearchFilters = { ...none, market: 'australia', labels: ['vegan', 'organic'], favoritesOnly: true };
    expect(activeSearchFilterCount(f)).toBe(4);
    expect(searchFiltersEqual(f, { ...f, labels: ['organic', 'vegan'] })).toBe(true);
    expect(searchFiltersEqual(f, none)).toBe(false);
  });

  it('applies device filters using current lists', () => {
    const fav = row('9400000000030', attrs());
    const other = row('9400000000031', attrs());
    const out = applySearchFilters([fav, other], { ...none, favoritesOnly: true }, { scannedBarcodes: new Set(), favoriteBarcodes: new Set(['9400000000030']) });
    expect(out.map((r) => r.barcode)).toEqual(['9400000000030']);
  });
});

describe('published score protection', () => {
  const publication = (status: 'rated' | 'nr' | 'checking', score: number | null) =>
    ({
      barcode: '9414732208565',
      product_name: 'Jam',
      trust_score: 72,
      _publication: { settled: status !== 'checking', overall: { publicationStatus: status, publishedScore: score, internalScore: 72 } },
    }) as unknown as ProductWithTrustScore;

  it('search rows carry only a settled published score; NR and Checking carry none', () => {
    const locals = buildLocalCandidates(
      [],
      [
        { barcode: '9414732208565', product: publication('rated', 60) },
        { barcode: '9417606000470', product: publication('nr', null) },
        { barcode: '9414997006678', product: publication('checking', null) },
        { barcode: '9300617064879', product: { product_name: 'No snapshot', trust_score: 81 } as ProductWithTrustScore },
      ]
    );
    const scores = Object.fromEntries(locals.map((c) => [c.barcode, c.publishedScore]));
    expect(scores).toEqual({ '9414732208565': 60, '9417606000470': null, '9414997006678': null, '9300617064879': null });
  });

  it('score range matching never reveals NR, Checking or internal scores', () => {
    const range = { min: 0, max: 100 };
    expect(matchesPublishedScoreRange(publication('rated', 60), range)).toBe(true);
    expect(matchesPublishedScoreRange(publication('nr', null), range)).toBe(false);
    expect(matchesPublishedScoreRange(publication('checking', null), range)).toBe(false);
    expect(matchesPublishedScoreRange({ trust_score: 72 } as ProductWithTrustScore, range)).toBe(false);
  });

  it('validates score ranges', () => {
    expect(normalizePublishedScoreRange({ min: 90, max: 20 })).toEqual({ min: 20, max: 90 });
    expect(normalizePublishedScoreRange({ min: -5, max: 500 })).toEqual({ min: 0, max: 100 });
    expect(normalizePublishedScoreRange({ min: Number.NaN, max: null })).toEqual({ min: null, max: null });
  });
});
