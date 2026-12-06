/**
 * SHARE 2.0 closure — rasterise public OG SVG to JPEG bytes.
 */

import sharp from 'sharp';
import {
  SHARE_OG_HEIGHT,
  SHARE_OG_WIDTH,
  assertOgSvgPublicSafe,
  buildShareOgImageSvg,
} from './shareOgImageSvg';

const MAX_IMAGE_BYTES = 1_500_000;

export async function fetchSafeProductImageDataUri(url: string | null | undefined): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url.trim())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url.trim(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Rveel-OG/1.0' },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length === 0 || raw.length > MAX_IMAGE_BYTES) return null;
    // Re-encode via sharp to strip hostile payloads and normalise format.
    const png = await sharp(raw)
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer();
    if (png.length > MAX_IMAGE_BYTES) return null;
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderShareOgJpeg(input: {
  barcode: string;
  productName?: string | null;
  brand?: string | null;
  productImageUrl?: string | null;
  ctx?: string;
}): Promise<{ bytes: Buffer; width: number; height: number; mime: 'image/jpeg' }> {
  const embedded = await fetchSafeProductImageDataUri(input.productImageUrl);
  const svg = buildShareOgImageSvg({
    barcode: input.barcode,
    productName: input.productName,
    brand: input.brand,
    productImageUrl: embedded,
    ctx: input.ctx,
  });
  assertOgSvgPublicSafe(svg);

  const bytes = await sharp(Buffer.from(svg, 'utf8'))
    .resize(SHARE_OG_WIDTH, SHARE_OG_HEIGHT, { fit: 'fill' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  // Sanity: JPEG magic bytes
  if (bytes.length < 24 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('OG rasterisation did not produce JPEG bytes');
  }

  return {
    bytes,
    width: SHARE_OG_WIDTH,
    height: SHARE_OG_HEIGHT,
    mime: 'image/jpeg',
  };
}
