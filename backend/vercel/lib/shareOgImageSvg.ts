/**
 * SHARE 2.0 SH-08 — branded public Open Graph preview (SVG).
 * Public contract: NO scores, bands, pillar numbers or protected readings.
 */

import { escapeHtmlAttr, escapeHtmlText, normalizeShareContext } from './shareLandingMeta';

export const SHARE_OG_WIDTH = 1200;
export const SHARE_OG_HEIGHT = 630;

function contextLabel(ctx?: string): string {
  switch (ctx) {
    case 'packetClaims':
      return 'Packet claims';
    case 'nutrition':
      return 'Nutrition';
    case 'ingredients':
      return 'Ingredients';
    case 'countryOfManufacture':
      return 'Origins';
    case 'highlights':
      return 'Highlights';
    case 'processing':
      return 'Processing';
    case 'additives':
    case 'additive':
      return 'Additives';
    case 'recall':
      return 'Recall notice';
    case 'certifications':
      return 'Certifications';
    case 'truScore':
    case 'negativeTruScore':
    case 'productInfo':
    default:
      return 'Shared product';
  }
}

function truncate(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

export function buildShareOgImageSvg(input: {
  barcode: string;
  productName?: string | null;
  brand?: string | null;
  productImageUrl?: string | null;
  ctx?: string;
}): string {
  const ctx = normalizeShareContext(input.ctx);
  const productName = truncate(input.productName?.trim() || 'Shared product', 48);
  const brand = truncate(input.brand?.trim() || '', 36);
  const context = contextLabel(ctx);
  const barcode = escapeHtmlText(input.barcode);
  const nameEsc = escapeHtmlText(productName);
  const brandEsc = brand ? escapeHtmlText(brand) : '';
  const contextEsc = escapeHtmlText(context);
  const img = input.productImageUrl?.trim();
  // Only allow https or already-sanitised data URIs (never arbitrary schemes).
  const imgSafe =
    img && (/^https:\/\//i.test(img) || /^data:image\/(png|jpe?g|webp);base64,/i.test(img))
      ? escapeHtmlAttr(img)
      : '';

  const font = 'Inter, Outfit, sans-serif';
  const photoBlock = imgSafe
    ? `<image href="${imgSafe}" x="72" y="168" width="320" height="320" preserveAspectRatio="xMidYMid meet" />`
    : `<rect x="72" y="168" width="320" height="320" rx="28" fill="#D7EDE6"/>
       <circle cx="232" cy="300" r="54" fill="#10957E"/>
       <text x="232" y="314" text-anchor="middle" font-family="${font}" font-size="36" font-weight="700" fill="#FFFFFF">R</text>
       <text x="232" y="390" text-anchor="middle" font-family="${font}" font-size="22" fill="#5F7F74">Rveel</text>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_OG_WIDTH}" height="${SHARE_OG_HEIGHT}" viewBox="0 0 ${SHARE_OG_WIDTH} ${SHARE_OG_HEIGHT}" role="img" aria-label="Rveel share preview">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0E3B32"/>
      <stop offset="55%" stop-color="#10957E"/>
      <stop offset="100%" stop-color="#1BB39A"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="40" y="40" width="1120" height="550" rx="36" fill="#F4FBF8"/>
  <rect x="40" y="40" width="1120" height="88" rx="36" fill="#10957E"/>
  <rect x="40" y="92" width="1120" height="36" fill="#10957E"/>
  <text x="72" y="98" font-family="${font}" font-size="36" font-weight="700" fill="#FFFFFF">Rveel</text>
  <text x="1128" y="98" text-anchor="end" font-family="${font}" font-size="28" font-weight="700" fill="#E7FFF8">${contextEsc}</text>
  <rect x="72" y="168" width="320" height="320" rx="28" fill="#E1ECE8"/>
  ${photoBlock}
  <text x="440" y="230" font-family="${font}" font-size="26" font-weight="700" fill="#10957E">${contextEsc}</text>
  ${brandEsc ? `<text x="440" y="280" font-family="${font}" font-size="28" fill="#5F7F74">${brandEsc}</text>` : ''}
  <text x="440" y="${brandEsc ? 340 : 300}" font-family="${font}" font-size="44" font-weight="700" fill="#10241F">${nameEsc}</text>
  <text x="440" y="420" font-family="${font}" font-size="24" fill="#5F7F74">Barcode ${barcode}</text>
  <rect x="440" y="460" width="620" height="64" rx="18" fill="#10957E"/>
  <text x="750" y="502" text-anchor="middle" font-family="${font}" font-size="28" font-weight="700" fill="#FFFFFF">Explore this product in Rveel</text>
  <text x="72" y="560" font-family="${font}" font-size="18" fill="#6A8F84">Teaser only — scores stay in the app. Information may change.</text>
</svg>`;
}

/** Hard fail if SVG accidentally includes score publication patterns. */
export function assertOgSvgPublicSafe(svg: string): void {
  if (/\d+\s*\/\s*100/.test(svg) || /\d+\s*\/\s*25/.test(svg)) {
    throw new Error('OG SVG must not publish score fractions');
  }
  if (/\b(Excellent|Good|Fair|Poor)\b/.test(svg)) {
    throw new Error('OG SVG must not publish score bands');
  }
}
