# History 2.0 — master implementation and acceptance record (7 December 2026)

Repository `TrueScanOnline/TruScore`, worktree `C:\Rveel-W5-Unified-Live-Dev-20261203`.

## 1. Approved Search 2.0 checkpoint

| Item | Value |
| --- | --- |
| Approved Search SHA | `180c863cdc19b592f57e92b8b2a7cd86809c9296` on `feat/w5-search2-mvp-20261207` |
| Immutable tag | `approved/search2-mvp-20261207` (annotated, tag object `6ac1f38a20edecfd26ca5cfc2ffae7155182ce64`) |
| Remote verification | `git ls-remote origin` shows `refs/tags/approved/search2-mvp-20261207^{}` = `180c863…`; remote Search branch still `180c863…` |
| Preserve tags still present | `preserve/pre-search2-mvp-20261207`, `preserve/account-mvp-pre-polish-20261207`, `preserve/pre-account-mvp-20261207` |
| History branch | `feat/w5-history2-mvp-20261207`, created from the tag and pushed |

No merge, rebase, reset, force-push or destructive clean was performed.

## 2. Baseline behaviour (before)

`app/history.tsx` at `180c863`: title "Scan History"; ambiguous "Clear" header action; fixed `paddingTop: 60`; a single flat list with elapsed-time labels ("2h ago"); search over name and barcode with a separate name/date sort pair; products without a name rendered as "Loading..."; empty state "No Scan History". No per-row removal, no favourites filter, no date grouping, no guard against malformed barcodes being opened. The store had no single-row removal, and start-up loading could race with a product view recorded before loading finished. Evidence: `evidence/before-01-empty-old-design.png` (the founder's emulator History was already empty).

## 3. Source changes

Code commit `feafd7afac4eb2168ab198e4ec19e45edb82032c`.

| File | Change |
| --- | --- |
| `app/history.tsx` | Rewritten screen: header "History", subtitle, Clear history, local search, All products / Favourites filter, Recent / A–Z sort sheet, count line, date sections, row overflow menu, confirmed removal and clear, loading, empty, cleared, no-favourites and no-match states, Scan a product action. |
| `src/components/history/HistoryProductRow.tsx` (new) | Row: thumbnail or placeholder, name or "Product name unavailable", barcode, Favourite badge, last viewed time, open chevron, separate overflow button. Malformed rows show "This barcode can't be opened" and do not navigate. |
| `src/history/historyView.ts` (new) | Pure logic: entry building, local-calendar grouping (Today, Yesterday, Earlier this week, Older, Date unavailable), labels, case-insensitive trimmed search, favourites intersection, sorting. Images only from an in-memory favourite's `https` photo via `safeImageUrl`; no per-row network. |
| `src/store/useScanStore.ts` | Same contract `{barcode,timestamp,productName}`, key `@truescan_history`, `MAX_HISTORY_ITEMS = 100`, revisit moves to top. Adds `historyLoaded`, `removeHistoryItem` and a serial operation queue behind start-up loading. Unreadable or non-list stored values are not overwritten. |
| `src/i18n/locales/en.json` | `history` block only. `clearHistoryMessage` (used by Privacy & Data and settings) unchanged. |
| Tests (new) | `useScanStore.history2.test.ts` (16), `historyView.test.ts` (25), `historyScreenContract.test.ts` (14). |

Not changed: Search 2.0, Account, Result, SHARE, Evidence Authority, Privacy & Data, Favourites tab, `MVP_RUNTIME.subscriptionAndPaywall = false`. History shows no score, publication state, confidence or score colour.

## 4. AMBER analysis — `src/store/useScanStore.ts`

The file is not named in Doctrine §6.2. It was treated as AMBER because the History store is shared by Result (records views), Search 2.0 (recent products), Account (count) and Privacy & Data (clear).

| Question | Answer |
| --- | --- |
| Invariants touched | None of INV-SC, INV-RA, INV-CF, INV-EA or INV-PE. History stores no score, state or evidence. |
| Governed outcome for the same evidence | Unchanged. Result still records a view only after a successful product load and removes provisional rows on failure, in the same order (contract test). |
| Storage contract | Unchanged fields, key and cap. No new fields, no migration. |
| Removal scope | `removeHistoryItem` and `clearHistory` write only `@truescan_history`. No `clear()` or `multiRemove`. Favourites, product cache, contributor credentials, Evidence Authority records, outbox and share records are untouched (unit test, plus device hashes identical before and after). |
| Concurrency | Add, remove and clear run one at a time after loading. A slow earlier write cannot restore a removed row, and a view recorded after Clear history is kept. Proven control: with the queue disabled, two concurrency tests fail. |
| Failure | Unreadable stored data is left in place and not overwritten. A storage error does not block later operations. |

## 5. Automated tests

| Run | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | Pass |
| Focused (`unit/history`, `unit/store`, `unit/account`, `unit/search`) | 11 suites, 185 tests, all pass |
| Full Jest | 224 suites / 2,426 tests; 7 suites / 10 tests fail |
| Search 2.0 baseline | 221 suites / 2,371 tests; 7 suites / 10 tests fail |
| New regressions | None. The difference is the 3 new suites and 55 new tests. |

Inherited failures (unchanged): `materializeFrozenBenchmarkAttribution` (1), `csvDatabaseService` (1), `e2e/truscoreEndToEnd` (2), `integration/userContributionE2E` (1), `scanningWorkflow` (1), `productLookup` (3), `consumerPillarNomenclature` share-content case (1).

Corrected during testing: the overflow label "Open product" tripped the locale pillar-name guard (`consumerPillarNomenclature`), so it now reads "View product". The guard was not changed.

## 6. Pixel 5 verification (Android emulator, Expo Go, Metro)

Destructive and data-heavy checks used a verified backup and restore of the Expo Go storage database. The founder's original History (absent) was restored afterwards, and the hashes of protected keys (contributor credentials v1 and v2, outbox, contribution evidence, packet sessions, share records, Share 2.0 funnel, favourites, settings) were identical before and after. The only added key is `@rveel_evidence_snapshot_v1:…:9414997006678`, which Result caches itself when a product is opened. The clock was set to Thursday temporarily for the "Earlier this week" check and automatic time was then restored.

| Screenshot (`evidence/`) | Shows |
| --- | --- |
| `before-01-empty-old-design.png` | Old design |
| `after-01-empty.png` | Empty state with Scan a product |
| `after-02-one-product.png`, `after-03-several-recent.png` | Genuine Result views recorded; Today grouping |
| `after-04-yesterday-legacy-malformed.png`, `after-05-undated.png` | Yesterday, unnamed legacy row, malformed barcode, date unavailable |
| `after-06`…`after-08` | Search by name, by barcode, no match |
| `after-09-favourites-filter.png` | Favourites ∩ History only |
| `after-10-sort-sheet.png`, `after-11-name-sort.png` | Sort sheet; Name A–Z without headings |
| `after-12`…`after-14` | Open from History → Result → Back keeps query and sort |
| `after-15`…`after-18` | Overflow menu, remove confirmation, removed, malformed row menu (no open) |
| `after-19-account-count.png`, `after-21-favourites-tab-intact.png` | Account count and Favourites tab consistent |
| `after-20-after-restart.png` | Persistence after app restart |
| `after-22-clear-confirm.png`, `after-23-cleared.png` | Clear history confirmation (favourites unaffected, nothing deleted from servers); cleared state |
| `after-25-100-older.png`, `after-26-100-bottom.png` | 100 rows, older dates, last row clears the tab bar |
| `after-27`…`after-31` | Dark Mode: list, filter, menu, empty filter states |
| `after-32`…`after-34` | Text size 1.3× |
| `after-36-thursday-earlier-this-week.png` | "Earlier this week" grouping |
| `after-37-overflow-menu-view-label.png`, `after-38-view-product-result.png` | Final "View product" label opens Result |
| `after-39-final-history-screen.png` | Final state left on device |
| `obs-01-search-statusbar-after-result.png` | Observation below (Search also affected) |

Earlier menu screenshots (`after-15`, `after-18`, `after-29`, `after-33`) show the pre-correction label "Open product".

## 7. Observations and limitations (not changed)

- iOS / TestFlight not checked; Android emulator only.
- After returning from Result, the status bar can appear faded. This is inherited from Result's status bar handling and also appears on Search (`obs-01`).
- Search 2.0's recent list places a future-dated (clock-skewed) row first; History keeps such rows under Today.
- Favourites restored after an app restart carry no image, so History shows placeholders; thumbnails appear only for favourites with an `https` photo in the current session.
- Privacy & Data shows a pre-existing "Success / Success" alert after clearing (out of scope).
- History is device-local; there is no sync, export or server deletion.

## 8. Recovery

- Approved Search: tag `approved/search2-mvp-20261207` → `180c863…` (branch `feat/w5-search2-mvp-20261207` untouched).
- History: revert the History commits on `feat/w5-history2-mvp-20261207`, or branch again from the tag.
- Not merged into the UAT integration branch. No backend deployment, native build or force-push.
