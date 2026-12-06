# SHARE 2.0 — Founder Acceptance Report

**Date:** 2026-12-07  
**Branch:** `feat/w5-share2-viral-growth-20261207`  
**Rollback SHA:** `c9c1612d4ed410fb22ca14c6200fdcb433edd0a0`

## 1. Final branch and SHA

- Branch: `feat/w5-share2-viral-growth-20261207`
- Tip: `8e687aa55160fe36a5704eb49816ea787acf1158`
- Workstream SHAs: SH-00 `416884c` · SH-01 `55c9455` · SH-02 `25440a2` · SH-04/05 `5b96ccb` · tracker `8e687aa`
- Remote: pushed to `origin/feat/w5-share2-viral-growth-20261207` (no force-push)

## 2. SH-01 … SH-06 status

| ID | Status | Notes |
|---|---|---|
| SH-01 | TESTED (unit) | Link-first modal; honest platform split; curiosity caption |
| SH-02 | TESTED (unit) | Why-Rveel + stale note; ctx allow-list; **scores still withheld** |
| SH-03 | BLOCKED for ACCEPTED | Config present; signed Android/iOS proof outstanding |
| SH-04 | IMPLEMENTED (local) | Representation schema; as-at label; bytes not retained |
| SH-05 | IMPLEMENTED | Honest funnel events; clipboard ≠ delivery |
| SH-06 | PARTIAL | Matrix honesty; **no new social SDKs** |

## 3. Before / after sender UI

**Before:** Equal platform tiles; weaker link-primary hierarchy; clipboard risk.  
**After:** Primary **Share product link**, secondary **Share card image**, **Copy product link**; recipient expectation banner; link vs image destination sections.

Device screenshots: attach under `docs/uat/share2/evidence/` when captured on emulator.

## 4. Platform-specific payloads

| Path | Payload |
|---|---|
| Share product link / WhatsApp / SMS / native | Caption + HTTPS URL in message |
| Copy product link | Sender clipboard only (toast honesty) |
| Share card image / IG / Snap / TikTok | PNG; link not guaranteed |

## 5. Vercel webpage

Code updated in repo. Production host still needs a controlled Vercel redeploy of landing libs. Unit contract proves no scores for all allow-listed ctx including packetClaims/highlights/additives.

## 6. Signed deep-link results

**NOT VERIFIED** on signed builds this tranche. Expo Go left ready for UI UAT only. See `SHARE2_DEEPLINK_CONTINUITY_STATUS.md`.

## 7. Static / dynamic legal controls

- Card: `Rveel assessment as at [date]` + “Information may change…”
- Landing: shared-image may be earlier assessment note
- Web scores remain unpublished

## 8. Audit-record schema and access

- Schema `share2.representation.v1` in `shareRepresentationRecord.ts`
- Local append-only ring (200); `image_bytes_retained: false` by default
- Private encrypted archive = separate AMBER (not shipped)

## 9. Analytics / funnel

- Dictionary `share2.events.v1` implemented in `shareFunnelTelemetry.ts`
- Funnel report skeleton: `SHARE2_INTERNAL_FUNNEL_REPORT.md`
- Live funnel counts: not claimed without production event volume

## 10. Automated regression

Pass: publicWebShare, wellKnownDeepLinks, buildShareUrl, receiverCaption, shareRepresentationRecord, packetClaimsShare, shareDelivery. Full suite not re-run end-to-end in this report window — share-focused suites green.

## 11. Unresolved external dependencies

1. Signed Android internal build + physical App Links proof  
2. TestFlight Universal Links proof  
3. Vercel production redeploy for landing HTML  
4. Founder decision on branded domain  
5. Founder/counsel decision on private image-byte archive  
6. App Store public availability messaging remains honest (“Coming…” until live)

## 12. Rollback

- App: reset branch/checkout `c9c1612`  
- Do not force-push protected branches  
- Vercel: redeploy prior deployment ID when landing ships

## 13. Founder acceptance items

- [ ] Approve SH-01 sender UX on emulator/device  
- [ ] Authorise Vercel landing redeploy  
- [ ] Authorise signed-build SH-03 QA window  
- [ ] Decide image-byte retention (AMBER)  
- [ ] Approve any public store release (separate)  

**Not ACCEPTED overall** until SH-03 signed proof and device evidence attached. Code + unit tests for SH-01/02/04/05 are ready for review.
