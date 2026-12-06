/**
 * Branded public OG/share preview image (SVG).
 * Route: /api/share-og-image?barcode=&ctx=
 */

import { VercelRequest, VercelResponse } from '@vercel/node';
import {
  SHARE_OG_HEIGHT,
  SHARE_OG_WIDTH,
  assertOgSvgPublicSafe,
  buildShareOgImageSvg,
} from '../lib/shareOgImageSvg';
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
      // Public contract: ignore any score fields even if a buggy payload includes them.
      void data.trust_score;
      productName = data.product_name || data.product_name_en || null;
      brand = data.brands ? String(data.brands).split(',')[0].trim() : null;
      productImageUrl = absoluteImageUrl(data.image_url) || null;
    }
  } catch (error) {
    console.error('[share-og-image] preview fetch failed', error);
  }

  const svg = buildShareOgImageSvg({
    barcode,
    productName,
    brand,
    productImageUrl,
    ctx,
  });
  assertOgSvgPublicSafe(svg);

  // Cache by barcode+ctx only — attribution params must not fork public visuals.
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
  res.setHeader('X-Rveel-Og-Width', String(SHARE_OG_WIDTH));
  res.setHeader('X-Rveel-Og-Height', String(SHARE_OG_HEIGHT));
  res.setHeader('X-Rveel-Publication', 'public_teaser_only');
  if (req.method === 'HEAD') return res.status(200).end();
  return res.status(200).send(svg);
}
