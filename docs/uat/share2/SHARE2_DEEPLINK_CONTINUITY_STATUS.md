# SHARE 2.0 — SH-03 Deep-link and install continuity status

**Date:** 2026-12-07  
**Branch:** `feat/w5-share2-viral-growth-20261207`  
**Classification:** AMBER (signed-build verification required)

## Configured (not sufficient for ACCEPTED)

| Mechanism | Location | Status |
|---|---|---|
| Android intent filters (https `/barcode`) | `app.config.js` | Configured for `truscoreapi.vercel.app` + UAT host |
| Android package + fingerprint | `backend/vercel/public/.well-known/assetlinks.json` | Present for `com.truescan.foodscanner` |
| iOS associated domains | `app.config.js` | `applinks:truscoreapi.vercel.app` (+ UAT) |
| Custom scheme fallback | `truescan://barcode/{barcode}` | Preserved on landing + app |
| Unit contract | `wellKnownDeepLinks.test.ts` | Automated file presence / shape |

## Verification required for ACCEPTED

| Case | Required evidence | Current |
|---|---|---|
| Android App Links cold start | Signed internal APK, physical or emulator with autoVerify | **BLOCKED** — Expo Go insufficient |
| Android warm / backgrounded | Same signed build | **NOT TESTED** |
| iOS Universal Links | TestFlight / signed build | **BLOCKED** — Expo Go insufficient |
| Invalid / unknown barcode | Result fail path | **PARTIAL** — existing Result handling |
| Old Share URLs + ctx | Backward-compatible query params | **SUPPORTED** in URL builder / landing |
| Deferred deep link after install (Android Play Referrer) | Fresh install + referrer | **UNSUPPORTED / NOT TESTED** |
| Deferred deep link after install (iOS) | Fresh install continuity | **UNSUPPORTED** — Universal Links do not provide deferred DL |
| Branded domain migration | DNS/TLS/AASA/assetlinks + redirect | **PLANNED** — do not break Vercel links |

## Continuity honesty

- Without the app: webpage remains functional; store CTAs are explicit taps (no silent store redirect from Open).
- Post-install barcode recovery: classify as **UNSUPPORTED** until demonstrated on a fresh install.
- Do not use device fingerprinting or covert pasteboard techniques.

## Rollback

Revert SH-03 commits only; association files and intent filters remain as pre-SHARE2 unless a domain migration commit is explicitly rolled back.
