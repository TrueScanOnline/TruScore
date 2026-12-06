/**
 * Branded public OG/share preview image (JPEG raster).
 * Route: /api/share-og-image?barcode=&ctx=
 * SVG is an internal render source only — public response is image/jpeg.
 */

import { VercelRequest, VercelResponse } from '@vercel/node';
import { SHARE_OG_HEIGHT, SHARE_OG_WIDTH } from '../lib/shareOgImageSvg';
import { renderShareOgJpeg } from '../lib/shareOgRaster';
import { absoluteImageUrl, normalizeShareContext, pickQueryString } from '../lib/shareLandingMeta';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const barcodeRaw = req.query.barcode;
  const barcode = typeof barcodeRaw === 'string' ? barcodeRaw : Array.isArray(barcodeRaw) ? barcodeRaw[0] : '';
  if (!barcode || !/^\d{8,14}$/.test(barcode)) {
    return res.status(400).send('Invalid barcode');
  }

  const q = pickQueryString(req.query as Record<string, string | string[] | undefined>, ['ctx']);
  const ctx = normalizeShareContext(q.ctx);

  let productName: string | null = null;
  let brand: string | null = null;
  let productImageUrl: string | null = null;

  try {
    const host = typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
        ? req.headers.host
        : 'truscoreapi.vercel.app';
    const proto = typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto']
      : 'https';
    const origin = `${proto}://${host}`;
    const previewBase = process.env.PRODUCT_PREVIEW_BASE_URL || origin;
    const r = await fetch(
      `${previewBase.replace(/\/$/, '')}/api/product-preview?barcode=${encodeURIComponent(barcode)}`
    );
    if (r.ok) {
      const data = (await r.json()) as {
        product_name?: string;
        product_name_en?: string;
        brands?: string;
        image_url?: string;
        trust_score?: unknown;
      };
      void data.trust_score;
      productName = data.product_name || data.product_name_en || null;
      brand = data.brands ? String(data.brands).split(',')[0].trim() : null;
      productImageUrl = absoluteImageUrl(data.image_url) || null;
    }
  } catch (error) {
    console.error('[share-og-image] preview fetch failed', error);
  }

  try {
    const raster = await renderShareOgJpeg({
      barcode,
      productName,
      brand,
      productImageUrl,
      ctx,
    });

    res.setHeader('Content-Type', raster.mime);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
    res.setHeader('X-Rveel-Og-Width', String(raster.width));
    res.setHeader('X-Rveel-Og-Height', String(raster.height));
    res.setHeader('X-Rveel-Publication', 'public_teaser_only');
    res.setHeader('Content-Length', String(raster.bytes.length));
    if (req.method === 'HEAD') return res.status(200).end();
    return res.status(200).send(raster.bytes);
  } catch (error) {
    console.error('[share-og-image] raster failed', error);
    return res.status(500).json({ error: 'Preview image unavailable' });
  }
}

// Keep constants referenced for deploy-time clarity
void SHARE_OG_WIDTH;
void SHARE_OG_HEIGHT;
