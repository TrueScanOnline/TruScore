/**
 * SHARE 2.0 / SH-14 — rasterise public OG SVG to PNG bytes (resvg-wasm).
 * Explicit font buffers are required on Vercel (no system Segoe/Arial).
 */

import { initWasm, Resvg } from '@resvg/resvg-wasm';
import * as path from 'path';
import {
  SHARE_OG_HEIGHT,
  SHARE_OG_WIDTH,
  assertOgSvgPublicSafe,
  buildShareOgImageSvg,
} from './shareOgImageSvg';

const MAX_IMAGE_BYTES = 1_500_000;

/** Bump when OG artwork changes so crawlers can refetch without new product URLs. */
export const SHARE_OG_ASSET_VERSION = 'sh14a';

let wasmReady: Promise<void> | null = null;
let fontBuffers: Uint8Array[] | null = null;

async function ensureWasm(): Promise<void> {
  if (!wasmReady) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const wasmPath = require.resolve('@resvg/resvg-wasm/index_bg.wasm');
    const buf = fs.readFileSync(wasmPath);
    wasmReady = initWasm(buf).then(() => undefined);
  }
  await wasmReady;
}

function loadFontBuffers(): Uint8Array[] {
  if (fontBuffers) return fontBuffers;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs') as typeof import('fs');
  const dir = path.join(__dirname, '..', 'fonts');
  const files = ['Inter-Regular.otf', 'Outfit-SemiBold.ttf'];
  const loaded: Uint8Array[] = [];
  for (const name of files) {
    const full = path.join(dir, name);
    if (!fs.existsSync(full)) {
      throw new Error(`OG font missing: ${name}`);
    }
    loaded.push(new Uint8Array(fs.readFileSync(full)));
  }
  if (loaded.length === 0) {
    throw new Error('No OG fonts available for resvg');
  }
  fontBuffers = loaded;
  return loaded;
}

export async function fetchSafeProductImageDataUri(url: string | null | undefined): Promise<string | null> {
  if (!url || !/^https:\/\//i.test(url.trim())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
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
    const mime = ct.startsWith('image/jpeg')
      ? 'image/jpeg'
      : ct.startsWith('image/webp')
        ? 'image/webp'
        : 'image/png';
    return `data:${mime};base64,${raw.toString('base64')}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function renderShareOgPng(input: {
  barcode: string;
  productName?: string | null;
  brand?: string | null;
  productImageUrl?: string | null;
  ctx?: string;
}): Promise<{ bytes: Buffer; width: number; height: number; mime: 'image/png' }> {
  await ensureWasm();
  const fonts = loadFontBuffers();
  const embedded = await fetchSafeProductImageDataUri(input.productImageUrl);
  const svg = buildShareOgImageSvg({
    barcode: input.barcode,
    productName: input.productName,
    brand: input.brand,
    productImageUrl: embedded,
    ctx: input.ctx,
  });
  assertOgSvgPublicSafe(svg);

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: SHARE_OG_WIDTH },
    font: {
      fontBuffers: fonts,
      defaultFontFamily: 'Inter',
      sansSerifFamily: 'Inter',
      defaultFontSize: 24,
    },
  });
  const rendered = resvg.render();
  const bytes = Buffer.from(rendered.asPng());

  // PNG magic: 89 50 4E 47
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
    throw new Error('OG rasterisation did not produce PNG bytes');
  }
  if (bytes.length > 1_200_000) {
    throw new Error('OG PNG too large for social preview');
  }

  // Pixel sanity: non-trivial non-white content (text/brand must paint something).
  const rgba = rendered.pixels;
  let coloured = 0;
  for (let i = 0; i < rgba.length; i += 16) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const a = rgba[i + 3];
    if (a > 200 && (r < 240 || g < 240 || b < 240)) coloured += 1;
  }
  if (coloured < 500) {
    throw new Error('OG PNG appears empty after rasterisation');
  }

  return {
    bytes,
    width: SHARE_OG_WIDTH,
    height: SHARE_OG_HEIGHT,
    mime: 'image/png',
  };
}

/** @deprecated alias kept for older tests during rename */
export async function renderShareOgJpeg(
  input: Parameters<typeof renderShareOgPng>[0]
): Promise<{ bytes: Buffer; width: number; height: number; mime: 'image/png' }> {
  return renderShareOgPng(input);
}
