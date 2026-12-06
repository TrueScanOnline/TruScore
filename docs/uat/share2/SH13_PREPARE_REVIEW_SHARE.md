# SH-13 — Prepare / Review & Share UX

**Branch tip:** resolve with `git rev-parse HEAD`  
**Scope:** sender ShareModal only. Backend / OG / App Links unchanged.

## Before → after

| Before | After |
|---|---|
| One long modal: full story card + three primary actions + presets + platform grids | Two steps: **Prepare** then **Review & Share** |
| Competing Share link / Share image / Copy | One primary CTA per step; Copy is secondary |
| Image formats always visible | Formats only when **Post a card image** selected |
| Preview rebuilt independently at handoff | One `PreparedSharePayload` object drives Review + handoff |

## Changed files

- `src/components/ShareModal.tsx` — two-step UI
- `src/features/sharing/preparedSharePayload.ts` — prepared object
- `src/i18n/locales/en.json` — SH-13 copy
- `src/__tests__/unit/features/sharing/preparedSharePayload.test.ts`
- `src/__tests__/unit/components/shareImageCaptureGate.test.ts` — image URL resolver wiring

## Product identity (`9414732208565`)

Verified against OFF + product-preview API:

- `brands`: **ANATHOTH FARM**
- `product_name`: **Barker’s THREE BERRY jam**
- Image is the OFF front photo for that barcode (Anathoth packaging)

**Outcome:** legitimate source mapping, not a projection bug. Prepare shows brand + name. No invented substitute image.

## Emulator evidence

`docs/uat/share2/evidence/sh13-share-prepare.png`  
`docs/uat/share2/evidence/sh13-share-review-link.png`  
`docs/uat/share2/evidence/sh13-share-review-image.png`  
`docs/uat/share2/evidence/sh13-share-image-story.png`  
`docs/uat/share2/evidence/sh13-share-packetClaims-review.png`  
`docs/uat/share2/evidence/sh13-share-confirm-handoff.png`
