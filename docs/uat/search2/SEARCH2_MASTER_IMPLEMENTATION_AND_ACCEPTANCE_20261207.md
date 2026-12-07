# Search 2.0 — implementation and acceptance record (7 December 2026)

## 1. Source, recovery point and branch

| Item | Value |
| --- | --- |
| Starting SHA | `0d6096a45023acfa81cb67c3443730aebcb39841` on `feat/w5-account-tab-mvp-20261207` (ACCOUNT-UX-02 final) |
| Recovery tag (annotated, pushed) | `preserve/pre-search2-mvp-20261207` → tag object `cb62f78`, peels to `0d6096a` |
| Work branch (pushed) | `feat/w5-search2-mvp-20261207` |
| Code commits | `3db6a3d6f60946c31d5b0bdbf391137e22e1bad9` (engine, filters, UI, tests), `21f56d9603420960b651675ccaf217e5ec9ba523` (home scroll reset) |
| Final SHA | The commit that adds this record (reported in the final summary) |
| Merge state | Not merged anywhere. Account, SHARE and Wave 5 refs untouched. No force-push, reset or clean. |
| Backend deployment | None. No proxy, no new SDK, no native module. |

## 2. Baseline behaviour (before)

Evidence: `evidence/before-01…05`.

- Remote search ran on every 300 ms debounce, so typing could exceed Open Food Facts' search limit (10 requests per minute).
- The result limit was divided across six sources, so Open Food Facts returned about 4 rows. Beauty, pet-food and general-product catalogues were queried for the food journey. A USDA key was read from `EXPO_PUBLIC_*`, which is bundle-exposed.
- "pesto" returned 5 foreign products with no image or brand. Every failure looked like "no results".
- Filters: a raw Rveel Score range on `trust_score`, Eco-Score, and a free-text "Country / origin" box that compared `en:nz` with `en:new-zealand` (never matched). "Allergen-free" treated missing allergen data as qualifying. Gluten-free and dairy-free were inferred from absent allergens, lactose-free counted as dairy-free, and the certification filter fell back to organic labels.
- Fixed 50 px top padding instead of safe-area insets.

## 3. Results by workstream

| Workstream | Result |
| --- | --- |
| SEARCH-01 experience | "Search" header with safe-area insets. Field "Search product, brand or barcode" with search icon, spinner, clear button, keyboard Search action and accessibility labels. Home: intro, Scan shortcut, browse with filters, 5 recent products, 5 favourites, empty lines. Result cards show photo (safe placeholder), name, brand, barcode, source pill, favourite and recent markers, then either the settled published score or "Tap to see the current Rveel assessment". Results open `Result` in the Search stack with the exact barcode. |
| SEARCH-02 engine | Device matching while typing (no network). Catalogue search only on Search/Enter, filter apply, retry or load more. Request ids, abort of superseded requests, 12 s timeout, one retry with backoff for 5xx and dropped connections, 429 cool-down honouring Retry-After, a client throttle of 8 searches per 60 s, a 10-minute in-memory cache of 40 entries, and NetInfo offline detection. Barcodes: GTIN-8/12/13/14 and UPC-E; leading zeros kept; partially typed codes are "incomplete" and never sent; exact lookup via `/api/v2/product/{code}.json`. Outcomes: ok, partial, no matches, offline, timeout, rate limited, unavailable, invalid barcode (length or check digit), unknown barcode. |
| SEARCH-03 ranking | Tiers: 1 exact barcode, 2 exact name, 3 strong name and brand, 4 prefix or phrase, 5 partial or token, 6 weaker. Ties: favourite, recent (newest), match position, name length, name, canonical key. Provider identity never boosts. De-duplication on the GS1 14-digit key, so the same GTIN merges while packaging indicators stay distinct. The catalogue identity is kept whole; device rows add context only. |
| SEARCH-04 filters | Product information: Sold in (catalogue market, 6 markets), Nutri-Score A–E, NOVA "up to N". Recorded labels: organic, vegan, gluten-free, dairy-free, palm-oil-free, matched on catalogue label tags only. Your products: previously scanned, favourites. Rveel assessment: explained as unavailable for search. Market, labels and Nutri-Score are sent to Open Food Facts as source-side tags (count covers them); NOVA and device filters say they apply to loaded results only. Draft editing with Show results / Close / Reset, filter count, removable chips, filtered-empty state with Clear filters. No Premium upsell while Premium is off. |
| SEARCH-05 layout | Compact 64 px rows, https-only images with placeholder until loaded or on error, "Load more results" up to 10 pages with duplicate suppression, end-of-results line. The catalogue count reads "Open Food Facts lists N matches"; it never claims Rveel can assess them. |
| SEARCH-06 states | First visit, typing with device matches, incomplete and invalid barcode, loading, results, partial, no matches, offline, timeout, rate limited, unavailable, unknown barcode, filtered-empty, no recents or favourites, loading more, load-more failure, retry. Results are shown only for the exact query and tag filters they were requested with. Screen-reader announcements on result changes; dynamic font tested at 1.3×. |

## 4. Files

New: `src/search/{searchText,searchBarcode,searchTypes,searchRanking,searchCandidates,searchController,useProductSearch}.ts`, `src/components/search/SearchResultCard.tsx`, `src/__tests__/unit/search/*.test.ts` (5 files).

Rewritten: `app/search.tsx`, `src/components/AdvancedSearchFilters.tsx`, `src/services/productSearchService.ts`, `src/utils/searchFilterUtils.ts`, the `search` block of `src/i18n/locales/en.json` (no other locale block changed; `search.error` kept verbatim).

Updated test: `src/__tests__/unit/app/searchErrorPresentation.test.ts` (control re-proved, see §7).

Unchanged: scoring, Rateability, Confidence, publication, Evidence Authority, Claims, contributions, SHARE, Account, Privacy & Data, auth, subscription, `listPublishedScore.ts`, stores, navigation, `.env*`, `app.config.js`.

## 5. API contracts used

| Purpose | Endpoint | Notes |
| --- | --- | --- |
| Free text (+ tags) | `GET /cgi/search.pl?action=process&search_terms&search_simple=1&json=1&page&page_size=24&fields&tagtype_i&tag_contains_i=contains&tag_i` | Read host from `offProductReadHost` |
| Structured browse | `GET /api/v2/search?countries_tags&labels_tags&nutrition_grades_tags&sort_by=unique_scans_n&page&page_size&fields` | No free text |
| Exact barcode | `GET /api/v2/product/{code}.json?fields` | 404 with `status: 0` means unknown |

Rows with `product_type` other than `food` are dropped. Live note: during acceptance Open Food Facts returned intermittent 503s on both search endpoints (also from the PC with curl) while the product endpoint answered 200; the app showed "Catalogue unavailable" and recovered on Try again.

## 6. Safety decisions and change classification

- **AMBER, surfaced: `src/services/productSearchService.ts`** (external-source interaction). Touches INV-PV-1 and INV-PV-2 (provenance: each row names its single identity source, with no blended identity) and INV-DM-1 (no reactivation: non-food catalogues and USDA are registered but not queried). It is read-only, never scores, publishes or writes evidence, and opening a product uses the existing Result route. The governed outcome for the same evidence is unchanged (INV-SC-5).
- **Published score only (INV-SC-4, SC-6, SC-7, SC-8):** rows hold `listPublishedOverallScore` or null. No `trust_score`, `ecoscore` or internal score is read in Search presentation. Persisted favourites have no publication snapshot, so they correctly show no score after a reload.
- **USDA disabled:** a key would have to ship as `EXPO_PUBLIC_*`. Re-enable only behind a protected server-side proxy (founder decision).
- **Dormant, documented in `searchFilterUtils.ts`:** allergen-free (always false), verified certification (governed identity only; organic labels never qualify), published score range (no published index; fails closed for NR, Checking or missing), Green-Score / Eco-Score (retired display), "Local" (no verified definition).
- **Premium:** `MVP_RUNTIME.subscriptionAndPaywall = false` unchanged. The paywall modal mounts only when that gate is on; filters are fully available while it is off.
- **Dev-only provider fixture:** `EXPO_PUBLIC_SEARCH_PROVIDER_FIXTURE` (`slow`, `fail`, `ratelimit`) is read only under `__DEV__`; release builds use the real transport.

## 7. Tests

- New: 88 tests in 6 suites covering exact barcode and leading zeros, name, brand and barcode ranking, order independence, stale responses, cancellation, retry, device and offline, failure versus no matches, partial, duplicates, food versus non-food, pagination and filter scope, unknown allergen data, gluten and dairy semantics, certification, market versus origin, published score with NR and Checking, filter Apply/Close/Reset contract, Result navigation, Premium gate, malformed upstream data, 429 and throttle, 503 retry, timeout, USDA disabled, full page size.
- `searchErrorPresentation.test.ts`: the old test pinned removed code. Its control is re-proved: every provider failure renders failure copy, "no matches" renders only for `no_matches`, a partial failure keeps results with a notice, and `search.error` copy is unchanged.
- TypeScript: `npx tsc --noEmit -p .` passes.
- Full Jest: 221 suites, 2371 tests; 7 suites / 10 tests fail, all pre-existing baseline failures (materializeFrozenBenchmarkAttribution, csvDatabaseService, e2e/truscoreEndToEnd, integration/userContributionE2E, scanningWorkflow, productLookup, and the consumerPillarNomenclature share-content case). No new failures.

## 8. Pixel 5 acceptance (Expo Go, Android emulator)

| Check | Result | Evidence |
| --- | --- | --- |
| Home, intro, Scan shortcut, browse entry | Pass | `after-01`, `after-29` |
| Typing shows device matches only | Pass | `after-02` |
| Name search "barker" (190 matches, Barker's first) | Pass | `after-03` |
| Brand search "meadow fresh" | Pass | `after-06` |
| Load more appends page 2 | Pass | `after-04`, `after-05` |
| Barcode incomplete, then lookup row | Pass | `after-07`, `after-08` |
| Fresh Basil Pesto 9417606000470 exact; opens Result; Back returns to results | Pass | `after-09…11` |
| Sour Cream 9414997006678 | Pass | `after-12` |
| Barker's 9414732208565 settled Rated 60 shows "Rveel Score 60" | Pass | `after-03`, `after-27` |
| Valid unknown barcode 9429999999996 | Pass | `after-13` |
| Bad check digit 9429999999995 (no request) | Pass | `after-14` |
| No-match name "qzxvplomb" | Pass | `after-15` |
| Filter sheet sections, Sold in NZ + Labelled dairy-free browse with chips | Pass | `after-16…19` |
| Sour Cream (empty allergen data) excluded by Labelled dairy-free | Pass | `after-20` |
| Offline keeps device matches; retry after reconnect | Pass | `after-21`, `after-22` |
| Slow provider fixture: loading then timeout | Pass | `after-23`, `after-24` |
| Live Open Food Facts 503 then recovery | Pass | `after-25`, `after-26` |
| NR product favourite shows no number | Pass | `after-27` |
| Favourite not in history matches | Pass | `after-28` |
| Font scale 1.3 | Pass | `after-30` |

Defects found and fixed during acceptance: blank image slot while loading (placeholder now shows until load); filter sheet double top inset on Android (modal now draws under system bars with its own safe-area provider); device-context staleness after favouriting (context refreshed at render); empty-state copy suggesting "load more" when nothing remains; home scroll offset after history clear (`21f56d9`).

Observed, not changed (outside scope): Privacy & Data "Clear History" confirmation shows "Success / Success".

Not tested: iOS / TestFlight. The app follows its own theme setting, not system dark mode.

Emulator state left: Search tab on the normal Metro bundle (no fixture), Wi-Fi and data on, font scale 1.0, night mode off. Test scan history was cleared for the favourite-not-in-history check; two favourites remain.

## 9. Rollback

No backend or data migration. To roll back, check out the tag `preserve/pre-search2-mvp-20261207` (or keep using `feat/w5-account-tab-mvp-20261207`, which never received these commits). Reverting `21f56d9` and `3db6a3d` on this branch restores the previous Search with no other effect.
