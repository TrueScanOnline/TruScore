# SHARE 2.0 — Founder Acceptance Report (SH-07…SH-12 update)

**Release ID:** `SHARE2-CANDIDATE-20261207`  
**Branch:** `feat/w5-share2-viral-growth-20261207`  
**Rollback SHA:** `c9c1612d4ed410fb22ca14c6200fdcb433edd0a0`  
**Visual tranche commit:** `739698b`  
**Branch tip:** resolve with `git rev-parse origin/feat/w5-share2-viral-growth-20261207`

## Results

| ID | Result |
|---|---|
| SH-07 | IMPLEMENTED — `sharePresentationModel.ts` variants A/B/C; public variants score-null |
| SH-08 | DEPLOYED — branded OG SVG 1200×630 via `/api/share-og-image`; landing meta wired |
| SH-09 | IMPLEMENTED — sender Standard/Square/Feed/Story layouts |
| SH-10 | PRESERVED — Card created on; metadata nulls; archive still design-only |
| SH-11 | PARTIAL — Android App Links previously VERIFIED; WhatsApp/SMS/social receive **NOT TESTED** |
| SH-12 | IMPLEMENTED — tracker + `SHARE2_RECIPIENT_VISUAL_ACCEPTANCE.md` |

## Vercel

- **New production:** `dpl_BfkhEMz4qwunSkATL2cR6Ms5XeXz`
- **Rollback:** `dpl_5d2j1Z7zUPCXQW2Ggqmioq2aQuXe`
- OG example: `docs/uat/share2/evidence/sh08-og-packetClaims.svg`
- Landing HTML: `docs/uat/share2/evidence/sh08-landing-with-og.html`

## Regression

74 SHARE-focused unit tests passed.

## Honest limitations / blockers

1. OG is **SVG** — some apps ignore SVG previews (prefer PNG/JPEG); text+URL still work.
2. Combined image+URL not claimed as universally reliable.
3. Instagram/Snap/TikTok: no new SDKs; image-first PARTIAL.
4. Third-party receive screenshots: **NOT TESTED** (no authorised receive accounts this pass).
5. iOS Universal Links / TestFlight: **NOT TESTED**.
6. Private image archive: **not activated**.

## Recommendation

**Conditional UAT acceptance** of visual tranche on `SHARE2-CANDIDATE-20261207`. Not commercial DONE until PNG OG (if required by destinations) and real receive-device evidence are completed. No protected merge / store release without founder approval.
