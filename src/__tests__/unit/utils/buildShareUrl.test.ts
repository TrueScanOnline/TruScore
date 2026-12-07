import {
  buildShareUrl,
  DEFAULT_SHARE_WEB_ORIGIN,
  formatShareLinkLabel,
  getShareWebOrigin,
  SHARE_QUERY_CTX,
  SHARE_QUERY_SRC,
  parseShareQueryParams,
} from '../../../utils/shareUrl';
import { createShareId } from '../../../features/sharing/shareRepresentationRecord';

describe('buildShareUrl', () => {
  const original = process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN;

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN;
    else process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN = original;
  });

  it('returns base URL without options on the default share-web origin', () => {
    delete process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN;
    expect(buildShareUrl('3017620422003')).toBe(`${DEFAULT_SHARE_WEB_ORIGIN}/barcode/3017620422003`);
  });

  it('honours EXPO_PUBLIC_SHARE_WEB_ORIGIN', () => {
    process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN = 'https://truscoreapi-uat.vercel.app';
    expect(getShareWebOrigin()).toBe('https://truscoreapi-uat.vercel.app');
    expect(buildShareUrl('3017620422003')).toBe(
      'https://truscoreapi-uat.vercel.app/barcode/3017620422003'
    );
    expect(formatShareLinkLabel('3017620422003')).toBe(
      'truscoreapi-uat.vercel.app/barcode/3017620422003'
    );
  });

  it('SH-16 emits ctx + ref only (no utm, no src by default)', () => {
    delete process.env.EXPO_PUBLIC_SHARE_WEB_ORIGIN;
    const u = buildShareUrl('9417606000470', {
      context: 'truScore',
      source: 'native',
      ref: 'sh_m1_abcdef0123456789',
      utmSource: 'app',
      utmMedium: 'share',
      utmCampaign: 'truScore',
    });
    expect(u).toBe(
      `${DEFAULT_SHARE_WEB_ORIGIN}/barcode/9417606000470?${SHARE_QUERY_CTX}=truScore&ref=sh_m1_abcdef0123456789`
    );
    expect(u).not.toContain('utm_');
    expect(u).not.toContain(`${SHARE_QUERY_SRC}=`);
  });

  it('can still emit src when explicitly requested', () => {
    const u = buildShareUrl('9417606000470', {
      context: 'packetClaims',
      source: 'copy',
      ref: 'sh_x',
      includeSource: true,
    });
    expect(u).toContain(`${SHARE_QUERY_SRC}=copy`);
  });

  it('createShareId stays opaque and shorter than legacy 12-byte form', () => {
    const id = createShareId();
    expect(id.startsWith('sh_')).toBe(true);
    // sh_ + time36 + _ + 16 hex chars
    expect(id.length).toBeLessThan(40);
    expect(id).toMatch(/^sh_[a-z0-9]+_[a-f0-9]{16}$/);
  });
});

describe('parseShareQueryParams', () => {
  it('reads ctx, src and opaque ref (legacy long URLs still parse)', () => {
    expect(
      parseShareQueryParams({
        ctx: 'packetClaims',
        src: 'whatsapp',
        ref: 'sh_m1_abc123def456',
        utm_source: 'app',
      })
    ).toEqual({
      ctx: 'packetClaims',
      src: 'whatsapp',
      ref: 'sh_m1_abc123def456',
    });
  });
});
