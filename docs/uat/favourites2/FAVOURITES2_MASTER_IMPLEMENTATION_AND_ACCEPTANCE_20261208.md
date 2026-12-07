# Favourites 2.0 — implementation and acceptance

Date: 8 December 2026  
Branch: `feat/w5-favourites2-mvp-20261208` (pushed, **not merged**)  
Approved first-run starting SHA: `ccd60bd4dee8aff3d27c801478c315ad5b7295af`  
Approval tag: `approved/first-run-experience-mvp-20261208` (remote verified → that SHA)

No backend deployment, no native build, no merge into UAT. Premium/paywall gates remain disabled.

## Classification (Doctrine v0.3)

| Area | Class | Why |
| --- | --- | --- |
| `useFavoritesStore` shared persistence | **AMBER** | Shared consumer store used by Result, Search, History, Account and Privacy & Data. Changes preserve the public API (`favorites`, `addFavorite`, `removeFavorite`, `isFavorite`, `clearFavorites`, `initializeStore`) and the readable `@truescan_favorites` array. Writes are serialised (History 2.0 pattern) so stale reads cannot restore removed items. Exact barcode identity (leading zeros / packaging-level codes) is preserved. |
| Favs UI (`app/favourites.tsx`) | GREEN | Presentation and local organisation only. |
| Lists / notes / Shopping | GREEN | Device-local personal organisation. Never sent to Evidence Authority, OFF, SHARE, scoring or contribution payloads. |
| Score display | GREEN / fail-closed | Favs cards do not show numbers. Legacy `trustScore` may exist on disk for old-app compatibility but is never written on new saves and never shown as published score. |

Invariants protected: no unpublished score leakage; no EA/outbox/credentials clearing; History and Search membership continue to read `favorites` barcodes; Privacy `clearFavorites()` clears favourites + notes + list memberships and rebuilds the built-in Shopping shell.

## Legacy storage compatibility

- Key `@truescan_favorites` remains a JSON **array** of objects.
- Required legacy fields: `barcode`, `productName`, `addedAt`; optional legacy `trustScore` is read only.
- Optional Favs 2.0 fields: `brand`, `imageUrl`, `note`, `listIds`, `shoppingChecked`.
- Separate versioned key `@rveel_favourite_lists_v1` for list definitions (`version: 1`, permanent Shopping id `shopping`).
- Malformed rows are skipped; valid rows are kept.

## Changed files

- `src/favourites/favouritesModel.ts` (new)
- `src/store/useFavoritesStore.ts`
- `app/favourites.tsx`
- `app/result/[barcode].tsx` (honest save/remove failure)
- `src/features/product/cards/TruScoreCard/TruScoreCard.tsx`
- `src/screens/account/PrivacyDataScreen.tsx`
- `src/i18n/locales/en.json`
- `src/__tests__/unit/favourites/*` (new)
- `docs/uat/favourites2/*`, `docs/uat/UAT_INTEGRATION_SHA_LIST.md`

## Commits

| SHA | Summary |
| --- | --- |
| `37e2528b999fdf97cadf563b41c3d8099ac0bc6d` | Favourites 2.0 store, lists, shopping, notes and Favs UI |
| `1a0b989b3ad988ca91dc361b1d63724ce39dfbb6` | Avoid Open pillar-name leak in accessibility label |
| `13ba138f34df141eda4d3ee5d59dd4788c95c74b` | Acceptance record, Pixel 5 evidence and SHA list |

## Automated tests

- `tsc --noEmit`: clean.
- Focused favourites suites: **20 passed**.
- Full Jest: **230** suites, **2519** tests; **2509 passed**, **10 failed** across the same **7** inherited suites (`csvDatabaseService`, `truscoreEndToEnd`, `consumerPillarNomenclature`, `userContributionE2E`, `scanningWorkflow`, `productLookup`, `materializeFrozenBenchmarkAttribution`). No new failures after the accessibility-label fix.

## Pixel 5 device acceptance

Founder Expo Go storage was restored from the verified backup (`dfc6fa66…b321`) before and after testing (`HASHES_IDENTICAL` on restore). Font scale and night mode returned to defaults; network re-enabled.

| Check | Result | Evidence |
| --- | --- | --- |
| Existing favourites migrate and list | PASS (2 founder favourites) | `fv-01-list.png` |
| Local search by name | PASS | `fv-02-search.png` |
| Create custom list (Breakfast) | PASS | UI dump + chips |
| Shopping membership + note | PASS | `fv-03-note-shopping.png`, `fv-04-shopping.png` |
| Open current Result from Favs | PASS | `fv-05-open-result.png` |
| Heart remove/add on Result | PASS | dump |
| Dark mode | PASS | `fv-06-dark.png` |
| 1.3× font | PASS | `fv-07-font13.png` |
| Offline viewing / organisation | PASS | `fv-08-offline.png` |
| Empty / no-match / empty list states | Covered by UI code paths; empty All not forced (founder had 2 favs) | — |
| Privacy clear | Unit + Privacy screen result check | — |
| Large collection scroll | Not stressed beyond 2 items on device | Outstanding for denser fixture |

No fake Rveel score was shown on Favs cards.

## Known limitations

- **iOS TestFlight:** not checked.
- Invalid remote deep links: not in scope.
- One migrated favourite showed “Name unavailable” (legacy row without `productName`); barcode and open-Result still work.
- Removing a favourite and saving again starts a fresh membership (notes/lists cleared with the favourite), per product rules.

## Rollback

```text
git checkout approved/first-run-experience-mvp-20261208
# or
git revert <favs commits on feat/w5-favourites2-mvp-20261208>
```

Lists key `@rveel_favourite_lists_v1` can be removed safely; favourites array remains readable by the previous application.
