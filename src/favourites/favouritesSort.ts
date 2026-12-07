/**
 * Favourites 2.1 advanced sort configuration (pure).
 * Missing metric values always sort last in both directions. Final tie-break: exact barcode.
 */

import type { ProductWithTrustScore } from '../types/product';
import {
  favouritesPublishedOverallSortValue,
  favouritesPublishedPillarSortValue,
  type FavouritesPillarKey,
} from './favouritesPublication';
import { SHOPPING_LIST_ID, type FavoriteItem } from './favouritesModel';

export const FAVOURITES_SORT_PREFERENCE_KEY = '@rveel_favourites_sort_ui_v1';

export type FavouritesSortMetric =
  | 'recently_saved'
  | 'date_saved'
  | 'product_name'
  | 'brand'
  | 'shopping_status'
  | 'overall_score'
  | 'body_pillar'
  | 'planet_pillar'
  | 'claims_pillar'
  | 'transparency_pillar'
  | 'nutriscore'
  | 'nova'
  | 'ecoscore';

export type FavouritesSortDirection = 'asc' | 'desc';

export type FavouritesSortConfig = {
  metric: FavouritesSortMetric;
  direction: FavouritesSortDirection;
};

export const DEFAULT_FAVOURITES_SORT: FavouritesSortConfig = {
  metric: 'recently_saved',
  direction: 'desc',
};

const GRADE_ORDER = { a: 1, b: 2, c: 3, d: 4, e: 5 } as const;
type LetterGrade = keyof typeof GRADE_ORDER;

export function parseNutriScoreGrade(value: unknown): LetterGrade | null {
  if (typeof value !== 'string') return null;
  const g = value.trim().toLowerCase();
  if (g === 'a' || g === 'b' || g === 'c' || g === 'd' || g === 'e') return g;
  return null;
}

export function parseNovaGroup(value: unknown): 1 | 2 | 3 | 4 | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 4) {
    return value as 1 | 2 | 3 | 4;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '1' || trimmed === '2' || trimmed === '3' || trimmed === '4') {
      return Number(trimmed) as 1 | 2 | 3 | 4;
    }
  }
  return null;
}

/** Catalogue Eco-Score letter only; never synthesised from Planet publication. */
export function parseEcoScoreGrade(value: unknown): LetterGrade | null {
  return parseNutriScoreGrade(value);
}

export function nutriScoreSortValue(product: ProductWithTrustScore | null | undefined): number | null {
  const grade = parseNutriScoreGrade(product?.nutriscore_grade);
  return grade ? GRADE_ORDER[grade] : null;
}

export function novaSortValue(product: ProductWithTrustScore | null | undefined): number | null {
  return parseNovaGroup(product?.nova_group ?? product?.nova_groups);
}

export function ecoScoreSortValue(product: ProductWithTrustScore | null | undefined): number | null {
  const grade = parseEcoScoreGrade(product?.ecoscore_grade);
  return grade ? GRADE_ORDER[grade] : null;
}

export function metricCoverage(
  items: FavoriteItem[],
  metric: FavouritesSortMetric
): { available: number; total: number } {
  const total = items.length;
  let available = 0;
  for (const item of items) {
    if (resolveSortableNumber(item, metric) !== null) available += 1;
  }
  return { available, total };
}

export function isScoreOrGradeMetric(metric: FavouritesSortMetric): boolean {
  return (
    metric === 'overall_score' ||
    metric === 'body_pillar' ||
    metric === 'planet_pillar' ||
    metric === 'claims_pillar' ||
    metric === 'transparency_pillar' ||
    metric === 'nutriscore' ||
    metric === 'nova' ||
    metric === 'ecoscore'
  );
}

function pillarForMetric(metric: FavouritesSortMetric): FavouritesPillarKey | null {
  switch (metric) {
    case 'body_pillar':
      return 'body';
    case 'planet_pillar':
      return 'planet';
    case 'claims_pillar':
      return 'claims';
    case 'transparency_pillar':
      return 'transparency';
    default:
      return null;
  }
}

function resolveSortableNumber(item: FavoriteItem, metric: FavouritesSortMetric): number | null {
  switch (metric) {
    case 'recently_saved':
    case 'date_saved':
      return Number.isFinite(item.addedAt) ? item.addedAt : null;
    case 'shopping_status': {
      const inShopping = item.listIds.includes(SHOPPING_LIST_ID) || item.shoppingChecked;
      if (!inShopping) return null;
      return item.shoppingChecked ? 1 : 0;
    }
    case 'overall_score':
      return favouritesPublishedOverallSortValue(item.product);
    case 'body_pillar':
    case 'planet_pillar':
    case 'claims_pillar':
    case 'transparency_pillar': {
      const pillar = pillarForMetric(metric);
      return pillar ? favouritesPublishedPillarSortValue(item.product, pillar) : null;
    }
    case 'nutriscore':
      return nutriScoreSortValue(item.product);
    case 'nova':
      return novaSortValue(item.product);
    case 'ecoscore':
      return ecoScoreSortValue(item.product);
    case 'product_name':
    case 'brand':
      return null;
    default:
      return null;
  }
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

function compareNullableNumber(
  a: number | null,
  b: number | null,
  direction: FavouritesSortDirection
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (a === b) return 0;
  return direction === 'asc' ? a - b : b - a;
}

function barcodeTie(a: FavoriteItem, b: FavoriteItem): number {
  if (a.barcode < b.barcode) return -1;
  if (a.barcode > b.barcode) return 1;
  return 0;
}

export function parseFavouritesSortConfig(raw: unknown): FavouritesSortConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_FAVOURITES_SORT };
  const metric = (raw as { metric?: unknown }).metric;
  const direction = (raw as { direction?: unknown }).direction;
  if (typeof metric !== 'string' || !isKnownMetric(metric)) return { ...DEFAULT_FAVOURITES_SORT };
  const dir: FavouritesSortDirection = direction === 'asc' || direction === 'desc' ? direction : defaultDirection(metric);
  return { metric, direction: dir };
}

function isKnownMetric(value: string): value is FavouritesSortMetric {
  return (
    value === 'recently_saved' ||
    value === 'date_saved' ||
    value === 'product_name' ||
    value === 'brand' ||
    value === 'shopping_status' ||
    value === 'overall_score' ||
    value === 'body_pillar' ||
    value === 'planet_pillar' ||
    value === 'claims_pillar' ||
    value === 'transparency_pillar' ||
    value === 'nutriscore' ||
    value === 'nova' ||
    value === 'ecoscore'
  );
}

export function defaultDirection(metric: FavouritesSortMetric): FavouritesSortDirection {
  switch (metric) {
    case 'recently_saved':
      return 'desc';
    case 'date_saved':
      return 'asc';
    case 'product_name':
    case 'brand':
    case 'nutriscore':
    case 'nova':
    case 'ecoscore':
      return 'asc';
    case 'shopping_status':
      return 'asc'; // unchecked (0) first
    case 'overall_score':
    case 'body_pillar':
    case 'planet_pillar':
    case 'claims_pillar':
    case 'transparency_pillar':
      return 'desc'; // highest first
    default:
      return 'desc';
  }
}

/** Stable advanced sort. Missing metric values always last. */
export function sortFavouritesByConfig(items: FavoriteItem[], config: FavouritesSortConfig): FavoriteItem[] {
  const { metric, direction } = config;
  const copy = [...items];
  copy.sort((a, b) => {
    if (metric === 'product_name') {
      const byName = compareText(a.product?.product_name || '', b.product?.product_name || '');
      const ordered = direction === 'asc' ? byName : -byName;
      if (ordered !== 0) {
        // Empty names still last regardless of direction.
        const aEmpty = !(a.product?.product_name || '').trim();
        const bEmpty = !(b.product?.product_name || '').trim();
        if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
        return ordered;
      }
      const byBrand = compareText(a.brand || a.product?.brands || '', b.brand || b.product?.brands || '');
      if (byBrand !== 0) return byBrand;
      return barcodeTie(a, b);
    }

    if (metric === 'brand') {
      const byBrand = compareText(a.brand || a.product?.brands || '', b.brand || b.product?.brands || '');
      const ordered = direction === 'asc' ? byBrand : -byBrand;
      if (ordered !== 0) {
        const aEmpty = !(a.brand || a.product?.brands || '').trim();
        const bEmpty = !(b.brand || b.product?.brands || '').trim();
        if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
        return ordered;
      }
      const byName = compareText(a.product?.product_name || '', b.product?.product_name || '');
      if (byName !== 0) return byName;
      return barcodeTie(a, b);
    }

    const left = resolveSortableNumber(a, metric);
    const right = resolveSortableNumber(b, metric);
    const primary = compareNullableNumber(left, right, direction);
    if (primary !== 0) return primary;

    const byName = compareText(a.product?.product_name || '', b.product?.product_name || '');
    if (byName !== 0) return byName;
    const byBrand = compareText(a.brand || a.product?.brands || '', b.brand || b.product?.brands || '');
    if (byBrand !== 0) return byBrand;
    return barcodeTie(a, b);
  });
  return copy;
}
