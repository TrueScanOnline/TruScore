# First-run experience, contribution UX and unknown-product recovery — acceptance record

Date: 7 December 2026
Branch: `feat/w5-first-run-experience-20261207` (pushed, not merged)
Approved source: `feat/w5-history2-mvp-20261207` at `4e5f6601389cc247545fb159cbf00f417d9a77e7`, tagged `approved/history2-mvp-20261207`

No backend deployment, no native build, no merge into UAT. `EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION` is unchanged: `"0"` in every store, preview and development EAS profile, `"1"` only in the two founder UAT profiles, and `'0'` as the `app.config.js` default. The `.env.development` Expo Go flags are unchanged.

## Commits

| Commit | What it does |
| --- | --- |
| `5b33e1f5f26c2f19216d908cd50e7be89c41a010` | Welcome, then mandatory legal acceptance, then the app. Interactive tour with anchors, spotlight, persistence and replay from Help & Support. |
| `45aef1a3465e879ed00d0af63f57600670766846` | Result shows four distinct no-product states. Removes the unknown-product manual product button. |
| `e2c84ae086be6a63f3f5b557aa7dcce5e9ede11d` | Contribution modal shows Provide information, then Review, then Submit, with the required copy, a discard confirmation and a guard against duplicate submits. |
| `6f0c2f12d3fb13b09077ef39f308beff2ec9c070` | Fixes found on device: the tour waits for scrolling to settle before measuring, large targets get an overlapping card instead of clipped text, the scan step names Enter Manually, and the Help section is called "Guided tour". |
| `6087e9218b37679ba7cfd9ec7991ffa732614f77` | Android back on the legal step returns to the welcome. |

## Change classification (Doctrine v0.3)

| Workstream | Class | Why |
| --- | --- | --- |
| WS3 first-run legal sequencing | AMBER, inside the directive's approved outcome | Touches the onboarding completion flag and legal acceptance in `useSettingsStore`. Onboarding now completes only after both acknowledgements are saved and read back. Skip skips the welcome only. Existing users keep `initialRouteName` from the persisted flag. |
| WS2 no-product recovery | AMBER, inside the approved outcome (INV-EA-4) | Changes Result orchestration only after loading has finished. Classification reads load phases and the existing `shouldShowUnknownProductPage` predicate; neither changed. A retrieval error is never presented as "we don't have it". The manual product button is retired; no stored manual products or history were deleted. |
| WS1 contribution presentation | GREEN | Presentation only. Governed notice strings are displayed unchanged (H-17), the submit body is untouched, and celebration still runs only on complete admission. |
| WS4 interactive tour | GREEN | A read-only overlay. Anchors measure layout and never change what a screen renders or does. Share and contribute targets are not interactive during the tour. The tour never reads a score; Result copy follows the published state only. |

Not changed: scoring, Rateability, Confidence, admission, evidence precedence, withdrawal, product identity authority, source-of-truth rules, dormant features, History, Search, Account behaviour and Share.

## Automated checks

- `tsc --noEmit`: clean.
- Focused suites (tutorial, onboarding, recovery states, contribution presentation): 5 suites, 74 tests, all pass.
- Full Jest: 228 suites, 2496 tests. 2486 pass. The 10 failures across 7 suites are the inherited baseline, identical before and after this work: `csvDatabaseService`, `truscoreEndToEnd`, `consumerPillarNomenclature`, `userContributionE2E`, `scanningWorkflow`, `productLookup`, `materializeFrozenBenchmarkAttribution`.

## Device acceptance on Pixel 5 (Android emulator, Expo Go)

Storage: the founder's Expo Go data was backed up (SHA-256 `dfc6fa66…b321`, 28 keys), then cleared for a true first run. At the end it was restored, with every per-key hash identical and the file SHA matching. Font scale and night mode were returned to 1.0 and off.

The original directive text could not be reloaded while writing this record. The 17 items below are the directive's device scope as recorded during the work.

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | A fresh install opens on the welcome | Pass | `fr-01-welcome` |
| 2 | Skip intro goes to the legal step, not the app | Pass | `fr-02-legal-after-skip` |
| 3 | Continue stays disabled with no box or one box ticked | Pass | `fr-03`, `fr-04` |
| 4 | Both ticked: acceptance is saved, then Scan opens and the tour is offered | Pass. `hasCompletedOnboarding` and `legalDisclaimersAcceptedAt` were saved together. | `fr-05-after-legal` |
| 5 | Android back on the legal step | Pass after fix `6087e92`: returns to the welcome, app stays open, nothing is saved | UI dump |
| 6 | Relaunch mid-tour | Pass: onboarding is not repeated, and the unfinished tour is offered again from step 1 | `fr-07-resume-offer` |
| 7 | Step 2 Scan: spotlight on the real frame and Enter Manually; a real lookup moves to step 3 | Pass. The tour card stays behind the Enter Manually window's backdrop instead of hiding, and the window stays fully usable. | `fr-08`, `fr-09`, `fr-10` |
| 8 | Step 3 Result: copy follows publication state | Pass: a Not Rated product is described as Not Rated with no number. The overall score stays "?". | `fr-10-tour-result-score` |
| 9 | Step 4 Share: highlighted, but tapping it does nothing | Pass: no chooser, sheet or other app opened | `fr-11-tour-share` and dump |
| 10 | Steps 5 and 6 Account and Preferences: the controls really work and the tour changes nothing itself | Pass: dark mode switched live under the tour, and the card followed the theme | `fr-12`, `fr-13`, `fr-14` |
| 11 | Step 7 Contribute: real button when offered, labelled example otherwise | Pass after fix `6f0c2f1`. Before the fix it showed the example because the button was measured mid-scroll (`fr-15`). With no Result open, the example is correct (`fr-19`). | `fr-20`, `fr-21` |
| 12 | Step 8 Start exploring saves `completed` and leaves no overlay | Pass | `fr-16`, `fr-17` |
| 13 | Skip and Android back | Pass: Skip saves `skipped`. Back steps backwards from 7 to 2, and from step 1 it skips; the app never closes. | `fr-22` and dumps |
| 14 | Replay from Account, Help & Support, "Take the tour again" | Pass | `fr-18-help-take-tour` |
| 15 | No-product states | Absent: pass (`fr-28`). Offline: shows "We couldn't check this product", never absence (`fr-29`); after reconnecting the existing reload showed Absent. Invalid: not reachable on Expo Go, because `exp://` links are not in the app's link prefixes; covered by unit tests only. | `fr-28`, `fr-29` |
| 16 | Contribution: header and support copy, "Claims & certifications", three stages, review guidance, Submit only at Review, confirmation before losing entered text | Pass. Not submitted on device, so nothing was sent; submit outcomes are covered by unit tests. | `fr-23` to `fr-27` |
| 17 | Dark mode, 1.3× text, existing user not interrupted | Pass: nothing clips at 1.3×. The restored founder profile opens straight on Scan with no onboarding or tour. | `fr-14`, `fr-30` to `fr-33` |

### Ordered walkthrough

1. A fresh install shows the welcome (`fr-01`). Skip intro goes to the legal step (`fr-02`). Continue unlocks only when both boxes are ticked (`fr-03`, `fr-04`).
2. Continue saves acceptance, opens Scan and offers the tour (`fr-05`). After a relaunch the unfinished tour is offered again (`fr-07`).
3. Step 2 highlights the scan frame and Enter Manually (`fr-08`). A real lookup through Enter Manually (`fr-09`) opens the Result and moves the tour to step 3 (`fr-10`).
4. Step 3 explains Not Rated without a number (`fr-10`). Step 4 highlights Share, and tapping it does nothing (`fr-11`).
5. Step 5 goes to Account (`fr-12`). Step 6 goes to Preferences, where dark mode works live (`fr-13`, `fr-14`).
6. Step 7 returns to the Result and highlights "Add or correct information" (`fr-21`). Step 8 finishes and saves `completed` (`fr-16`, `fr-17`).
7. Help & Support shows "Take the tour again" (`fr-18`). Replay, Skip (`fr-22`) and Android back were exercised.
8. In the contribution flow: the categories (`fr-23`, `fr-24`), then Provide information (`fr-25`), then the discard confirmation (`fr-26`), then Review with Submit (`fr-27`). Leave closed the modal without submitting.
9. Recovery: an unknown barcode shows the absent state (`fr-28`), and offline shows the technical state (`fr-29`).
10. At 1.3× text the Scan screen and tour fit (`fr-30` to `fr-32`). After restoring the founder data, the app opens on Scan with no interruption (`fr-33`).

## Dependencies and limitations

- **Manual product data:** Result still contains a second `ManualProductEntryModal` instance and still reads `getManualProduct`. The modal is unreachable now. Retiring `manualProductService` and its stored records is a separate data decision, so nothing was deleted.
- **Step T7 Premium:** contract only. It mounts only when the founder-gated paywall runtime is on, and is unmounted in this build.
- **Tour behind modals:** the tour stays behind in-app modals (Enter Manually, contribution) rather than hiding. Each modal sits on top and stays usable, and the tour continues afterwards. OS sheets and permission dialogs still pause the tour.
- **Account tab after the tour:** it keeps Preferences open, which is normal tab-stack behaviour.
- **Not exercised on device:**
  - the invalid-barcode state (needs `truescan://barcode/abc` on TestFlight)
  - contribution submit outcomes
  - Try again after reconnecting (the Result reloaded by itself first)
- **Pre-existing, unchanged:** the settings store never persists `scoreDiagnosticsEnabled`.
- **iOS TestFlight:** not checked. No iOS device or build was used.

## Evidence

`docs/uat/first-run/evidence/fr-01` to `fr-33`. Files marked `before-fix` show the defect that the later commit fixed.
