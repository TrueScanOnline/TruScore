# Rveel W5 unified live development baseline (3 December 2026)

This is the single active source for Rveel app development until the founder authorises the next stage.

| Item | Value |
| --- | --- |
| Branch | `restart/w5-unified-live-dev-20261203` (local only, not pushed) |
| Worktree | `C:\Rveel-W5-Unified-Live-Dev-20261203` |
| Application source | `a2814bedde3794b8385f8a30a8c5733a36dcd5c5`, identical tree to `fix/b1-founder-live-production-20261120` |
| HEAD | This docs-only commit on top of `a2814be`. App, backend and config files are unchanged from `a2814be`. |
| Safety backup | `C:\Rveel-Restart-Safety-Backup-20261203` (inventory, all-refs bundle, patches, untracked archives, stash patches, redacted config) |

## Ancestry

B0 `c113ce6` (Android 38 / iOS 64), then 16 commits to B1 `87ace50`, then 5 commits:

| Change | SHA |
| --- | --- |
| FC-01 Claims pillar "Add packet claims" wording | `848a9c6e2a6d657a9d3500cb808ebb4e6f80cd7b` |
| FC-03 branded contribution modal without bottom sheet | `4861263c28ea859f3cedf4087ab540178367b135` |
| Contribution: surface authority policy rejection reasons | `f992a18a7be8ff91ff7acb0c2366c21ac69cbba3` |
| NOVA 3 comment and handoff ordering test | `9de41bd286e3e2f6c0b1d4460837be1900557fb1` |
| Founder contributor allowlist for MVP input pathways (server allowlist, DEV-only client seed hook) | `a2814bedde3794b8385f8a30a8c5733a36dcd5c5` |

B1 already contains FM-01 (NOVA 3 jar lid-off `c9816ea`), FM-02 (`294b6fd`), FM-03 / FM-03R (`9b81e6e`, `7e1f59c`, `d9c2e14`, `532c1c8`).

The Account Tab commit `108aa18e09ec89256b6c9d76ed098f3c05002c0c` is not an ancestor. No `AccountStack` or `components/account` files exist. Tabs are Scan, Search, History, Favourites, Alerts (flag-gated) and Settings.

## Founder-live work status

The founder-live worktree had no uncommitted tracked or untracked files on 3 December. Its Stage B/C work is all in `a2814be`, which this branch includes.

| Work | Status |
| --- | --- |
| Server allowlist policy and tests (`mvpContributionInputPolicy`) | Committed, tests pass, deployed to `truscoreapi` production on 20 November |
| Production EA repair | Production reports `authorityEnv: "production"` and serves snapshots (checked 3 December) |
| Live production admissions | Demonstrated by API calls only on 20 November (evidence under `C:\Rveel-Restart-Safety-Backup-20261120\14-production-live`). Not demonstrated from the app. |
| `EXPO_PUBLIC_FOUNDER_DEV_CREDENTIAL_TOKEN` in founder-live `.env.local` | Not carried forward (see runtime configuration) |

## Excluded

These branches contain the Account Tab commit and are preserved but not merged: `build/w5-founders-native-20261114` (`5f2dce9`), `recovery/w5-functional-baseline-20261119` (`127ae20`), `integration/w5-mvp-baseline-recovery-20261119` (`cb64dcb`), and `recovery/w5-pillar-structured-origins-20261119` (`9e5fb75`). No commit was cherry-picked from them.

## Canonical runtime configuration

The runtime is defined by the committed `.env.development` plus a gitignored `.env.local` in the worktree. Expo gives `.env.local` precedence. Metro must be restarted with `--clear` after any `EXPO_PUBLIC_*` change.

```text
EXPO_PUBLIC_DYNAMIC_SIGNALS_ASSET=1
EXPO_PUBLIC_FOOD_RECALL_CORRECTED_PATH=1
EXPO_PUBLIC_WORKSTREAMC_SKELETON_UAT=0
EXPO_PUBLIC_CLOSED_PRELAUNCH_VISUAL_UAT=1
EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION=1
EXPO_PUBLIC_MVP_COMMUNITY_AGREEMENTS=1
EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV=production
EXPO_PUBLIC_BACKEND_URL=https://truscoreapi.vercel.app
EXPO_PUBLIC_SHARE_WEB_ORIGIN=https://truscoreapi.vercel.app
```

No admin token, database credential or founder contributor token is in this file. Every `EXPO_PUBLIC_*` value is inlined into the JS bundle served over the LAN. Each device therefore issues its own contributor credential. In `__DEV__` the app logs the issued `contributorId` to Metro; the founder can add it to the server `RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST`. Until then, guided free-form and photo submissions return the production MVP policy rejection, which the app surfaces.

The committed `.env.development` (UAT) is unchanged for NZ Expo Go defaults. Without `.env.local`, Metro reverts to UAT.

## Restart

Metro, from the worktree only:

```powershell
cd C:\Rveel-W5-Unified-Live-Dev-20261203
$env:REACT_NATIVE_PACKAGER_HOSTNAME = '192.168.1.228'
npx expo start --go --clear --lan --port 8081
```

Set `REACT_NATIVE_PACKAGER_HOSTNAME` to the PC's current Wi-Fi IPv4. Otherwise Expo may advertise the Hyper-V `vEthernet` address, which the phone cannot reach.

Emulator:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd Pixel_5
adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "exp://192.168.1.228:8081" host.exp.exponent
```

Phone: Expo Go, then Scan QR code, using the QR in the Metro window or `C:\Rveel-Restart-Safety-Backup-20261203\show-metro-qr.ps1`. Expo Go also lists the project under Recently opened. If LAN fails, restart the same Metro with `--tunnel` and reopen both devices from the new URL.

## Verification on 3 December

- `npm ci` and `tsc --noEmit` pass.
- Full Jest: 198 suites, 2,123 tests, 2,114 passing.
  - Two suites need the gitignored `backend/vercel/truescan-src` copy (`npm run sync-truescan-src --prefix backend/vercel`). They pass 31/31 on identical source in the founder-live worktree.
  - Nine tests in six suites (`productLookup`, `scanningWorkflow`, `userContributionE2E`, `truscoreEndToEnd` BBFAW Tyson, `csvDatabaseService` rice, `materializeFrozenBenchmarkAttribution`) fail identically on B1 `87ace50`. They are pre-existing and not caused by this consolidation.
- The Phase 6 golden test rewrites `reports/phase6/*.json` on every run. Restore those two files after a full run.
- Pixel 5 emulator, Expo Go 2.33.22 (SDK 53), loaded `exp://192.168.1.228:8081`. Barker's THREE BERRY jam `9414732208565` showed 60 Good, Body 11, Planet 18, Claims 15, Transparency 16, and Limited confidence. The following also rendered: Score Highlights, Nutrition, Ingredients, NOVA 3, Product Origins and Packet Claims empty states, the Product Origins contribution modal (opened, not submitted), the Share preview, History, Favourites and Settings.
- Production snapshot for `9414732208565`: `authorityEnv: production`, `prevailing: []`, so no Community Agreements are shown for it.

## Open items

1. Founder decision: how each device obtains an allowlisted contributor identity for guided or photo contributions on production.
2. End-to-end production submission from the app (not yet demonstrated).
3. `C:\Rveel-Restart-Safety-Backup-20261120\14-production-live` holds plaintext production secrets (admin token, contributor token, pulled Vercel env with `DATABASE_URL`). Move them to a secure store or rotate them.
4. `backend/vercel/truescan-src` must be synced before backend tests or deploys.
5. The emulator history row for `9300652817232` stays "Loading..." (local cache from 20 November).
