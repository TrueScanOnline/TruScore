# Favourites 2.0 / 2.1 — implementation and acceptance

Date: 8 December 2026  
Branch: `feat/w5-favourites2-mvp-20261208` (pushed, **NOT MERGED**)  
Approved first-run starting SHA: `ccd60bd4dee8aff3d27c801478c315ad5b7295af`  
First-run approval tag: `approved/first-run-experience-mvp-20261208` (remote verified → that SHA)  
**Favourites 2.1 approval tag:** `approved/favourites2-1-mvp-20261208` → `93823364eab79f86e41baab86008f91d3e3275f0` (remote verified)  
Final approved Favs 2.1 SHA: `93823364eab79f86e41baab86008f91d3e3275f0`

No backend deployment, no native build, no merge into UAT. Premium/paywall gates remain disabled (`MVP_RUNTIME.subscriptionAndPaywall = false`).

---

## Favourites 2.0 (baseline)

Verified starting SHA for Favs 2.1: `d57a60b48c4bbaa55ca33b386b84fdf0780efb42`  
Preservation tag: `preserve/favourites2-pre-visual-sort-20261208` → that SHA.

### Classification (Doctrine v0.3)

| Area | Class | Why |
| --- | --- | --- |
| `useFavoritesStore` shared persistence | **AMBER** | Shared consumer store used by Result, Search, History, Account and Privacy & Data. Public API preserved. Serialised writes. Exact barcode identity preserved. |
| Favs UI (`app/favourites.tsx`) | GREEN | Presentation and local organisation only. |
| Lists / notes / Shopping | GREEN | Device-local. Never sent to EA / OFF / SHARE / scoring. |
| Score display | GREEN / fail-closed | Legacy `trustScore` may exist on disk; never written on new saves; never shown as published score. |

### Favs 2.0 commits

| SHA | Summary |
| --- | --- |
| `37e2528b999fdf97cadf563b41c3d8099ac0bc6d` | Favourites 2.0 store, lists, shopping, notes and Favs UI |
| `1a0b989b3ad988ca91dc361b1d63724ce39dfbb6` | Avoid Open pillar-name leak in accessibility label |
| `13ba138f34df141eda4d3ee5d59dd4788c95c74b` | Acceptance record, Pixel 5 evidence and SHA list |
| `d57a60b48c4bbaa55ca33b386b84fdf0780efb42` | Fill Favourites 2.0 closure SHAs |

Favs 2.0 Pixel evidence: `docs/uat/favourites2/evidence/fv-01` … `fv-08`.

---

## Favourites 2.1 — floating modals, advanced sorting, cards

### Classification

| Area | Class | Why |
| --- | --- | --- |
| Floating dialogs + Favs card presentation | **GREEN** | Centred modal chrome, card layout, icons. No governed outcome change. |
| Advanced sort model (`favouritesSort.ts`) | **GREEN** | Pure presentation ordering of the current list/search set. |
| Publication display/sort helpers (`favouritesPublication.ts`) | **AMBER** (consumer) | Reads only settled `_publication.<pillar|overall>.publishedScore` / `listPublishedOverallScore`. Fail closed. Never `trust_score` / breakdown / internal / legacy `trustScore`. |
| Cache overlay enrichment | **AMBER** (consumer) | Read-only on-device cache match by exact barcode. Publication merged in memory only. Image URL may be persisted as display metadata. No network bulk score. |
| Sort preference key `@rveel_favourites_sort_ui_v1` | **GREEN** | Separate lightweight UI preference. Not global settings. |
| `enrichImageUrls` on store | **AMBER** | Display-metadata persistence only; no score fields written. |

### Outcomes

1. **Floating modals** — reusable `FavouritesFloatingDialog` (centred card, dimmed backdrop, close control, fade/scale, KeyboardAvoidingView). Applied to Sort, Manage, product actions, Manage Lists, Edit Note, Create/Rename List. Backdrop dismiss blocked when note/list edits are dirty; Android Back closes top dialog.
2. **Advanced sorting** — metric + direction config; Personal / Rveel Scores / Product Information / Shopping groups; Apply vs Cancel; coverage copy; missing values last; barcode tie-break; preference persisted on `@rveel_favourites_sort_ui_v1`.
3. **Cards** — image thumb (contain) beside name; second line `barcode · Rveel Score N/100` | `Not Rated` | `Checking` | `Assessment unavailable`; brand secondary; notes preserved.

### Favs 2.1 commits

| SHA | Summary |
| --- | --- |
| `62a66b83d947d41d7a7497657f764ece6de22700` | Floating modals, advanced publication-safe sorting and score cards |
| `20d1d9ff2bfad0e38f00a1533ba5637ab18342c3` | Acceptance record, Pixel 5 evidence and SHA list |
| `bc1e002c3146e276f8c2429c784623ced9e8c062` | Fill Favourites 2.1 closure SHAs |
| `93823364eab79f86e41baab86008f91d3e3275f0` | Require settled publication before overall sort score (**approval lock**) |

Founder approval includes the settled-overall-sort publication-safety correction: `favouritesPublishedOverallSortValue()` returns null unless `_publication.settled === true`, then uses `listPublishedOverallScore()` unchanged.

### Changed files (2.1)

- `src/components/favourites/FavouritesFloatingDialog.tsx` (new)
- `src/favourites/favouritesPublication.ts` (new)
- `src/favourites/favouritesSort.ts` (new)
- `src/favourites/favouritesDisplayEnrichment.ts` (new)
- `src/favourites/favouritesModel.ts` (legacy sort retained)
- `src/store/useFavoritesStore.ts` (`enrichImageUrls`)
- `app/favourites.tsx`
- `src/i18n/locales/en.json`
- `src/__tests__/unit/favourites/favouritesSortAndPublication.test.ts` (new)
- `docs/uat/favourites2/*`, `docs/uat/UAT_INTEGRATION_SHA_LIST.md`

### Automated tests

- `tsc --noEmit`: clean.
- Focused favourites suites: **34 passed** (after settled-overall-sort regression).
- Full Jest (approval lock): **231** suites, **2533** tests; **2523 passed**, **10 failed** across the same **7** inherited suites. No new regressions.

### Pixel 5 device acceptance (2.1)

Isolated Expo Go storage with a 12-product fixture set (published scores including **0**, NR, Checking, missing publication, Nutri/NOVA/Eco grades, images and missing images, long name, Shopping + custom lists, leading-zero barcode). Fixtures were never written into founder production data.

Founder backup restored after testing: SHA-256 `dfc6fa66…b321`, `HASHES_IDENTICAL`. Font scale and night mode returned to defaults; Wi-Fi re-enabled. Metro and Pixel 5 left on Favs.

| Check | Result | Evidence |
| --- | --- | --- |
| Centred Sort dialog + Apply/Cancel | PASS | `fv21-02-sort-dialog.png`, `fv21-07-sort-footer-visible.png` |
| Overall highest / lowest + published zero | PASS | `fv21-03-sorted-overall.png`, `fv21-11-overall-lowest.png` (`Rveel Score 0/100`) |
| Coverage copy / unavailable metrics | PASS | Sort dialog dumps (9–11 of 12) |
| Assessment unavailable (no publication) | PASS | `fv21-19-unavailable-nr.png` (`0012345600001 · Assessment unavailable`) |
| Checking status | PASS | `fv21-16-unavailable-statuses.png` |
| Manage + product action floating dialogs | PASS | `fv21-05-manage-dialog.png`, `fv21-12-product-actions.png` |
| Edit note + Android Back | PASS | `fv21-13-edit-note.png`, `fv21-14-android-back.png` |
| Shopping filter + checkboxes | PASS | `fv21-15-shopping.png` |
| Dark mode / 1.3× font / offline view | PASS | `fv21-17-dark.png`, `fv21-18-font13.png`, `fv21-20-offline.png` |
| Sort preference across restart | PASS | Persisted `Rveel Score · lowest` after relaunch |
| Exact barcode / leading zeros | PASS | `0012345600001` row |
| Founder restore | PASS | `HASHES_IDENTICAL`, `fv21-21-restored-founder.png` |

### Known limitations (2.1)

- **iOS TestFlight:** not checked.
- Remote product thumbnails depend on network/CDN reachability from the emulator; failed loads show the polished cube placeholder (no fabricated photos).
- Older favourites without a settled in-memory/cache publication show **Assessment unavailable**; sorting by score places them last. No global published-assessment index (not authorised).
- Eco-Score sort uses catalogue field `ecoscore_grade` labelled as catalogue Eco-Score (not a Rveel Planet score). Green-Score rename is not claimed.
- Sort coverage is local qualifying data only, not a catalogue-wide assessment claim.

### Rollback

```text
git checkout preserve/favourites2-pre-visual-sort-20261208
# or revert Favs 2.1 commits on feat/w5-favourites2-mvp-20261208
```

Lists key `@rveel_favourite_lists_v1` and sort UI key `@rveel_favourites_sort_ui_v1` can be removed safely; favourites array remains readable by the previous application.
