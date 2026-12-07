/**
 * Share-card web destination HTML — teaser only.
 * Shows the exact shared product identity. Never publishes a score, band, pillar
 * value, or any reading that could be treated as truth on the web.
 * Mobile opens try the in-app deep link to the same barcode first.
 */

import {
  absoluteImageUrl,
  buildLandingPresentation,
  escapeHtmlAttr,
  escapeHtmlText,
  normalizeShareContext,
  pickQueryString,
} from './shareLandingMeta';

export type ShareLandingProduct = {
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  image_url?: string;
  trust_score?: number | null;
  trust_score_breakdown?: {
    body?: number;
    planet?: number;
    ethics?: number;
    care?: number;
    open?: number;
  };
  categories?: string;
};

export type ShareLandingInput = {
  barcode: string;
  query: Record<string, string | string[] | undefined>;
  productData: ShareLandingProduct | null;
  appStoreId?: string;
  origin?: string;
};

const SHARED_PRODUCT_HEADLINE = 'Someone shared this product with you';
const SHARED_PRODUCT_READING = 'Open it in Rveel for the full reading.';

export function renderShareLandingHtml(input: ShareLandingInput): string {
  const { barcode, query, productData } = input;
  const APP_STORE_ID = input.appStoreId || '';
  const appStoreReady = /^\d{6,}$/.test(APP_STORE_ID);
  const appStoreLink = appStoreReady ? `https://apps.apple.com/app/id${APP_STORE_ID}` : '';
  const playStoreLink = 'https://play.google.com/store/apps/details?id=com.truescan.foodscanner';
  const origin = (input.origin || 'https://truscoreapi.vercel.app').replace(/\/$/, '');

  const ctxParam = normalizeShareContext(query.ctx);
  const passthrough = pickQueryString(query, [
    'ctx',
    'src',
    'ref',
    'utm_source',
    'utm_medium',
    'utm_campaign',
  ]);
  const canonicalQuery = new URLSearchParams();
  for (const [k, v] of Object.entries(passthrough)) {
    canonicalQuery.set(k, v);
  }
  const canonicalQs = canonicalQuery.toString();
  // Stable presentation URL for OG cache (barcode + ctx only). Attribution stays on the live page URL / deep link.
  const stableOgQuery = new URLSearchParams();
  if (passthrough.ctx) stableOgQuery.set('ctx', passthrough.ctx);
  const stableOgQs = stableOgQuery.toString();
  const canonicalPageUrl = `${origin}/barcode/${barcode}${stableOgQs ? `?${stableOgQs}` : ''}`;
  const livePageUrl = `${origin}/barcode/${barcode}${canonicalQs ? `?${canonicalQs}` : ''}`;
  // Preserve opaque share correlation (`ref`) into the installed-app deep link.
  const deepLink = `truescan://barcode/${barcode}${canonicalQs ? `?${canonicalQs}` : ''}`;
  const androidIntentPath = `barcode/${encodeURIComponent(barcode)}${canonicalQs ? `?${canonicalQs}` : ''}`;
  const ogImageUrl = `${origin}/api/share-og-image?barcode=${encodeURIComponent(barcode)}${
    passthrough.ctx ? `&ctx=${encodeURIComponent(passthrough.ctx)}` : ''
  }&v=sh14a`;

  const productNamePlain =
    productData?.product_name || productData?.product_name_en || 'Shared product';
  const productImageAbsolute = absoluteImageUrl(productData?.image_url || '');
  const brands = productData?.brands;

  const productNameHtml = escapeHtmlText(productNamePlain);
  const firstBrandPlain = brands ? String(brands).split(',')[0].trim() : '';
  const firstBrandHtml = firstBrandPlain ? escapeHtmlText(firstBrandPlain) : '';
  const barcodeHtml = escapeHtmlText(barcode);

  const defaultMeta = firstBrandPlain
    ? `${firstBrandPlain} · Explore ${productNamePlain} in Rveel`
    : `Explore ${productNamePlain} in Rveel`;
  const landing = buildLandingPresentation({
    ctx: ctxParam,
    productNamePlain,
    defaultHeadline: SHARED_PRODUCT_HEADLINE,
    defaultMetaDescription: defaultMeta,
    scoreHook: SHARED_PRODUCT_HEADLINE,
    scoreViral: SHARED_PRODUCT_READING,
  });

  const pageHeadlineHtml = escapeHtmlText(landing.pageHeadlinePlain);
  const documentTitleHtml = escapeHtmlText(landing.documentTitlePlain);
  const metaDescriptionAttr = escapeHtmlAttr(landing.metaDescriptionPlain);
  const heroTaglineHtml = escapeHtmlText(landing.heroTaglinePlain);
  const heroViralHtml = escapeHtmlText(landing.heroViralPlain);
  // Product-first title for messaging rich previews (SH-16). On-page h1 stays context headline.
  const ogTitleAttr = escapeHtmlAttr(landing.documentTitlePlain);
  const twitterTitleAttr = escapeHtmlAttr(landing.documentTitlePlain);
  const canonicalUrlAttr = escapeHtmlAttr(canonicalPageUrl);

  const appStoreMeta = appStoreReady
    ? `<meta property="al:ios:app_store_id" content="${escapeHtmlAttr(APP_STORE_ID)}">`
    : '';
  const ogImageAttr = escapeHtmlAttr(ogImageUrl);
  const imageMeta = [
    `<meta property="og:image" content="${ogImageAttr}">`,
    `<meta property="og:image:secure_url" content="${ogImageAttr}">`,
    `<meta property="og:image:type" content="image/png">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(`${landing.pageHeadlinePlain} — Rveel`)}">`,
  ].join('\n  ');
  const imageTwitter = `<meta name="twitter:image" content="${ogImageAttr}">`;
  const photoHtml = productImageAbsolute
    ? `<img src="${escapeHtmlAttr(productImageAbsolute)}" alt="${escapeHtmlAttr(productNamePlain)}" onerror="this.outerHTML='<span class=\\'story-placeholder\\' aria-hidden=\\'true\\'>▣</span>'">`
    : '<span class="story-placeholder" aria-hidden="true">▣</span>';

  const brandLine = firstBrandHtml
    ? `<p class="story-brand">${firstBrandHtml}</p>`
    : '';

  const storeButtons = [
    appStoreLink
      ? `<a class="btn btn-soft btn-block" href="${escapeHtmlAttr(appStoreLink)}">Download on the App Store</a>`
      : `<span class="btn btn-soft btn-block soon" aria-disabled="true">Coming to the App Store</span>`,
    `<a class="btn btn-soft btn-block" href="${escapeHtmlAttr(playStoreLink)}">Get it on Google Play</a>`,
  ].join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${documentTitleHtml}</title>
  <meta name="description" content="${metaDescriptionAttr}">
  <meta name="theme-color" content="#10957E">
  <meta name="robots" content="noindex,nofollow">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/rveel.css">
  <link rel="canonical" href="${canonicalUrlAttr}">
  <link rel="alternate" href="${escapeHtmlAttr(livePageUrl)}" title="Attributed share URL">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Rveel">
  <meta property="og:url" content="${canonicalUrlAttr}">
  <meta property="og:title" content="${ogTitleAttr}">
  <meta property="og:description" content="${metaDescriptionAttr}">
  ${imageMeta}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:url" content="${canonicalUrlAttr}">
  <meta name="twitter:title" content="${twitterTitleAttr}">
  <meta name="twitter:description" content="${metaDescriptionAttr}">
  ${imageTwitter}
  ${appStoreMeta}
  <meta property="al:ios:app_name" content="Rveel">
  <meta property="al:ios:url" content="${escapeHtmlAttr(deepLink)}">
  <meta property="al:android:package" content="com.truescan.foodscanner">
  <meta property="al:android:app_name" content="Rveel">
  <meta property="al:android:url" content="${escapeHtmlAttr(deepLink)}">
</head>
<body class="sheet sheet-teaser">
  <a class="skip" href="#content">Skip to content</a>
  <header class="top">
    <a class="mark" href="/"><img src="/logo.svg" alt="Rveel"></a>
    <nav class="nav-mini" aria-label="Primary">
      <a class="pill" href="${escapeHtmlAttr(playStoreLink)}">Get the app</a>
    </nav>
  </header>
  <main class="sheet-main sheet-main-compact" id="content">
    <p class="eyebrow">Shared from Rveel</p>
    <h1 class="sheet-headline">${pageHeadlineHtml}</h1>
    <p class="context sr-reading">${heroTaglineHtml}. ${heroViralHtml}</p>

    <article class="teaser-card" aria-label="Teaser for ${escapeHtmlAttr(productNamePlain)} — reading only in the app">
      <div class="story-head">
        <img src="/logo-light.svg" alt="Rveel" height="24">
        <span>Shared product</span>
      </div>

      <div class="teaser-identity">
        <div class="story-photo teaser-photo">${photoHtml}</div>
        <div>
          ${brandLine}
          <h2 class="story-title">${productNameHtml}</h2>
          <p class="story-barcode">Barcode ${barcodeHtml}</p>
        </div>
      </div>

      <div class="teaser-veil" aria-hidden="true">
        <div class="teaser-blur-grid">
          <span class="tb body"></span>
          <span class="tb planet"></span>
          <span class="tb claims"></span>
          <span class="tb open"></span>
          <span class="tb-disc"></span>
        </div>
        <div class="teaser-frost">
          <strong>Reading locked</strong>
          <span>Scores and details stay in the app — this page is only a teaser.</span>
        </div>
      </div>
    </article>

    <p class="teaser-promise">${escapeHtmlText(SHARED_PRODUCT_READING)}</p>

    <section class="cta-stack" aria-labelledby="whyHeading">
      <p class="eyebrow" id="whyHeading">Why use Rveel?</p>
      <p class="teaser-fine">
        Rveel examines product information across nutrition, environmental context, packet claims and transparency.
        Not every product has a complete assessment. Scores and governed readings stay in the app — this page is a teaser only.
      </p>
      <p class="teaser-fine">
        A shared image may reflect an earlier assessment. Open Rveel for the current information.
      </p>
    </section>

    <div class="cta-stack">
      <a class="btn btn-green btn-block btn-glow" id="openApp" href="${escapeHtmlAttr(deepLink)}">Open this product in Rveel</a>
    </div>
    <section class="cta-stack" aria-labelledby="installHeading">
      <p class="eyebrow" id="installHeading">Install Rveel</p>
      ${storeButtons}
    </section>
    <p class="teaser-fine">Already have Rveel? We’ll try to open this exact barcode. If the app is not installed, use the store buttons above — no silent redirect to a store from the Open button.</p>
  </main>
  <footer class="site-footer">
    <div>
      <span>Rveel</span>
      <span class="sha-chip">teaser only</span>
    </div>
    <nav aria-label="Legal">
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/">About</a>
    </nav>
  </footer>
  <div class="overlay" id="loadingOverlay">
    <div class="spinner" aria-hidden="true"></div>
    <div>Opening this product in Rveel…</div>
  </div>
  <script>
    const barcode = ${JSON.stringify(barcode)};
    const deepLink = ${JSON.stringify(deepLink)};
    const androidIntentPath = ${JSON.stringify(androidIntentPath)};
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isAndroid = /Android/.test(navigator.userAgent);
    const overlay = document.getElementById('loadingOverlay');
    const openBtn = document.getElementById('openApp');
    let triedAuto = false;
    const botUa = /bot|crawl|spider|slurp|facebookexternalhit|twitterbot|linkedinbot|embedly|quora|pinterest|redditbot|applebot|discordbot|whatsapp|telegram/i.test(navigator.userAgent || '');

    function showOpening() {
      if (!overlay) return;
      overlay.style.display = 'flex';
    }
    function hideOpening() {
      if (!overlay) return;
      overlay.style.display = 'none';
    }

    function openInApp(fromAuto) {
      if (!isIOS && !isAndroid) {
        if (!fromAuto && openBtn) {
          const note = document.createElement('p');
          note.className = 'meta';
          note.textContent = 'Rveel is a phone app. Open this link on your phone to jump straight to the product, or install it below.';
          openBtn.insertAdjacentElement('afterend', note);
        }
        return;
      }
      showOpening();
      // The intent names no package and no fallback URL; either makes Chrome open the store when the app is missing.
      // Path retains ctx/src/ref so share_id correlation survives Open App.
      window.location.href = isAndroid
        ? 'intent://' + androidIntentPath + '#Intent;scheme=truescan;end'
        : deepLink;
      setTimeout(function () {
        if (document.hidden) return;
        hideOpening();
        if (!fromAuto) showNotInstalled();
      }, fromAuto ? 1400 : 1800);
    }

    function showNotInstalled() {
      if (!openBtn || document.getElementById('notInstalled')) return;
      const note = document.createElement('p');
      note.className = 'meta';
      note.id = 'notInstalled';
      note.setAttribute('role', 'status');
      note.textContent = 'Rveel did not open. If it is not installed yet, use Install Rveel below.';
      openBtn.insertAdjacentElement('afterend', note);
    }

    if (openBtn) {
      openBtn.addEventListener('click', function (event) {
        event.preventDefault();
        openInApp(false);
      });
    }

    // Mobile: try the exact product deep link first so installed apps skip the teaser.
    // Skip auto-open for known preview crawlers (not a human landing view).
    if ((isIOS || isAndroid) && !triedAuto && !botUa) {
      triedAuto = true;
      setTimeout(function () { openInApp(true); }, 350);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) hideOpening();
    });
  </script>
</body>
</html>`;
}