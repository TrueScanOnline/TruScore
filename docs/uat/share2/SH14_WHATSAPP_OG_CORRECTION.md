# SH-14 — WhatsApp recipient presentation and OG rendering correction

## Root cause (blank OG text)

`@resvg/resvg-wasm` on Vercel has **no system fonts**. The SVG referenced `Segoe UI, Arial`, so shapes rendered but **all text glyphs were dropped**, leaving a mostly blank preview with colour panels only.

## Fix

- Bundle licensed fonts: `backend/vercel/fonts/Inter-Regular.otf` (OFL) + `Outfit-SemiBold.ttf`
- Pass `fontBuffers` into Resvg; SVG `font-family` set to Inter/Outfit
- Longer product-image fetch timeout (8s); branded Rveel placeholder when no image
- OG asset version `v=sh14a` on landing/meta URLs + `X-Rveel-Og-Asset` header
- Compact outbound caption (product · context, one sentence, one HTTPS URL)
- Packet Claims card: omit UnRevealed?/overall score panel; Rveel placeholder instead of 📦
- Prepare: **Post a card image** first and default-selected

## Founder WhatsApp baseline (pre-fix)

- IMAGE: RECEIVED, NOT CLICKABLE
- LINK: RECEIVED, CLICKABLE, VISUAL PRESENTATION FAILED/UNSATISFACTORY

## Evidence

- `docs/uat/share2/evidence/sh14-og-barkers.png`
- `docs/uat/share2/evidence/sh14-og-sourcream.png`

## Founder verification dependency

Live WhatsApp re-check of updated OG + compact caption after Vercel deploy (agent has no WhatsApp account).
