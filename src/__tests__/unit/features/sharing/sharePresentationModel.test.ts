import {
  assertPublicPresentationSafe,
  buildSharePresentationModel,
  contextHeadlineFor,
} from '../../../../features/sharing/sharePresentationModel';
import {
  assertOgSvgPublicSafe,
  buildShareOgImageSvg,
} from '../../../../../backend/vercel/lib/shareOgImageSvg';

describe('SH-07 share presentation model', () => {
  it('builds context-specific headlines', () => {
    expect(contextHeadlineFor('packetClaims', "Barker's jam")).toContain('Packet claims');
    expect(contextHeadlineFor('additives', "Barker's jam")).toContain('Additives');
    expect(contextHeadlineFor('nutrition', "Barker's jam")).toContain('Nutrition');
  });

  it('keeps public variants free of scores', () => {
    const model = buildSharePresentationModel({
      variant: 'public_og',
      barcode: '9414732208565',
      productName: "Barker's THREE BERRY jam",
      brand: 'ANATHOTH FARM',
      shareContext: 'packetClaims',
      canonicalHttpsUrl: 'https://truscoreapi.vercel.app/barcode/9414732208565?ctx=packetClaims',
      publicationEligibility: 'rated_authorised',
      publishedOverallScore: 60,
      publishedPillarValues: { Body: 11 },
    });
    expect(model.published_overall_score).toBeNull();
    expect(model.published_pillar_values).toBeNull();
    expect(model.publication_eligibility).toBe('public_teaser_only');
    expect(assertPublicPresentationSafe(model)).toEqual([]);
  });

  it('allows authorised scores only on in-app image variant', () => {
    const model = buildSharePresentationModel({
      variant: 'in_app_image',
      barcode: '9414732208565',
      productName: "Barker's THREE BERRY jam",
      shareContext: 'truScore',
      canonicalHttpsUrl: 'https://truscoreapi.vercel.app/barcode/9414732208565',
      publicationEligibility: 'rated_authorised',
      publishedOverallScore: 60,
      publishedPillarValues: { Body: 11, Planet: 18, Claims: 15, Transparency: 16 },
    });
    expect(model.published_overall_score).toBe(60);
    expect(model.card_created_on_label).toMatch(/Card created on/);
  });
});

describe('SH-08 public OG SVG', () => {
  it('renders branded public-safe SVG without scores', () => {
    const svg = buildShareOgImageSvg({
      barcode: '9414732208565',
      productName: "Barker's THREE BERRY jam",
      brand: 'ANATHOTH FARM',
      ctx: 'packetClaims',
      productImageUrl: 'https://images.openfoodfacts.org/images/products/x.jpg',
    });
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="630"');
    expect(svg).toContain('Rveel');
    expect(svg).toContain('Packet claims');
    expect(svg).toContain('Explore this product in Rveel');
    expect(svg).not.toMatch(/\d+\s*\/\s*100/);
    expect(() => assertOgSvgPublicSafe(svg)).not.toThrow();
  });

  it('rejects accidental score bands in OG SVG', () => {
    expect(() => assertOgSvgPublicSafe('<svg>Excellent 80/100</svg>')).toThrow(/must not publish/);
  });
});
