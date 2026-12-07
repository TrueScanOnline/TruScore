/**
 * Favourites publication / assessment display helpers.
 *
 * GREEN presentation consumption of the governed publication contract only.
 * Never reads trust_score, trust_score_breakdown, internalScore, or legacy trustScore
 * as a consumer score.
 */

import { listPublishedOverallScore } from '../utils/listPublishedScore';
import type { Product, ProductWithTrustScore } from '../types/product';
import type { CrossPillarPublicationSnapshot, PublicationStatus } from '../lib/rateability/types';

export type FavouritesPillarKey = 'body' | 'planet' | 'claims' | 'transparency';

export type FavouritesAssessmentKind = 'rated' | 'nr' | 'checking' | 'unavailable';

export type FavouritesAssessmentDisplay = {
  kind: FavouritesAssessmentKind;
  /** Finite published overall score when kind === 'rated'; never invented. */
  score: number | null;
  /** Second-line consumer label fragment after the barcode separator. */
  label: string;
};

const PILLAR_KEYS: FavouritesPillarKey[] = ['body', 'planet', 'claims', 'transparency'];

function publicationOf(
  product: Product | ProductWithTrustScore | null | undefined
): CrossPillarPublicationSnapshot | null {
  if (!product) return null;
  const pub = (product as ProductWithTrustScore)._publication;
  if (!pub || typeof pub !== 'object') return null;
  return pub;
}

function finitePublished(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Overall assessment for Favs cards. Fail closed when publication is missing
 * or not settled. Never infers NR from a missing score.
 */
export function favouritesOverallAssessmentDisplay(
  product: Product | ProductWithTrustScore | null | undefined
): FavouritesAssessmentDisplay {
  const pub = publicationOf(product);
  if (!pub || pub.settled !== true || !pub.overall) {
    return { kind: 'unavailable', score: null, label: 'Assessment unavailable' };
  }

  const status = pub.overall.publicationStatus as PublicationStatus | undefined;
  if (status === 'checking') {
    return { kind: 'checking', score: null, label: 'Checking' };
  }
  if (status === 'nr') {
    return { kind: 'nr', score: null, label: 'Not Rated' };
  }
  if (status === 'rated') {
    const score = finitePublished(pub.overall.publishedScore);
    if (score === null) {
      return { kind: 'unavailable', score: null, label: 'Assessment unavailable' };
    }
    return { kind: 'rated', score, label: `Rveel Score ${score}/100` };
  }
  return { kind: 'unavailable', score: null, label: 'Assessment unavailable' };
}

/**
 * Publication-safe overall sort value; null when not explicitly settled Rated.
 * Requires `_publication.settled === true` before consuming listPublishedOverallScore.
 */
export function favouritesPublishedOverallSortValue(
  product: Product | ProductWithTrustScore | null | undefined
): number | null {
  const pub = publicationOf(product);
  if (!pub || pub.settled !== true) return null;
  return listPublishedOverallScore(product);
}

/**
 * Shared fail-closed pillar helper for display/sort.
 * Reads only `product._publication.<pillar>.publishedScore` when settled Rated.
 */
export function favouritesPublishedPillarSortValue(
  product: Product | ProductWithTrustScore | null | undefined,
  pillar: FavouritesPillarKey
): number | null {
  const pub = publicationOf(product);
  if (!pub || pub.settled !== true) return null;
  const lane = pub[pillar];
  if (!lane || lane.publicationStatus !== 'rated') return null;
  return finitePublished(lane.publishedScore);
}

export function favouritesPillarCoverage(
  items: Array<{ product?: ProductWithTrustScore | null }>,
  pillar: FavouritesPillarKey
): { available: number; total: number } {
  const total = items.length;
  const available = items.reduce(
    (count, item) => (favouritesPublishedPillarSortValue(item.product, pillar) !== null ? count + 1 : count),
    0
  );
  return { available, total };
}

export function favouritesOverallCoverage(
  items: Array<{ product?: ProductWithTrustScore | null }>
): { available: number; total: number } {
  const total = items.length;
  const available = items.reduce(
    (count, item) => (favouritesPublishedOverallSortValue(item.product) !== null ? count + 1 : count),
    0
  );
  return { available, total };
}

export function isFavouritesPillarKey(value: string): value is FavouritesPillarKey {
  return (PILLAR_KEYS as string[]).includes(value);
}

/** Merge a settled publication snapshot onto a favourite product for in-memory display/sort only. */
export function withInMemoryPublication(
  product: ProductWithTrustScore,
  snapshot: CrossPillarPublicationSnapshot | null | undefined
): ProductWithTrustScore {
  if (!snapshot || snapshot.settled !== true) return product;
  if (product._publication?.settled === true) return product;
  return { ...product, _publication: snapshot };
}
