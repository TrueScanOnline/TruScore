import type { ProductWithTrustScore } from '../../../types/product';
import type { CrossPillarPublicationSnapshot } from '../../../lib/rateability/types';
import {
  favouritesOverallAssessmentDisplay,
  favouritesPublishedOverallSortValue,
  favouritesPublishedPillarSortValue,
} from '../../../favourites/favouritesPublication';
import {
  DEFAULT_FAVOURITES_SORT,
  ecoScoreSortValue,
  metricCoverage,
  novaSortValue,
  nutriScoreSortValue,
  parseEcoScoreGrade,
  parseFavouritesSortConfig,
  parseNovaGroup,
  parseNutriScoreGrade,
  sortFavouritesByConfig,
} from '../../../favourites/favouritesSort';
import { SHOPPING_LIST_ID, storedToFavoriteItem, type FavoriteItem } from '../../../favourites/favouritesModel';
import {
  applyFavouritesOverlay,
  imageEnrichmentPatches,
  type FavouritesCacheOverlay,
} from '../../../favourites/favouritesDisplayEnrichment';

function pillar(status: 'rated' | 'nr' | 'checking', score: number | null) {
  return {
    publicationStatus: status,
    internalScore: score === null ? 40 : score,
    publishedScore: status === 'rated' ? score : null,
    confidence: status === 'rated' ? 'medium' : null,
    sourceQuality: 'catalogue',
    s26: null,
    confidenceReasonCode: 'test',
    diagnostic: {},
    assessmentLanes: {},
  } as any;
}

function snap(over: Partial<CrossPillarPublicationSnapshot> & { settled?: boolean } = {}): CrossPillarPublicationSnapshot {
  return {
    settled: over.settled ?? true,
    body: over.body ?? pillar('rated', 50),
    planet: over.planet ?? pillar('rated', 40),
    claims: over.claims ?? pillar('rated', 30),
    transparency: over.transparency ?? pillar('rated', 20),
    overall: over.overall ?? pillar('rated', 60),
  } as CrossPillarPublicationSnapshot;
}

function item(
  barcode: string,
  over: {
    name?: string;
    brand?: string;
    addedAt?: number;
    shoppingChecked?: boolean;
    listIds?: string[];
    product?: Partial<ProductWithTrustScore>;
  } = {}
): FavoriteItem {
  const base = storedToFavoriteItem({
    barcode,
    productName: over.name ?? `Product ${barcode}`,
    brand: over.brand,
    addedAt: over.addedAt ?? 1,
    listIds: over.listIds,
    shoppingChecked: over.shoppingChecked,
  });
  return {
    ...base,
    product: {
      ...base.product,
      ...(over.product || {}),
      barcode,
      product_name: over.name ?? base.product.product_name,
      brands: over.brand ?? base.product.brands,
    },
  };
}

describe('favourites publication display and sort values', () => {
  it('shows rated published score and never invents NR from missing publication', () => {
    expect(favouritesOverallAssessmentDisplay(item('1', { product: { _publication: snap() } }).product)).toEqual({
      kind: 'rated',
      score: 60,
      label: 'Rveel Score 60/100',
    });
    expect(favouritesOverallAssessmentDisplay(item('2').product)).toEqual({
      kind: 'unavailable',
      score: null,
      label: 'Assessment unavailable',
    });
    expect(
      favouritesOverallAssessmentDisplay(
        item('3', { product: { _publication: snap({ overall: pillar('nr', null) }) } }).product
      )
    ).toEqual({ kind: 'nr', score: null, label: 'Not Rated' });
    expect(
      favouritesOverallAssessmentDisplay(
        item('4', { product: { _publication: snap({ overall: pillar('checking', null) }) } }).product
      )
    ).toEqual({ kind: 'checking', score: null, label: 'Checking' });
  });

  it('treats published zero as a valid rated score', () => {
    const product = item('z', {
      product: { _publication: snap({ overall: pillar('rated', 0) }) },
    }).product;
    expect(favouritesPublishedOverallSortValue(product)).toBe(0);
    expect(favouritesOverallAssessmentDisplay(product).label).toBe('Rveel Score 0/100');
  });

  it('requires explicit settled before overall sort consumes a rated publishedScore', () => {
    const unsettledRated = item('u', {
      product: {
        _publication: snap({
          settled: false,
          overall: pillar('rated', 77),
        }),
      },
    }).product;
    expect(favouritesPublishedOverallSortValue(unsettledRated)).toBeNull();

    const settledRated = item('s', {
      product: {
        _publication: snap({
          settled: true,
          overall: pillar('rated', 77),
        }),
      },
    }).product;
    expect(favouritesPublishedOverallSortValue(settledRated)).toBe(77);

    const settledZero = item('z0', {
      product: {
        _publication: snap({
          settled: true,
          overall: pillar('rated', 0),
        }),
      },
    }).product;
    expect(favouritesPublishedOverallSortValue(settledZero)).toBe(0);
  });

  it('never falls back to trust_score or legacy trustScore', () => {
    const product = {
      barcode: 'x',
      trust_score: 99,
      trust_score_breakdown: { overall: 99 },
    } as ProductWithTrustScore;
    expect(favouritesPublishedOverallSortValue(product)).toBeNull();
    expect(favouritesOverallAssessmentDisplay(product).kind).toBe('unavailable');
    expect(favouritesPublishedPillarSortValue(product, 'body')).toBeNull();
  });

  it('requires settled Rated for pillar publishedScore', () => {
    const rated = item('p', {
      product: { _publication: snap({ body: pillar('rated', 12), settled: true }) },
    }).product;
    expect(favouritesPublishedPillarSortValue(rated, 'body')).toBe(12);
    const unsettled = item('q', {
      product: { _publication: snap({ body: pillar('rated', 12), settled: false }) },
    }).product;
    expect(favouritesPublishedPillarSortValue(unsettled, 'body')).toBeNull();
  });
});

describe('favourites advanced sorting', () => {
  const rated = (barcode: string, score: number, name = barcode) =>
    item(barcode, {
      name,
      addedAt: Number(barcode),
      product: { _publication: snap({ overall: pillar('rated', score) }) },
    });

  it('sorts overall highest/lowest with missing last and barcode ties', () => {
    const rows = [
      rated('941', 60, 'A'),
      item('940', { name: 'Missing' }),
      rated('942', 0, 'Zero'),
      rated('943', 80, 'High'),
      rated('944', 60, 'B'),
    ];
    expect(sortFavouritesByConfig(rows, { metric: 'overall_score', direction: 'desc' }).map((r) => r.barcode)).toEqual([
      '943',
      '941',
      '944',
      '942',
      '940',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'overall_score', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      '942',
      '941',
      '944',
      '943',
      '940',
    ]);
  });

  it('keeps NR, Checking, unsettled rated and missing publications unranked (sorted last)', () => {
    const rows = [
      rated('100', 50, 'Same'),
      item('200', {
        name: 'Same',
        product: { _publication: snap({ settled: false, overall: pillar('rated', 99) }) },
      }),
      item('300', {
        name: 'Same',
        product: { _publication: snap({ overall: pillar('nr', null) }) },
      }),
      item('400', {
        name: 'Same',
        product: { _publication: snap({ overall: pillar('checking', null) }) },
      }),
      item('500', { name: 'Same' }),
    ];
    // Rated first; unranked cluster last with barcode tie-break (same name).
    expect(sortFavouritesByConfig(rows, { metric: 'overall_score', direction: 'desc' }).map((r) => r.barcode)).toEqual([
      '100',
      '200',
      '300',
      '400',
      '500',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'overall_score', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      '100',
      '200',
      '300',
      '400',
      '500',
    ]);
    expect(favouritesPublishedOverallSortValue(rows[1].product)).toBeNull();
    expect(favouritesPublishedOverallSortValue(rows[2].product)).toBeNull();
    expect(favouritesPublishedOverallSortValue(rows[3].product)).toBeNull();
    expect(favouritesPublishedOverallSortValue(rows[4].product)).toBeNull();
  });

  it('sorts every personal metric and shopping status', () => {
    const rows = [
      item('c', { name: 'Carrot', brand: 'Zed', addedAt: 3, listIds: [SHOPPING_LIST_ID], shoppingChecked: true }),
      item('a', { name: 'Apple', brand: 'Acme', addedAt: 1, listIds: [SHOPPING_LIST_ID], shoppingChecked: false }),
      item('b', { name: 'Banana', brand: 'Beta', addedAt: 2 }),
    ];
    expect(sortFavouritesByConfig(rows, { metric: 'recently_saved', direction: 'desc' }).map((r) => r.barcode)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'date_saved', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'product_name', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'brand', direction: 'desc' }).map((r) => r.barcode)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'shopping_status', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      'a',
      'c',
      'b',
    ]);
  });

  it('sorts Nutri-Score and NOVA with invalid grades ignored', () => {
    expect(parseNutriScoreGrade('A')).toBe('a');
    expect(parseNutriScoreGrade('unknown')).toBeNull();
    expect(parseNovaGroup(3)).toBe(3);
    expect(parseNovaGroup('9')).toBeNull();
    expect(parseEcoScoreGrade('e')).toBe('e');

    const rows = [
      item('1', { product: { nutriscore_grade: 'c', nova_group: 3 } }),
      item('2', { product: { nutriscore_grade: 'a', nova_group: 1 } }),
      item('3', { product: { nutriscore_grade: 'unknown' as any, nova_group: 9 as any } }),
      item('4', { product: { nutriscore_grade: 'e', nova_group: 4 } }),
    ];
    expect(nutriScoreSortValue(rows[2].product)).toBeNull();
    expect(novaSortValue(rows[2].product)).toBeNull();
    expect(sortFavouritesByConfig(rows, { metric: 'nutriscore', direction: 'asc' }).map((r) => r.barcode)).toEqual([
      '2',
      '1',
      '4',
      '3',
    ]);
    expect(sortFavouritesByConfig(rows, { metric: 'nova', direction: 'desc' }).map((r) => r.barcode)).toEqual([
      '4',
      '1',
      '2',
      '3',
    ]);
  });

  it('reports coverage and parses persisted sort preference', () => {
    const rows = [rated('1', 10), item('2')];
    expect(metricCoverage(rows, 'overall_score')).toEqual({ available: 1, total: 2 });
    expect(parseFavouritesSortConfig({ metric: 'nova', direction: 'desc' })).toEqual({
      metric: 'nova',
      direction: 'desc',
    });
    expect(parseFavouritesSortConfig(null)).toEqual(DEFAULT_FAVOURITES_SORT);
  });
});

describe('favourites display enrichment', () => {
  it('applies cache overlay for publication and image without fabricating photos', () => {
    const base = item('001234', { name: 'Legacy' });
    const overlay: FavouritesCacheOverlay = {
      barcode: '001234',
      imageUrl: 'https://cdn.example/legacy.jpg',
      publication: snap({ overall: pillar('rated', 44) }),
      nutriscore_grade: 'b',
      nova_group: 2,
    };
    const enriched = applyFavouritesOverlay(base, overlay);
    expect(enriched.imageUrl).toBe('https://cdn.example/legacy.jpg');
    expect(favouritesPublishedOverallSortValue(enriched.product)).toBe(44);
    expect(nutriScoreSortValue(enriched.product)).toBe(2);
    expect(imageEnrichmentPatches([base], new Map([['001234', overlay]]))).toEqual([
      { barcode: '001234', imageUrl: 'https://cdn.example/legacy.jpg' },
    ]);
    expect(applyFavouritesOverlay(base, { ...overlay, barcode: 'other' })).toEqual(base);
  });

  it('ignores invalid eco-score and does not treat missing as worst', () => {
    expect(ecoScoreSortValue({ ecoscore_grade: 'unknown' } as ProductWithTrustScore)).toBeNull();
    expect(ecoScoreSortValue({ ecoscore_grade: 'a' } as ProductWithTrustScore)).toBe(1);
  });
});

describe('favourites screen contract 2.1', () => {
  const read = (rel: string) =>
    require('fs').readFileSync(require('path').join(__dirname, '../../../..', rel), 'utf8');

  it('uses centred floating dialogs and publication-safe helpers', () => {
    const screen = read('app/favourites.tsx');
    const dialog = read('src/components/favourites/FavouritesFloatingDialog.tsx');
    expect(dialog).toContain("justifyContent: 'center'");
    expect(dialog).not.toContain("justifyContent: 'flex-end'");
    expect(screen).toContain('FavouritesFloatingDialog');
    expect(screen).toContain('favouritesOverallAssessmentDisplay');
    expect(screen).toContain('sortFavouritesByConfig');
    expect(screen).toContain("t('favorites.applySorting')");
    expect(screen).toContain("t('favorites.sortDialogTitle')");
    expect(screen).not.toMatch(/trust_score|trustScore/);
    expect(screen).not.toMatch(/initializeStore|useFocusEffect/);
    expect(screen).toContain("t('favorites.titleShort')");
    expect(read('src/favourites/favouritesPublication.ts')).toContain('Rveel Score');
  });

  it('keeps sort preference on a dedicated UI key', () => {
    const sort = read('src/favourites/favouritesSort.ts');
    expect(sort).toContain("@rveel_favourites_sort_ui_v1");
    expect(sort).not.toMatch(/useSettingsStore|@truescan_settings/);
  });
});
