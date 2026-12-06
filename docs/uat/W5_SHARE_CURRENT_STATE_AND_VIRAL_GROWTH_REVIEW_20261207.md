# W5 SHARE — Current State & Viral Growth Review (2026-12-07)

**Branch:** `feat/w5-packet-claims-claims-ux-20261207`  
**Approved Packet Claims / Claims UX baseline SHA:** `69100236f75ccd116458ac24d5b77addec1cf997`  
**Scope:** Existing SHARE system only. **READ ONLY** — no SHARE code changes in this audit.  
**Evidence legend:** **Verified** · **Configured only** · **Not tested** · **Assumed**

Live teaser checked: `https://truscoreapi.vercel.app/barcode/9414732208565` (**Verified** HTTP 200, product identity, no scores).

---

## 1. Executive summary

Rveel SHARE is a Result → `ShareModal` pipeline that packages one Result surface into:

1. a custom PNG story card (`ShareProductStoryCard` via `react-native-view-shot`);
2. a text caption plus HTTPS URL to `https://truscoreapi.vercel.app/barcode/{barcode}` with `ctx`, `src`, and UTM query params;
3. optional image-only handoff for Instagram / Snapchat / TikTok (URL copied to the **sender** clipboard, not delivered to the recipient).

Recipients who open the HTTPS URL see a Vercel teaser with **product identity only** (name, brand, photo, barcode). **No score, band, pillar, or governed reading is published on the web.** CTA tries `truescan://barcode/{barcode}` and offers Play Store; App Store remains “Coming…”.

Viral conversion is incomplete: the sender card can look rich, but the recipient web experience is deliberately locked, and App Links / Universal Links opening straight into Result are **configured but not proven end-to-end on a signed build in this audit**.

---

## 2. Current Share entry points

All product shares open `ShareModal` from `app/result/[barcode].tsx` via `handleShare` / additives helpers.

| Entry | Where | Opens | `shareType` | Custom card | Image | HTTPS | Notes |
|---|---|---|---|---|---|---|---|
| Hero identity Share | Product hero | ShareModal | `truScore` / `negativeTruScore` / `productInfo` | Yes | Yes | Yes | |
| Overall Score card | Emerald score frame | ShareModal | published score semantics | Yes | Yes | Yes | Pillars on card when Rated |
| Body / Planet / Claims / Transparency rows | No dedicated share icon | — | — | — | — | — | Pillars appear on Overall Score card only |
| What we noticed / Highlights | Highlights list share | ShareModal | `highlights` | Yes | Yes | `ctx=highlights` | Landing does not special-case headline |
| Insights / Alerts | Insights controls | ShareModal | `insights` | Yes | Yes | Yes | MVP alerts/insights gates largely dormant |
| Nutrition | Nutrition card | ShareModal | `nutrition` | Yes | Yes | Yes | |
| Ingredients | Nutrition afterBurn | ShareModal | `ingredients` | Yes | Yes | Yes | |
| Processing (NOVA) | Same section | ShareModal | `processing` | Yes | Yes | Yes | |
| Product Origins | Origins header (if facts) | ShareModal | `countryOfManufacture` | Yes | Yes | Yes | |
| Packet Claims | Packet Claims header | ShareModal | `packetClaims` | Yes | Yes | Yes | Landing allow-list omits packetClaims title |
| Palm oil | Flag off | — | builder only | — | — | — | Not reachable |
| Allergens (legacy) | MVP gate off | — | — | — | — | — | Not reachable |
| Additives overview / single | About these Additives | ShareModal | `additives` / `additive` | Yes | Yes | Yes | Landing allow-list omits these contexts |
| Recall / Eco-Score | No Result icon | — | builder only | — | — | — | No UI entry |
| ShareAlertsCard | Alerts UX | Native Share | preference text | No | No | No | Not a product share |

**URL shape (Verified):** `{origin}/barcode/{barcode}?ctx={shareType}&src={platform|copy}&utm_source=app&utm_medium=share&utm_campaign={shareType}` (`src/utils/shareUrl.ts`). Default origin `https://truscoreapi.vercel.app`.

---

## 3. Current Share card and payloads

### Pipeline

| Piece | Role |
|---|---|
| `ShareModal.tsx` | Preview, presets, Copy Link, Share Product Link, Share as Image, platform grid |
| `ShareProductStoryCard.tsx` | Capture layout |
| `shareCardRows.ts` | Nutrition / origins / packet claims / highlights rows |
| `sharePathSummary.ts` | Sheet summary text only (not outbound message) |
| `ShareContentBuilder.ts` | Platform text/title/hashtags + URL |
| `ShareService.ts` | Platform routing; image-first vs text+HTTPS |
| `receiverCaption.ts` | Outbound caption: note → name → section → summary → “Open in Rveel” + URL |
| `shareCardGenerator.ts` | Legacy stub — not the live ShareModal path |

### Included / excluded

**Card includes (when applicable):** Rveel lockup; product image; name; score panel (Rated number **or** NR/Checking/unavailable with **no number**); pillars when Rated; context rows; optional note; barcode; “Open in Rveel” host label.

**Additives cards:** discovery composition; **no score/pillars**; disclaimer that discovery order is not a safety ranking.

**Web teaser excludes:** score, pillars, nutrition numbers, claims as published truth (“Reading locked”).

### NR / Checking protection (Verified)

Share overall uses published score only when publication is settled and Rated (`shareScoreSemantics.ts`). Image card stays neutral with no number/colour for NR/Checking. Analytics omit unpublished scores.

### Packet Claims vs Overall Score

| | Overall Score | Packet Claims |
|---|---|---|
| Chrome | Score + pillars when Rated | Score panel still present + claim/cert rows |
| Detail | Pillars / empty details | Governed marks, certifications, claims; absence empty-state |
| Text | Score hooks + pillar `/25` lines | Packet claims text body |
| Does not invent claims | N/A | Projection filters withdrawn/ordinary lines |

### Delivery formats

- Platform share attempts PNG capture first.
- **Image-first** (Instagram, Snapchat, TikTok): PNG via `expo-sharing`; URL on **sender clipboard**; caption voided for image helper.
- **Text platforms** (WhatsApp, SMS, Facebook, X, native, moreApps): prefer caption **with summary + URL** (unit-tested).
- **Share Product Link:** OS sheet with caption+URL.
- **Copy Link:** clipboard HTTPS only.
- **Share as Image:** PNG-only; toast warns link not included.

---

## 4. Platform-by-platform matrix

| Channel | Implemented? | Sender | Payload | Recipient | Product open | Constraints |
|---|---|---|---|---|---|---|
| WhatsApp | Yes | Modal → `whatsapp://send` / native | Text + HTTPS | Message + link; may show OG | Teaser HTTPS | Needs WhatsApp (**Not tested** on device this session) |
| SMS | Yes | `sms:` body | Text + URL | Plain SMS | Same | Body length OS-dependent |
| Facebook | Yes | sharer URL + quote | URL-centric | OG from teaser | Same | No native SDK |
| X | Yes | intent tweet | Truncated text + URL | Tweet + link | Same | Char trim |
| Instagram | Weak | Image-first PNG | PNG; URL clipboard | Image may post; link not guaranteed | Often fails | No Stories API |
| Snapchat | Weak | Image-first PNG | PNG / clipboard | Same friction | Same | Creative Kit not real integration |
| TikTok | Weak | Image-first PNG | PNG / clipboard | Same | Same | Deep link does not attach local PNG |
| Email | Via OS only | Share sheet / mailto | Text+URL if chosen | Depends | Same | No dedicated tile |
| Android/iOS share sheet | Yes | RN `Share.share` | Text+URL | Depends on target | Same | |
| Copy Link | Yes | Clipboard | HTTPS | N/A until paste | Same | |
| Share Product Link | Yes | OS sheet | Caption+URL | Best text conversion path | Same | **Not tested** on device this session |
| Share as Image | Yes | `Sharing.shareAsync` | Image only | No clickable URL | Poor | Honest toast |

---

## 5. Complete technical architecture

```text
Result share icon
  → ShareModal (+ offscreen ShareProductStoryCard)
  → optional PNG capture
  → ShareService / ShareContentBuilder
  → OS (whatsapp://, sms:, browser intents, Share.share, expo-sharing)
  → HTTPS https://truscoreapi.vercel.app/barcode/{barcode}?ctx&src&utm_*
  → Vercel rewrite → api/barcode/[barcode].ts
  → /api/product-preview (OFF identity; trust_score always null)
  → shareLandingHtml teaser
  → custom scheme / Intent → app Result  OR  store buttons
```

Key sources: `ShareModal.tsx`, `ShareProductStoryCard.tsx`, `shareCardRows.ts`, `sharePathSummary.ts`, `src/features/sharing/**`, `shareUrl.ts`, `linking.ts`, `shareScoreSemantics.ts`, `backend/vercel/api/barcode/[barcode].ts`, `product-preview.ts`, `shareLandingHtml.ts`, `shareLandingMeta.ts`, `well-known-deep-links.ts`, `assetlinks.json`, `app.config.js`, `vercel.json`.

`truescan.app` remains in known hosts but is **not** in live autoVerify associated domains (deferred TLS/DNS).

---

## 6. Vercel webpage (recipient without Rveel)

**Verified live** for Barker’s `9414732208565`:

| Element | Observation |
|---|---|
| Title | `Barker’s THREE BERRY jam · Rveel` |
| Identity | Brand ANATHOTH FARM, name, barcode, OFF image |
| Scores | **None.** Veil: reading locked / scores stay in the app |
| Primary CTA | Open in Rveel → `truescan://barcode/9414732208565` |
| Auto-open | Mobile UA tries deep link after ~350ms |
| Stores | Google Play live; App Store “Coming…” |
| OG | Teaser title/description; product photo; `robots: noindex,nofollow` |
| Cache | `public, max-age=300` |

Governance: web fail-closed on scores matches publication doctrine for public web.

---

## 7. Android / iOS deep linking (recipient with Rveel)

| Mechanism | Value | Status |
|---|---|---|
| Custom scheme | `truescan://barcode/{barcode}` | Configured; landing uses it. Open-to-Result **Not tested** this session |
| Android App Links | `truscoreapi.vercel.app` + UAT, `/barcode`, autoVerify | Configured; live `assetlinks.json` **Verified** for `com.truescan.foodscanner` |
| iOS Universal Links | associatedDomains for same hosts | Configured; live AASA **Verified** (`TUWF3MFYRF.com.truescan.foodscanner`, `/barcode/*`) |
| Package / bundle | `com.truescan.foodscanner` | Verified in config + association files |
| Play signing caveat | Play App Signing SHA may need DAL update | Configured only |
| Expo Go | Different package/signing | App Links to store package **do not apply** |
| Signed / TestFlight / Play | Required for association proof | **Not tested** this session |
| Inbound attribution store | AsyncStorage `@truescan_share_inbound` | Written; **no reader** for funnel metrics found |

**Bottom line:** association files look correct (**Verified**). End-to-end “tap HTTPS → installed app → exact Result” remains **Configured only / historically unproven**, not device-verified here.

---

## 8. Current analytics and attribution

| Signal | What | Gap |
|---|---|---|
| Local share analytics | platform, itemType, barcode, optional score, success → AsyncStorage | Device-local only |
| Backend share-event | POST `/api/share-event` → console.log → 204 | No durable storage |
| URL query ctx/src/utm | Embedded in links | Not server-tracked on page view |
| Inbound store | barcode + ctx/src/ref | Never consumed for funnel |
| Landing hits | Cacheable HTML | No product analytics in teaser |
| Install / Result attribution | — | **Not tracked** as a conversion funnel |

Opening a share sheet is not proof a message was sent. Store click ≠ install.

---

## 9. Viral conversion analysis

Works:

- Sender can produce an attractive context-specific card.
- Text platforms can carry a clickable HTTPS URL.
- Teaser confirms the exact product without leaking unpublished scores.

Friction:

1. Sender card richness vs locked web teaser (curiosity vs bait risk).
2. Missing App Store CTA on production landing.
3. Image-first networks (IG/Snap/TikTok) drop the clickable link.
4. Deep-link open-to-product not proven on signed builds.
5. Landing `ctx` allow-list lags behind app share types (packetClaims, highlights, additives).
6. Permanent `truescan.app` deferred — card shows Vercel host.
7. No post-install deferred deep link carrying barcode.
8. Share success ≠ delivery confirmation.

---

## 10. Prioritised enhancement recommendations (do not implement yet)

| Priority | Enhancement | Benefit | Complexity | Backend? | Native build? | Risk |
|---|---|---|---|---|---|---|
| P0 | Prove App Links / Universal Links on signed Android + TestFlight | Tap → product | Medium (ops/QA) | Maybe DAL SHA | **Yes** | Low |
| P0 | Ship real App Store ID on landing | iOS install path | Low | Env | No | Low |
| P0 | Keep Share Product Link primary; demote image-only for conversion | Protect clickable URL | Low | No | No | Low |
| P1 | Extend landing titles for packetClaims / highlights / additives (**titles only**, no scores) | Better OG | Low | Yes | No | Low if titles only |
| P1 | Deferred deep link / install referrer with barcode | Post-install continuity | High | Yes | Likely | Medium |
| P1 | Persist share-event + landing hits | Real funnel | Medium | Yes | No | Low |
| P2 | IG/TikTok Stories link path with partner APIs | Fix image-network leakage | High | Maybe | Likely (Expo Go risk) | Low governance / high platform |
| P2 | Permanent `truescan.app` + associations | Brand trust | Medium | Yes | Yes | Low |
| Avoid | Publishing scores on Vercel teaser | Preview CTR only | — | — | — | **RED** |

---

## 11. Final proposed target experience (describe only)

**Sender:** One Share sheet shows an accurate card of what they saw (fail-closed on NR/Checking), a short note, and a primary **Send product link** that always places branded HTTPS in the destination. Image share remains secondary for Stories with an explicit “add the link” step where platforms force image-only.

**In transit:** WhatsApp/SMS/X/Facebook/email carry text + HTTPS with OG showing product photo + contextual headline, **never** a web score. Instagram/TikTok get the card image plus a non-optional link path.

**Without app:** Emerald teaser confirms exact product, explains reading is in-app, working App Store + Play, preserves barcode across install.

**With app (signed):** HTTPS App/Universal Link opens straight to that barcode’s Result; custom scheme as fallback. Attribution recorded into a measurable funnel: share → landing → install/open → Result.

**Operators:** Dashboard of shares by platform/context and conversion to Result opens — without weakening publication governance.

---

## Appendix — Evidence checklist

| Claim | Status |
|---|---|
| Approved baseline SHA on branch | Verified |
| Live teaser for `9414732208565` | Verified (HTTP + WebFetch) |
| Preview / landing null scores | Verified |
| Live AASA + assetlinks | Verified (prior + config inspection) |
| Code paths for entry points / platforms / fail-closed | Verified |
| WhatsApp/SMS text+HTTPS preference | Verified (unit) |
| Device WhatsApp/SMS/IG/FB posts | Not tested |
| App Links / Universal Links → Result | Configured only |
| Expo Go deep-link parity with store package | Expected incomplete |
| Backend share-event durability | Verified as log-only |

### Emulator / device verification for this audit

| Check | Status |
|---|---|
| Barker’s Result share icons present | Verified on Pixel 5 emulator (prior UAT + this session Result) |
| Share modal / card PNG capture | Not re-exercised end-to-end this session |
| Copy Link / Share Product Link payload | Source Verified; device Not tested this session |
| Vercel landing | Verified |
| Physical Android / signed build / iOS | Not tested |
