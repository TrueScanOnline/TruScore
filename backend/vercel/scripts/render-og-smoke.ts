import fs from 'fs';
import path from 'path';
import { renderShareOgPng } from '../lib/shareOgRaster';

async function run(
  barcode: string,
  name: string,
  brand: string | null,
  image: string | null,
  ctx: string,
  outRel: string
) {
  const r = await renderShareOgPng({
    barcode,
    productName: name,
    brand,
    productImageUrl: image,
    ctx,
  });
  const out = path.resolve(__dirname, outRel);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, r.bytes);
  console.log(JSON.stringify({ out, bytes: r.bytes.length, mime: r.mime, w: r.width, h: r.height }));
}

async function main() {
  await run(
    '9414732208565',
    "Barker's THREE BERRY jam",
    'ANATHOTH FARM',
    'https://images.openfoodfacts.org/images/products/941/473/220/8565/front_en.23.400.jpg',
    'packetClaims',
    '../../../docs/uat/share2/evidence/sh14-og-barkers.png'
  );
  await run(
    '9414997006678',
    'SOUR CREAM',
    'TATUA',
    null,
    'packetClaims',
    '../../../docs/uat/share2/evidence/sh14-og-sourcream.png'
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
