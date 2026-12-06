import { fetchSafeProductImageDataUri, renderShareOgPng } from '../lib/shareOgRaster';
import { buildShareOgImageSvg } from '../lib/shareOgImageSvg';
import fs from 'fs';
import path from 'path';

async function main() {
  const url = 'https://images.openfoodfacts.org/images/products/941/473/220/8565/front_en.23.400.jpg';
  const data = await fetchSafeProductImageDataUri(url);
  console.log('dataUri', data ? `${data.slice(0, 48)}… len=${data.length}` : null);
  const svg = buildShareOgImageSvg({
    barcode: '9414732208565',
    productName: "Barker's jam",
    brand: 'ANATHOTH FARM',
    productImageUrl: data,
    ctx: 'packetClaims',
  });
  console.log('svg has data image', svg.includes('data:image'));
  console.log('svg image tag snippet', svg.match(/<image[^/]*\/>/)?.[0]?.slice(0, 120));
  const r = await renderShareOgPng({
    barcode: '9414732208565',
    productName: "Barker's THREE BERRY jam",
    brand: 'ANATHOTH FARM',
    productImageUrl: url,
    ctx: 'packetClaims',
  });
  const out = path.resolve(__dirname, '../../../docs/uat/share2/evidence/sh14-og-barkers.png');
  fs.writeFileSync(out, r.bytes);
  console.log('wrote', out, r.bytes.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
