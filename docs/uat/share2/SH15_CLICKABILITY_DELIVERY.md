# SH-15 — Clickability and delivery verification

**Checkpoint:** `9cac2af`  
**Scope:** copy clarity, telemetry honesty, bounded image+URL probe. No SHARE redesign.

## Choices preserved

1. **Post a card image** (default) — full Rveel PNG; image itself not clickable  
2. **Send a clickable product preview** — HTTPS + branded OG where supported  

## Combined image + URL

`COMBINED_IMAGE_PLUS_URL_SUPPORTED = false`  
Expo `Sharing.shareAsync` is image-only; RN `Share.share` is text/URL. No new SDKs.

## Telemetry

- Image handoff `has_url: false`  
- `shareAsync` return → outcome `unknown` (not proven delivery)

## Recipient notes

- WhatsApp: founder pre-SH-14: image received not clickable; link clickable with OG visual issue (fixed in SH-14). Post-SH-15 WhatsApp re-tap: founder verification if account available.  
- Google Messages / iMessage: external when second device/account unavailable.
