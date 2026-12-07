# Account MVP — Lock, Implementation & Acceptance

**Date:** 2026-12-07  
**Classification:** GREEN presentation / navigation only  
**Protected tag:** `preserve/pre-account-mvp-20261207` → `80792e6dda6e3c02f98dadc1339d52be1169aba3`  
**Branch:** `feat/w5-account-tab-mvp-20261207`  
**Final Account SHA:** `671c15db2d25bb2c7f38c59831e77d88064f6f96`  
**Repository:** `TrueScanOnline/TruScore`

## Gate 1 — Lock

| Item | Result |
|---|---|
| Approved source SHA | `80792e6dda6e3c02f98dadc1339d52be1169aba3` |
| Branch before lock | `feat/w5-share2-viral-growth-20261207` |
| Working tree | Untracked only (audit/evidence); no dirty tracked files |
| Archive | `C:\Rveel-PreAccount-Archive-20261207` (+ `MANIFEST.json`, SHA-256 for files) |
| `.env.local` | Preserved in worktree (ignored; not archived/committed) |
| Clean status | Empty `git status --porcelain` after selective remove of archived untracked |
| Tag pushed | Yes — peels to `80792e6…` |
| Account branch start | Same SHA as tag |
| SHARE branch | Untouched at `80792e6…` |
| Historical Account merge | **Not performed** |

### Recovery

```powershell
git fetch origin tag preserve/pre-account-mvp-20261207
git checkout preserve/pre-account-mvp-20261207
# or: git switch -C recovery/pre-account-check preserve/pre-account-mvp-20261207
```

Do not delete `feat/w5-account-tab-mvp-20261207` or the tag when recovering. Do not destroy other worktrees or `.env.local`.

## Gate 2 — Implementation summary

| Change | Notes |
|---|---|
| Tab label/icon | Settings → **Account** / `person` (route key `Settings` retained) |
| Stack | `src/navigation/AccountStack.tsx` + five screens |
| Home | Guest identity, activity counts → History/Favourites, four control rows |
| Preferences | Dark Mode + English + Units via `useSettingsStore` (no analytics claim) |
| Privacy & Data | Local clears only; EA credential/outbox not touched |
| Help | Guidance + optional mailto if `supportEmail` configured |
| About | Real version via `getInstalledAppVersion`; legal destinations deferred |
| Premium/auth | Gates remain `false`; no purchase UI |

## Tests

- `tsc --noEmit` — pass  
- `accountMvp.contract.test.ts` + locale/methodology/delight/mvpRelease suites — pass (31)  
- Pixel 5 Expo Go — Account home + App Preferences + Privacy & Data + Help + About captured under `docs/uat/account/evidence/`

## Remaining limitations

- Formal Privacy/Terms URLs not presented (truescan.app TLS unusable; legal programme deferred).  
- Support email absent in this Expo config → Help shows unavailable.  
- Analytics preference retained in store but not shown as a tracking control.  
- Historical Account branches remain excluded.  
- iOS Account UI **NOT TESTED** this pass.

---

# ACCOUNT-UX-02 — Account MVP final refinement

**Classification:** GREEN (all edited files are Account presentation, `src/utils/appVersion.ts` and `en.json` `account.*` copy; read-only imports of `consumerPillarLabel`, `mvpFeatureGates`, `resultPresentation`).  
**Starting HEAD:** `dbdb01edad536b7113f0a9345e305257bcfd04f3`  
**Pre-polish recovery tag:** `preserve/account-mvp-pre-polish-20261207` (annotated, object `b9d83fe`) → peels to `dbdb01e…`; pushed to origin. `preserve/pre-account-mvp-20261207` not moved.  
**Code commits:** `e86dd8d6a19745ed9294dcda09eb470506f149ec` (shared components), `8d123c5fdddd2be33636839907de51a3ea6e0b4a` (screens, helpers, copy, tests).  
**Final SHA:** the docs/evidence commit that adds this section (reported in the hand-back; `git log -1 -- docs/uat/account/ACCOUNT_MVP_LOCK_AND_ACCEPTANCE_20261207.md`).

## Delivered

| Area | Result |
|---|---|
| Account Home | Header "Account"; guest card (Welcome to Rveel / Exploring as a guest / device-saved explanation, no IDs or profile); Your Activity cards with live counts → History and Favourites (recent products are the stored history, max 100); Your Rveel grouped list of four rows; membership placeholder removed (dormant point documented, gate off) |
| App Preferences | Dark mode switch (whole row toggles, `switch` role, persists via `useSettingsStore`, no dialog); Language "English" as a non-interactive value; Units as a native-feeling Metric/Imperial segmented control (`radiogroup`/`radio`), persisted; footer states actual behaviour (nutrient amounts and serving sizes convert; kcal, mg sodium and the per 100 g/mL basis do not) |
| Help & Support | Six offline topics in an accordion (Getting started; Understanding Rveel Scores; UnRevealed scores and Confidence; Product information; Contributing information — wording follows `isGuidedContributionSubmitEnabled()`; Sharing products — static image vs clickable preview); Email support row only when `productIdentity.supportEmail` is valid, opens mail with subject "Rveel app support" and app version/platform only, no-mail-app alert offers Copy address; otherwise a non-interactive truthful note |
| About Rveel | Identity card and tagline; four pillars with consumer labels and descriptions; NR explanation; four distinct source types with no-endorsement footer; version from `getAppVersionInfo()` (Expo Go shows version only plus a development-preview note; native adds build number); Open Source and product-data acknowledgements (non-exhaustive, ODbL / Creative Commons); disabled Privacy & Terms placeholder removed; no policy links activated |
| Shared | Safe-area header (`insets.top`), header roles, back label, grouped cards with dividers, `maxFontSizeMultiplier` caps, dark-mode contrast; route key `Settings` kept; Privacy & Data still renders the ungrouped layout (pixel-equivalent) |
| Transition artefact | Not reproducible once settled (3–4 s); earlier frame was mid-animation capture |

## Changed files

- `src/components/account/AccountSection.tsx`, `AccountRow.tsx`, `AccountScreenShell.tsx` (modified); `AccountSegmentedControl.tsx`, `AccountDisclosure.tsx` (new)
- `src/screens/account/AccountHomeScreen.tsx`, `AppPreferencesScreen.tsx`, `HelpSupportScreen.tsx`, `AboutRveelScreen.tsx` (modified); `helpTopics.ts`, `supportContact.ts` (new)
- `src/utils/appVersion.ts`; `src/i18n/locales/en.json` (`account.*` only; Privacy keys verbatim)
- `src/__tests__/unit/account/accountMvp.contract.test.ts` (updated for removed membership note/legal placeholder; strict legal-URL absence check kept; new Privacy-copy pin); `accountUx02.test.ts` (new)
- Not changed: `PrivacyDataScreen.tsx`, `AccountStack.tsx`, scoring, Evidence Authority, SHARE, feature gates

## Tests

| Check | Result |
|---|---|
| `tsc --noEmit` | Pass |
| Account suites (`src/__tests__/unit/account`) + `consumerPillarNomenclature` locale guard | Pass, except the pre-existing SHARE content case below |
| Full Jest | 209/216 suites, 2274/2284 tests pass. 7 failing suites (10 tests) are identical to the pre-polish baseline run at `dbdb01e` (which had 11): `materializeFrozenBenchmarkAttribution`, `csvDatabaseService`, `e2e/truscoreEndToEnd`, `integration/userContributionE2E`, `integration/scanningWorkflow`, `integration/productLookup`, and `consumerPillarNomenclature` "share content for every share item is clean" (SHARE 2.0 — out of scope). The baseline locale-leak failure (`account.openSourceSubtitle`) is fixed. |

## Pixel 5 (Expo Go, Android, font scale 1.0 unless noted) — `docs/uat/account/evidence/`

`ux02-01-home`, `ux02-02-prefs-light`, `ux02-03-prefs-dark`, `ux02-04-units-imperial`, `ux02-05-help`, `ux02-06-help-expanded-nr`, `ux02-07-about`, `ux02-08-about-sources-version`, `ux02-09-about-oss`, `ux02-10-privacy-unchanged`, `ux02-11-prefs-persisted-after-restart`, `ux02-12-result-imperial-nutrition`, `ux02-13-home-dark`, `ux02-14-help-dark`, `ux02-15/16/17-*-font130` (font scale 1.3, no clipping).

Verified on device: activity counts and navigation, dark mode toggle and persistence across app restart, units persistence and Imperial conversion on a Result nutrition table, help accordion, About content and Expo Go version note, Privacy & Data unchanged, back navigation. Left on Account Home with light mode, Metric, font scale 1.0.

## Outstanding dependencies (configuration / founder)

- No `EXPO_PUBLIC_SUPPORT_EMAIL` configured: Help shows the unavailable note. Configured path covered by unit tests only.
- Product-data attribution wording and placement remain counsel-pending (`docs/legal/MVP_COUNSEL_READY_PACK.md`).
- Verified Privacy Policy / Terms destinations still pending (truescan.app TLS); no links shown.
- Privacy & Data "Clear All" label for favourites left as-is (out of scope).
- iOS (AU TestFlight) **NOT TESTED** for UX-02.
