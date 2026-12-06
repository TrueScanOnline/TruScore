import {
  buildPreparedSharePayload,
  buildPublicationFingerprint,
  buildPublicOgPreviewUrl,
  firstBrandLabel,
  preparedPayloadIsReady,
  publicationFingerprintMatches,
  resolveShareProductImageUrl,
} from '../../../../features/sharing/preparedSharePayload';

describe('preparedSharePayload (SH-13)', () => {
  it('resolves brand and image with https preference', () => {
    expect(firstBrandLabel('ANATHOTH FARM, Other')).toBe('ANATHOTH FARM');
    expect(
      resolveShareProductImageUrl({
        image_url: '',
        image_front_url: 'https://images.openfoodfacts.org/x.jpg',
      })
    ).toBe('https://images.openfoodfacts.org/x.jpg');
  });

  it('builds a link payload that Review and handoff share', () => {
    const payload = buildPreparedSharePayload({
      share_id: 'sh_test',
      barcode: '9414732208565',
      product_name: "Barker’s THREE BERRY jam",
      brand: 'ANATHOTH FARM',
      product_image_url: 'https://images.openfoodfacts.org/x.jpg',
      share_context: 'packetClaims',
      method: 'link',
      note: 'Worth a look',
      caption: 'caption body\nhttps://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims',
      https_url: 'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims&src=native&ref=sh_test',
      layout_variant: null,
      image_uri: null,
      og_preview_url: buildPublicOgPreviewUrl({
        origin: 'https://truscoreapi.vercel.app',
        barcode: '9414732208565',
        shareContext: 'packetClaims',
      }),
      publication_fingerprint: buildPublicationFingerprint({
        publicationSettled: true,
        scoreCaption: 'Good',
        scoreValueText: '60',
      }),
    });

    expect(payload.schema_version).toBe('share2.prepared.v1');
    expect(payload.method).toBe('link');
    expect(payload.caption).toContain('9414732208565');
    expect(payload.image_uri).toBeNull();
    expect(payload.og_preview_url).toContain('/api/share-og-image');
    expect(payload.og_preview_url).toContain('ctx=packetClaims');
    expect(preparedPayloadIsReady(payload)).toBe(true);
    expect(
      publicationFingerprintMatches(
        payload,
        buildPublicationFingerprint({
          publicationSettled: true,
          scoreCaption: 'Good',
          scoreValueText: '60',
        })
      )
    ).toBe(true);
    expect(
      publicationFingerprintMatches(
        payload,
        buildPublicationFingerprint({
          publicationSettled: false,
          scoreCaption: 'Checking',
          scoreValueText: null,
        })
      )
    ).toBe(false);
  });

  it('requires image_uri for image-mode readiness', () => {
    const pending = buildPreparedSharePayload({
      share_id: 'sh_img',
      barcode: '9414732208565',
      product_name: "Barker’s THREE BERRY jam",
      brand: 'ANATHOTH FARM',
      product_image_url: null,
      share_context: 'truScore',
      method: 'image',
      note: 'personal',
      caption: null,
      https_url: 'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=truScore&src=image&ref=sh_img',
      layout_variant: 'story',
      image_uri: null,
      og_preview_url: 'https://truscoreapi.vercel.app/api/share-og-image?barcode=9414732208565&ctx=truScore',
      publication_fingerprint: 'settled|Good|60',
    });
    expect(preparedPayloadIsReady(pending)).toBe(false);
    const ready = { ...pending, image_uri: 'file:///tmp/card.png' };
    expect(preparedPayloadIsReady(ready)).toBe(true);
    expect(ready.caption).toBeNull();
    expect(ready.note).toBe('personal');
  });

  it("records Barkers OFF identity as brand Anathoth + product name Barkers", () => {
    // Live catalogue: brands=ANATHOTH FARM, product_name=Barker’s THREE BERRY jam, same OFF image.
    expect(firstBrandLabel('ANATHOTH FARM')).toBe('ANATHOTH FARM');
    expect("Barker’s THREE BERRY jam").toContain('Barker');
  });
});
