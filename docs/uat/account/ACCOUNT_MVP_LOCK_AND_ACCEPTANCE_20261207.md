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
