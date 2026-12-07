/**
 * Search filters.
 *
 * Every visible filter states exactly what it matches:
 *   - "Sold in" uses the catalogue's market list (countries_tags). It is not origin or
 *     manufacture, and it does not confirm local store availability.
 *   - Nutri-Score and NOVA are the catalogue-listed values.
 *   - "Labelled …" filters match catalogue label tags only. Missing allergen data never
 *     qualifies a product, and lactose-free is not dairy-free.
 *   - Previously scanned / Favourites use the device's own lists.
 *
 * Dormant (not shown; documented integration points, fail closed):
 *   - allergen-free: no defensible definition from catalogue data, so it never matches.
 *   - verified certification: matches only governed certification identity, which
 *     catalogue search rows do not carry.
 *   - published Rveel Score range: published state is not indexed for catalogue search.
 *   - Green-Score / legacy Eco-Score and "Local": retired display / no verified definition.
 */

import type { Product, ProductWithTrustScore } from '../types/product';
import type { CatalogueAttributes, CatalogueTagFilter, SearchCandidate } from '../search/searchTypes';
import { listPublishedOverallScore } from './listPublishedScore';

export type NutriscoreGrade = 'a' | 'b' | 'c' | 'd' | 'e';
export type NovaMax = 1 | 2 | 3 | 4;

export const SEARCH_MARKETS = [
  { id: 'new-zealand', tag: 'en:new-zealand' },
  { id: 'australia', tag: 'en:australia' },
  { id: 'united-kingdom', tag: 'en:united-kingdom' },
  { id: 'united-states', tag: 'en:united-states' },
  { id: 'canada', tag: 'en:canada' },
  { id: 'ireland', tag: 'en:ireland' },
] as const;
export type SearchMarketId = (typeof SEARCH_MARKETS)[number]['id'];

export type LabelFilterId = 'organic' | 'vegan' | 'glutenFree' | 'dairyFree' | 'palmOilFree';

/**
 * Catalogue label tags accepted for each "Labelled …" filter. Open Food Facts stores
 * synonyms under one canonical tag (gluten-free → en:no-gluten, palm-oil-free →
 * en:no-palm-oil) and adds parent labels (EU organic → en:organic).
 * The first tag is the one sent to the catalogue.
 */
export const LABEL_FILTER_TAGS: Record<LabelFilterId, readonly string[]> = {
  organic: ['en:organic'],
  vegan: ['en:vegan'],
  glutenFree: ['en:no-gluten', 'en:gluten-free'],
  dairyFree: ['en:no-milk', 'en:dairy-free', 'en:no-dairy'],
  palmOilFree: ['en:no-palm-oil', 'en:palm-oil-free'],
};

export const LABEL_FILTER_ORDER: LabelFilterId[] = ['organic', 'vegan', 'glutenFree', 'dairyFree', 'palmOilFree'];

export interface SearchFilters {
  market: SearchMarketId | null;
  nutriscoreGrade: NutriscoreGrade | null;
  novaMax: NovaMax | null;
  labels: LabelFilterId[];
  previouslyScannedOnly: boolean;
  favoritesOnly: boolean;
}

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  market: null,
  nutriscoreGrade: null,
  novaMax: null,
  labels: [],
  previouslyScannedOnly: false,
  favoritesOnly: false,
};

export interface SearchFilterContext {
  scannedBarcodes: Set<string>;
  favoriteBarcodes: Set<string>;
}

export function activeSearchFilterCount(filters: SearchFilters): number {
  return (
    (filters.market ? 1 : 0) +
    (filters.nutriscoreGrade ? 1 : 0) +
    (filters.novaMax ? 1 : 0) +
    filters.labels.length +
    (filters.previouslyScannedOnly ? 1 : 0) +
    (filters.favoritesOnly ? 1 : 0)
  );
}

export function hasActiveSearchFilters(filters: SearchFilters): boolean {
  return activeSearchFilterCount(filters) > 0;
}

export function searchFiltersEqual(a: SearchFilters, b: SearchFilters): boolean {
  return (
    a.market === b.market &&
    a.nutriscoreGrade === b.nutriscoreGrade &&
    a.novaMax === b.novaMax &&
    a.previouslyScannedOnly === b.previouslyScannedOnly &&
    a.favoritesOnly === b.favoritesOnly &&
    [...a.labels].sort().join(',') === [...b.labels].sort().join(',')
  );
}

/** Filters the catalogue can apply itself, so its match count covers them. */
export function catalogueTagFilters(filters: SearchFilters): CatalogueTagFilter[] {
  const tags: CatalogueTagFilter[] = [];
  const market = SEARCH_MARKETS.find((m) => m.id === filters.market);
  if (market) tags.push({ tagType: 'countries', tag: market.tag });
  for (const id of LABEL_FILTER_ORDER) {
    if (filters.labels.includes(id)) tags.push({ tagType: 'labels', tag: LABEL_FILTER_TAGS[id][0] });
  }
  if (filters.nutriscoreGrade) tags.push({ tagType: 'nutrition_grades', tag: filters.nutriscoreGrade });
  return tags;
}

/** Filters applied only to results already loaded (the catalogue count does not reflect them). */
export function hasLoadedOnlyFilters(filters: SearchFilters): boolean {
  return filters.novaMax !== null || filters.previouslyScannedOnly || filters.favoritesOnly;
}

export function hasLabelTag(catalogue: CatalogueAttributes | null, id: LabelFilterId): boolean {
  if (!catalogue) return false;
  const accepted = LABEL_FILTER_TAGS[id];
  return catalogue.labelsTags.some((t) => accepted.includes(t));
}

export function isListedInMarket(catalogue: CatalogueAttributes | null, market: SearchMarketId): boolean {
  const tag = SEARCH_MARKETS.find((m) => m.id === market)?.tag;
  return !!catalogue && !!tag && catalogue.countriesTags.includes(tag);
}

/**
 * Apply filters to Search rows. Catalogue attributes are required for catalogue
 * filters: a row without them (for example a device-only row) does not match.
 */
export function applySearchFilters(
  results: SearchCandidate[],
  filters: SearchFilters,
  ctx: SearchFilterContext
): SearchCandidate[] {
  return results.filter((item) => {
    if (filters.previouslyScannedOnly && !(item.inHistory || ctx.scannedBarcodes.has(item.barcode))) return false;
    if (filters.favoritesOnly && !(item.isFavourite || ctx.favoriteBarcodes.has(item.barcode))) return false;

    const c = item.catalogue;
    if (filters.market && !isListedInMarket(c, filters.market)) return false;
    if (filters.nutriscoreGrade && c?.nutriscoreGrade !== filters.nutriscoreGrade) return false;
    if (filters.novaMax !== null && (c?.novaGroup == null || c.novaGroup > filters.novaMax)) return false;
    for (const id of filters.labels) {
      if (!hasLabelTag(c, id)) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------------------
// Dormant integration points (not mounted in the consumer filter UI)
// ---------------------------------------------------------------------------

/**
 * Allergen-free cannot be established from catalogue data: an empty or missing allergen
 * list means "not recorded", not "none present". Always false until a defensible,
 * evidence-backed definition is approved.
 */
export function matchesAllergenFree(_product: Pick<Product, 'allergens_tags'> | null | undefined): boolean {
  return false;
}

/** Verified certification identity only (governed field); catalogue label tags never qualify. */
export function matchesVerifiedCertification(
  product: Pick<ProductWithTrustScore, 'rveelGovernedCertifications'> | null | undefined,
  certificationId: string
): boolean {
  if (!product || !certificationId) return false;
  return (product.rveelGovernedCertifications ?? []).includes(certificationId);
}

export interface PublishedScoreRange {
  min: number | null;
  max: number | null;
}

/** Clamp to 0–100 and swap a reversed range. */
export function normalizePublishedScoreRange(range: PublishedScoreRange): PublishedScoreRange {
  const clamp = (v: number | null) => (v === null || !Number.isFinite(v) ? null : Math.min(100, Math.max(0, Math.round(v))));
  const min = clamp(range.min);
  const max = clamp(range.max);
  if (min !== null && max !== null && min > max) return { min: max, max: min };
  return { min, max };
}

/** Settled published Overall only. NR, Checking and missing publication never match. */
export function matchesPublishedScoreRange(
  product: Product | ProductWithTrustScore | null | undefined,
  range: PublishedScoreRange
): boolean {
  const published = listPublishedOverallScore(product);
  if (published === null) return false;
  const { min, max } = normalizePublishedScoreRange(range);
  if (min !== null && published < min) return false;
  if (max !== null && published > max) return false;
  return true;
}
