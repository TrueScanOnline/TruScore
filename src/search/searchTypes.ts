/**
 * Search candidate and outcome contracts. Search rows are a lightweight catalogue
 * preview, not a governed product: they never carry internal score inputs, and the
 * only score they may hold is a settled published Overall from `listPublishedOverallScore`.
 */

export type SearchIdentitySource = 'openfoodfacts' | 'usda_branded' | 'history' | 'favourites';

/** Catalogue-listed attributes used by filters. Unverified source data. */
export interface CatalogueAttributes {
  /** Countries where the catalogue lists the product as sold (market, not origin). */
  countriesTags: string[];
  labelsTags: string[];
  /** `null` when the source gave no allergen field at all. An empty list is still not "allergen-free". */
  allergensTags: string[] | null;
  novaGroup: number | null;
  nutriscoreGrade: string | null;
  productType: string | null;
}

export interface SearchCandidate {
  /** Canonical identity key (`canonicalBarcodeKey`). */
  key: string;
  /** Exact barcode as given by the identity source. Used for navigation. */
  barcode: string;
  name: string | null;
  brand: string | null;
  imageUrl: string | null;
  /** Source that supplied name, brand and image together. Never a blend of sources. */
  source: SearchIdentitySource;
  inHistory: boolean;
  historyTimestamp: number | null;
  isFavourite: boolean;
  catalogue: CatalogueAttributes | null;
  /** Settled published Overall only; null for NR, Checking, missing or unknown. */
  publishedScore: number | null;
}

export type ProviderStatus =
  | 'ok'
  | 'no_matches'
  | 'offline'
  | 'timeout'
  | 'rate_limited'
  | 'unavailable'
  | 'disabled'
  | 'cancelled';

export interface ProviderReport {
  id: string;
  status: ProviderStatus;
  count: number;
  totalCount: number | null;
}

export type CatalogueOutcomeStatus =
  | 'ok'
  | 'partial'
  | 'no_matches'
  | 'offline'
  | 'timeout'
  | 'rate_limited'
  | 'unavailable'
  | 'cancelled';

export interface CatalogueSearchOutcome {
  status: CatalogueOutcomeStatus;
  candidates: SearchCandidate[];
  providers: ProviderReport[];
  /** Source-supplied match count for the active provider query, when defensible. */
  totalCount: number | null;
  page: number;
  pageSize: number;
  hasMore: boolean;
  retryAfterMs: number | null;
  fromCache: boolean;
}

export type BarcodeLookupStatus = 'found' | 'unknown' | 'offline' | 'timeout' | 'rate_limited' | 'unavailable' | 'cancelled';

export interface BarcodeLookupOutcome {
  status: BarcodeLookupStatus;
  candidate: SearchCandidate | null;
  retryAfterMs: number | null;
}

/** Structured catalogue tag filter applied by the provider (Open Food Facts tag types). */
export interface CatalogueTagFilter {
  tagType: 'countries' | 'labels' | 'nutrition_grades';
  tag: string;
}
