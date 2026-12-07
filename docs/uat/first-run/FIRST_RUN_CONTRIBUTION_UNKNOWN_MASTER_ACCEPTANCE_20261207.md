# First-run experience, contribution UX and unknown-product recovery — acceptance record

Date: 8 December 2026 (closure update)
Branch: `feat/w5-first-run-experience-20261207` (pushed, not merged)
Approved source: `feat/w5-history2-mvp-20261207` at `4e5f6601389cc247545fb159cbf00f417d9a77e7`, tagged `approved/history2-mvp-20261207`
Pre-closure checkpoint: `preserve/first-run-pre-acceptance-20261208` → `194dac1a8b8f6e14679ac95ab1b56ee520bc6667`

No backend deployment, no native build, no merge into UAT. `EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION` is unchanged: `"0"` in every store, preview and development EAS profile, `"1"` only in the two founder UAT profiles, and `'0'` as the `app.config.js` default. The `.env.development` Expo Go flags are unchanged.

## Commits

| Commit | What it does |
| --- | --- |
| `5b33e1f5f26c2f19216d908cd50e7be89c41a010` | Welcome, then mandatory legal acceptance, then the app. Interactive tour with anchors, spotlight, persistence and replay from Help & Support. |
| `45aef1a3465e879ed00d0af63f57600670766846` | Result shows four distinct no-product states. Removes the unknown-product manual product button. |
| `e2c84ae086be6a63f3f5b557aa7dcce5e9ede11d` | Contribution modal shows Provide information, then Review, then Submit, with the required copy, a discard confirmation and a guard against duplicate submits. |
| `6f0c2f12d3fb13b09077ef39f308beff2ec9c070` | Fixes found on device: the tour waits for scrolling to settle before measuring, large targets get an overlapping card instead of clipped text, the scan step names Enter Manually, and the Help section is called "Guided tour". |
| `6087e9218b37679ba7cfd9ec7991ffa732614f77` | Android back on the legal step returns to the welcome. |
| `194dac1a8b8f6e14679ac95ab1b56ee520bc6667` | Acceptance record, Pixel 5 evidence and SHA list (pre-closure). |
| `fd0bf24cb0cacc787e57f08f2e546be0315b9eb2` | Tutorial pauses for Enter Manually and contribution modals; Share step is demonstration-only. |
| `15ab5d32c770dc72ed229da3c5533109709251ae` | Acceptance checklist reconciled to the original 17 device requirements, with new Pixel 5 evidence. |
| `2589ecc22d75a7df9c490e83454eee5bca15443a` | Integration SHA list filled for the closure commits. |

## Change classification (Doctrine v0.3)

| Workstream | Class | Why |
| --- | --- | --- |
| WS3 first-run legal sequencing | AMBER, inside the directive's approved outcome | Touches the onboarding completion flag and legal acceptance in `useSettingsStore`. Onboarding now completes only after both acknowledgements are saved and read back. Skip skips the welcome only. Existing users keep `initialRouteName` from the persisted flag. |
| WS2 no-product recovery | AMBER, inside the approved outcome (INV-EA-4) | Changes Result orchestration only after loading has finished. Classification reads load phases and the existing `shouldShowUnknownProductPage` predicate; neither changed. A retrieval error is never presented as "we don't have it". The manual product button is retired; no stored manual products or history were deleted. |
| WS1 contribution presentation | GREEN | Presentation only. Governed notice strings are displayed unchanged (H-17), the submit body is untouched, and celebration still runs only on complete admission. |
| WS4 interactive tour | GREEN | A read-only overlay. Anchors measure layout and never change what a screen renders or does. Share and contribute targets are not interactive during the tour. Modal interruptions use `setTutorialInterruption` and never advance the step by themselves. The tour never reads a score; Result copy follows the published state only. |

Not changed: scoring, Rateability, Confidence, admission, evidence precedence, withdrawal, product identity authority, source-of-truth rules, dormant features, History, Search, Account behaviour and Share submission.

## Automated checks

- `tsc --noEmit`: clean.
- Focused suites (tutorial, onboarding, recovery states, contribution presentation): 5 suites, 77 tests, all pass.
- Full Jest: 228 suites, 2499 tests. 2489 pass. The 10 failures across 7 suites are the inherited baseline, unchanged: `csvDatabaseService`, `truscoreEndToEnd`, `consumerPillarNomenclature`, `userContributionE2E`, `scanningWorkflow`, `productLookup`, `materializeFrozenBenchmarkAttribution`.

## Original 17 device-test requirements

Storage for Pixel 5 work used a verified backup of the founder's Expo Go data (SHA-256 `dfc6fa66…b321`, 28 keys). After each isolation run the backup was restored with `HASHES_IDENTICAL`. Font scale and night mode were returned to 1.0 and off. Metro and Pixel 5 were left running for founder visual acceptance.

| # | Requirement | Result | How it was verified |
| --- | --- | --- | --- |
| 1 | Welcome appears on first run | **PASS** | Pixel 5, isolated storage. `fr-01-welcome` |
| 2 | Skip intro still requires legal acknowledgement | **PASS** | Pixel 5. Skip opens legal, not Main. `fr-02-legal-after-skip` |
| 3 | Continue requires both checkboxes | **PASS** | Pixel 5. Disabled with zero or one tick. `fr-03`, `fr-04` |
| 4 | Tutorial starts only after accepted first-run entry | **PASS** | Pixel 5. Tour offered only after both acknowledgements are saved. `fr-05-after-legal` |
| 5 | All applicable tutorial steps are reachable | **PASS** | Pixel 5. Steps 1–8 with Premium unmounted (8 of 8). `fr-05` to `fr-17`, `fr-21` |
| 6 | Skip exits safely | **PASS** | Pixel 5. Skip saves `skipped`, overlay gone, app stays open. `fr-22-after-skip` |
| 7 | Completion persists across restart | **PASS** | Pixel 5. After Start exploring, relaunch has no overlay and status `completed`. Mid-tour relaunch re-offers resume. `fr-07`, `fr-17` |
| 8 | Replay works from Help & Support | **PASS** | Pixel 5. "Take the tour again" starts Step 1. `fr-18-help-take-tour` |
| 9 | No product, camera denied and network denied paths remain usable | **PASS** | Pixel 5. Absent recovery `fr-28`; camera denied keeps Grant + Enter Manually `fr-39`; offline technical with Try again `fr-40` |
| 10 | Real Product Result and SHARE functionality remain operational | **PASS** (Result on device; SHARE not reopened) | Pixel 5 opened a real Result during the tour (`fr-10`). SHARE behaviour was not re-exercised in this closure (SHARE 2.0 unchanged; out of scope). |
| 11 | Unknown product shows the correct recovery page | **PASS** | Pixel 5. "We don't have this product yet", no manual scoring CTA. `fr-28`, `fr-41` |
| 12 | Technical network failure shows Try Again, not Product Not Found | **PASS** | Pixel 5. Offline shows "We couldn't check this product" + Try again (`fr-40`). Tapping Try again while still offline keeps the technical state. After reconnect the existing Result reload settled to Absent (`fr-41`); the Try again button itself was proven offline. |
| 13 | Legacy manual scoring is not reachable from the unknown-product flow | **PASS** | Pixel 5 absent and technical screens have no manual product / scoring CTA. `fr-28`, `fr-40`, `fr-41` |
| 14 | Enabled founder-UAT contribution journeys remain functional | **PASS** (presentation path; no submit) | Pixel 5 with guided contribution on in `.env.development`. Provide → Review UI and discard confirmation exercised without submitting. `fr-23`–`fr-27`, `fr-38` |
| 15 | Disabled public contribution routes remain disabled | **PASS** (config inspection) | Not a device store build. Verified `eas.json` sets `"0"` for production/preview/development profiles and `app.config.js` defaults to `'0'`. Only founder UAT profiles set `"1"`. |
| 16 | Premium remains off | **PASS** | Unit + runtime: `isMvpSubscriptionAndPaywallEnabled()` false; Premium tour step unmounted; device tour shows 8 steps. |
| 17 | Light/Dark, screen-size and 1.3× font accessibility | **PASS** | Pixel 5. Dark mode under the tour `fr-14`; 1.3× font `fr-30`–`fr-32`; light Scan after restore `fr-33`. |

### Closure device additions (8 December 2026)

| Evidence | What it shows |
| --- | --- |
| `fr-34-manual-entry-tour-paused` | Enter Manually open: no tutorial overlay |
| `fr-35-tour-resumed-after-manual` | Cancel returns to Step 2 of 8 (same step, remasured) |
| `fr-36-share-demo-only-copy` | Share step says demonstration only; tap Next / try SHARE after the tour |
| `fr-38-contribution-after-tour` | After Skip, Add or correct information still opens |
| `fr-39-camera-denied` | Camera denied: Grant Permission + Enter Manually |
| `fr-40-recovery-offline-try-again` | Offline technical state with Try again |
| `fr-41-recovery-try-again-after-reconnect` | After reconnect, Absent (not a false offline absence) |

Contribution modal interruption during the tour could not be opened from the UI: the contribute step is deliberately non-interactive, so the spotlight blocks the control. The shared `useTutorialModalInterruption` contract is wired and covered by unit tests; Enter Manually pause/resume was proven on device.

## Dependencies and limitations

- **Manual product data:** Result still contains a second `ManualProductEntryModal` instance and still reads `getManualProduct`. The modal is unreachable from the unknown-product flow. Retiring `manualProductService` and its stored records is a separate data decision; nothing was deleted.
- **Step T7 Premium:** contract only. Unmounted while the founder-gated paywall runtime is off.
- **Invalid barcode deep link:** **NOT TESTED** on device. Needs `truescan://barcode/abc` on a native/TestFlight build; Expo Go `exp://` is not in the app link prefixes. Covered by unit tests only.
- **iOS TestFlight:** **NOT TESTED**. No iOS device or build was used.
- **Contribution submit outcomes:** not sent on device (no real user contribution). Presentation and discard confirmation were exercised; admission outcomes remain unit-tested.
- **SHARE full sheet:** not reopened in this closure. Tour Share step is demonstration-only by design.
- **Account tab after the tour:** keeps Preferences open (normal tab-stack behaviour).
- **Pre-existing, unchanged:** the settings store never persists `scoreDiagnosticsEnabled`.

## Evidence

`docs/uat/first-run/evidence/fr-01` to `fr-41`. Files marked `before-fix` show defects fixed before this closure.
