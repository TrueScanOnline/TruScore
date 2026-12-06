# SHARE 2.0 — Founder Acceptance Report

**Release ID:** `SHARE2-CANDIDATE-20261207`  
**Branch:** `feat/w5-share2-viral-growth-20261207`  
**Rollback SHA:** `c9c1612d4ed410fb22ca14c6200fdcb433edd0a0`  
**Key integrity/correlation commit:** `95f43a5`  
**Branch tip:** resolve with `git rev-parse origin/feat/w5-share2-viral-growth-20261207` (tip is not re-pinned in docs after every commit)

## 1. Final source

Use release ID `SHARE2-CANDIDATE-20261207` on branch `feat/w5-share2-viral-growth-20261207`. Implementation checkpoint `95f43a5` plus subsequent evidence/docs commits on the same branch.

## 2. SH-01 sender / device

**RESULT: TESTED / ACCEPTABLE for UI on Expo Go emulator**

Barker's `9414732208565`: link-first CTAs, platform split, Card created on, recipient expectation, published 60/100 in settled summary. Screenshots under `docs/uat/share2/evidence/`. Third-party receive destinations **NOT TESTED**.

## 3. SH-02 Vercel

**RESULT: DEPLOYED + VERIFIED**

- Production deployment ID: `dpl_5d2j1Z7zUPCXQW2Ggqmioq2aQuXe`
- Alias: `https://truscoreapi.vercel.app`
- Rollback: `https://truscoreapi-mkhkl9y7d-leightons-projects-d328c774.vercel.app`
- packetClaims / truScore / highlights / additives: Barker's identity, Why Rveel, stale-image note, scores withheld (`trust_score: null`)
- App Store CTA: “Coming…” (`APP_STORE_ID` unset — honest)
- Play Store CTA present; no silent store redirect from Open App

## 4. SH-03 signed deep links

**Android App Links: VERIFIED** on emulator install of `com.truescan.foodscanner` (domain verified; HTTPS open → Barker's Result).  
**iOS/TestFlight: NOT TESTED** (external).  
**Deferred install continuity: UNSUPPORTED**.  
SHARE2 UI on signed APK not claimed; Expo Go used for SH-01 UI only.

## 5. SH-04 legal record

Local `share2.representation.v1` with explicit nulls for image SHA, evidence snapshot, revisions, governed publication, app SHA, backend deploy. `image_bytes_retained=false`. AsyncStorage ring ≠ legal archive. Private archive design only: `SHARE2_PRIVATE_ARCHIVE_DESIGN.md` (**not activated**).

## 6. SH-05 analytics

Opaque `ref=share_id` threaded: sender URL → landing → deep link → inbound attribution → Result loaded event.  
`/api/share-event` persistence: **Vercel function logs only** (204 ≠ durable store).  
Handoff≠delivery; store click≠install; crawler auto-open skipped; per-event dedupe keys.

## 7. SH-06 platform matrix

Honest PARTIAL for IG/Snap/TikTok; no new SDKs. Device receive matrix mostly **NOT TESTED**.

## 8. Automated regression

68 SHARE-focused unit tests passed. Public web contract + deep-link association files green.

## 9. External blockers

1. iOS/TestFlight Universal Links credentials/build  
2. Physical WhatsApp/SMS/Teams/email/social receive accounts  
3. `APP_STORE_ID` Vercel env if public App Store listing is live  
4. Privacy/legal authorisation for private image archive  
5. Founder approval for public store release

## 10. Founder acceptance recommendation

**Conditional acceptance of SHARE 2.0 candidate `SHARE2-CANDIDATE-20261207` for continued UAT**, with SH-01 UI + SH-02 production landing + Android App Links barcode open demonstrated.

**Do not** mark full commercial DONE until third-party receive screenshots and iOS Universal Links are evidenced. Do not merge to protected release branches or ship public stores without explicit founder approval.
