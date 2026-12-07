/**
 * Read-only on-device enrichment for Favs display/sort.
 *
 * Uses existing local product cache only (no network). Publication is merged
 * in memory and must never be written as an authoritative favourites field.
 * Image URLs may be persisted as display metadata when the exact barcode matches.
 */

import { getCachedProduct } from '../services/cacheService';
import type { ProductWithTrustScore } from '../types/product';
import type { CrossPillarPublicationSnapshot } from '../lib/rateability/types';
import { isRemoteImageUrl, pickFavouriteImageUrl, type FavoriteItem } from './favouritesModel';
import { withInMemoryPublication } from './favouritesPublication';

export type FavouritesCacheOverlay = {
  barcode: string;
  imageUrl: string | null;
  publication: CrossPillarPublicationSnapshot | null;
  nutriscore_grade?: ProductWithTrustScore['nutriscore_grade'];
  nova_group?: ProductWithTrustScore['nova_group'];
  ecoscore_grade?: ProductWithTrustScore['ecoscore_grade'];
};

function publicationFromCached(product: ProductWithTrustScore | null): CrossPillarPublicationSnapshot | null {
  const pub = product?._publication;
  if (!pub || pub.settled !== true) return null;
  return pub;
}

export async function loadFavouritesCacheOverlay(barcode: string): Promise<FavouritesCacheOverlay | null> {
  if (!barcode) return null;
  try {
    const cached = (await getCachedProduct(barcode, false)) as ProductWithTrustScore | null;
    if (!cached) return null;
    // Exact packaging-level identity — reject mismatched barcode keys.
    if (typeof cached.barcode === 'string' && cached.barcode !== barcode) return null;
    return {
      barcode,
      imageUrl: pickFavouriteImageUrl(cached),
      publication: publicationFromCached(cached),
      nutriscore_grade: cached.nutriscore_grade,
      nova_group: cached.nova_group,
      ecoscore_grade: cached.ecoscore_grade,
    };
  } catch {
    return null;
  }
}

export async function loadFavouritesCacheOverlays(
  barcodes: string[]
): Promise<Map<string, FavouritesCacheOverlay>> {
  const map = new Map<string, FavouritesCacheOverlay>();
  const unique = Array.from(new Set(barcodes.filter(Boolean)));
  await Promise.all(
    unique.map(async (barcode) => {
      const overlay = await loadFavouritesCacheOverlay(barcode);
      if (overlay) map.set(barcode, overlay);
    })
  );
  return map;
}

/** Apply in-memory overlay for sort/display. Does not mutate storage. */
export function applyFavouritesOverlay(
  item: FavoriteItem,
  overlay: FavouritesCacheOverlay | undefined
): FavoriteItem {
  if (!overlay || overlay.barcode !== item.barcode) return item;

  let product: ProductWithTrustScore = { ...item.product };
  if (overlay.nutriscore_grade && !product.nutriscore_grade) {
    product = { ...product, nutriscore_grade: overlay.nutriscore_grade };
  }
  if (overlay.nova_group && !product.nova_group) {
    product = { ...product, nova_group: overlay.nova_group };
  }
  if (overlay.ecoscore_grade && !product.ecoscore_grade) {
    product = { ...product, ecoscore_grade: overlay.ecoscore_grade };
  }
  product = withInMemoryPublication(product, overlay.publication);

  const imageUrl =
    item.imageUrl && isRemoteImageUrl(item.imageUrl)
      ? item.imageUrl
      : overlay.imageUrl && isRemoteImageUrl(overlay.imageUrl)
        ? overlay.imageUrl
        : item.imageUrl;

  return { ...item, product, imageUrl };
}

export function imageEnrichmentPatches(
  items: FavoriteItem[],
  overlays: Map<string, FavouritesCacheOverlay>
): Array<{ barcode: string; imageUrl: string }> {
  const patches: Array<{ barcode: string; imageUrl: string }> = [];
  for (const item of items) {
    if (item.imageUrl && isRemoteImageUrl(item.imageUrl)) continue;
    const overlay = overlays.get(item.barcode);
    if (!overlay?.imageUrl || !isRemoteImageUrl(overlay.imageUrl)) continue;
    patches.push({ barcode: item.barcode, imageUrl: overlay.imageUrl });
  }
  return patches;
}
