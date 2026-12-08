# No Product Found 2.0 — master acceptance

Date: 8 December 2026  
Branch: `feat/w5-no-product-found2-20261208` (pushed, **NOT MERGED**)  
Starting HEAD: `a2ebb4ae5e1f5099f919246e3165153dcaf21901`  
Preservation tag: `preserve/pre-no-product-found2-20261208` → that SHA  
Approved Favs tag (untouched): `approved/favourites2-1-mvp-20261208` → `93823364eab79f86e41baab86008f91d3e3275f0`  
Implementation SHA: `beebb33923c0ea631dd84ccc0192739000de4b5c`
Final docs SHA: `9f532c2c77f5191abe9ff0f4e71561f5842c20bf`

No backend deployment, no native build, no merge into UAT. Premium/paywall gates remain disabled.

## Classification (Doctrine v0.3)

| Area | Class | Why |
| --- | --- | --- |
| `ProductRecoveryState.tsx` presentation | **GREEN** | Recovery chrome, cards, illustration, copy only. |
| `productRecoveryCopy.ts` / contact helper | **GREEN** | Presentation classification and mailto builder. No score/publication mutation. |
| Result recovery action switch (`app/result/[barcode].tsx`) | **AMBER** | Removed `open_food_facts` → `handleContribute()` from the recovery switch so the consumer recovery surface cannot open an external catalogue. Scan / Search / Try again / Back navigation preserved. Does not change Rateability, Evidence Authority, scoring or product identity. |

Invariants protected: INV-EA-4 (no ManualProductEntry / saveManualProduct / `/api/manual-products` / legacy local scoring from recovery); no fabricated scores; offline not classified as absence; invalid barcodes get no contribution invite.

## Outcomes

1. **Absent hero** — exact copy: `Oops… this is a little embarrassing.` / `We couldn't find any information about this product just yet.` with barcode and puzzle illustration.
2. **Contribution card** — `Help us fill the gap` with packaging-detail guidance; no external database names or links.
3. **Contribution transport** — when `productIdentity.supportEmail` is a valid Rveel inbox: `Send us product details` opens mailto (composer only; no success claim). When unconfigured: honest “channel being prepared” copy. Future native intake seam: `rveel.nativeNewProductIntake.v1` (inactive).
4. **Explore card** — `Keep exploring` with `Scan another product` → Scan tab and `Search for a product` → Search 2.0.
5. **Distinct states** — invalid / technical (`We couldn't check this product right now.` + Try again) / absent / limited preserved.

## Files changed

- `src/components/productRecovery/ProductRecoveryState.tsx`
- `src/components/productRecovery/productRecoveryCopy.ts`
- `src/components/productRecovery/productRecoveryContact.ts` (new)
- `app/result/[barcode].tsx` (recovery action switch only)
- `src/__tests__/unit/result/productRecoveryStates.test.ts`
- `docs/uat/no-product-found2/*`, `docs/uat/UAT_INTEGRATION_SHA_LIST.md`

## Automated tests

- `tsc --noEmit`: clean.
- Focused `productRecoveryStates`: **22 passed**.
- Full Jest: **231** suites, **2539** tests; **2529 passed**, **10 failed** across the same **7** inherited suites. No new regressions.

## Pixel 5 evidence

Founder Expo Go data was not isolated or erased. Screenshots under `docs/uat/no-product-found2/evidence/`:

| Check | Result | Evidence |
| --- | --- | --- |
| Absent hero + barcode | PASS | `npf-06-lookup.png`, `npf-07-absent-hero.png`, `npf-13-absent-clean.png` |
| Contribution preparing (no support email on device) | PASS | `npf-08-contribution-explore.png` |
| Scan another → Scan | PASS | `npf-09-scan-another.png` |
| Search for a product → Search 2.0 | PASS | `npf-14-search-nav.png` |
| Dark / larger text attempts | Partial | `npf-15-dark.png` (absent content); font/offline paths hit Expo reload friction — covered by unit contracts |
| No Open Food Facts on recovery UI | PASS | UI dumps + source contracts |
| Configured mailto destination | PASS (unit) | Device Expo Go had no configured support email → preparing copy shown honestly |

## Outstanding governed dependency

**Native Rveel new-product intake** (Evidence Authority admission route for unknown products) is **not** built. Requires separate founder-approved architecture. Until then, only optional support-email composer or preparing copy is offered.

## Rollback

```text
git checkout preserve/pre-no-product-found2-20261208
```
