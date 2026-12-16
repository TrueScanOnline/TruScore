# Instruction 029 — Pre-build consolidation handover (NO BUILDS)

## Explicit confirmation

**No Android or iOS EAS Build, Submit, or TestFlight was commenced under this instruction.**  
Prior Android build `5a4a08be-2412-4291-90f6-55daa074bf44` was **canceled**. Status: CANCELED.

## Restored / corrected this cycle

1. `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1` on both founder profiles + `.env.development` (root cause of missing Add this product on APK 41).
2. NPF absent heading set to exact founder string with three full stops: `Oops... this is a little embarrassing.`
3. Preflight corrected to `/api/community-agreement` (not plural); validates four groups on wafer `9414125000103`; rejects framework 404 as success.
4. Preflight resolves EAS `extends` inheritance; cross-checks Android/iOS entitlements; syncs gradle versionCode; does not hard-fail obsolete build numbers as reservations.
5. iOS configured build number advanced to **66** (65 consumed by finished non-entitled iOS `42d70cdb` — do not ship that IPA for NPF acceptance).
6. Recovery wiring unit assertion updated for `setUnknownIntakeRestoreError` before `loadProduct` (behaviour preserved).

## Git lock

| Reference | Value |
|-----------|-------|
| Canonical branch | `release/mvp-founder-acceptance` |
| Permanent baseline tag (unchanged) | `rveel-mvp-founder-baseline-20261216` @ `9781c2eb18fefe630c327c188ad45d556a677f35` |
| Prior restore tag (unchanged) | `rveel-mvp-npf-intake-restore-20261216` |
| New immutable pre-build tag | `rveel-mvp-prebuild-approved-20261216` |
| Final SHA | _(identical to tag / remote HEAD at lock)_ |

## Register

`docs/uat/MVP_APPROVED_FUNCTIONALITY_REGISTER_20261216.md`

## Genuine blockers / acceptance limitations

- Clean first-install Tutorial physical UI sequence: **BLOCKED** (unit+source PASS; wiped Expo Go prepared but full interactive sequence not founder-accepted here).
- NPF Add this product on standalone native Release binary: **BLOCKED** until separate founder-authorised APK/IPA from this SHA.
- Overall programme is **not** claimed PASS for physical native acceptance.

STOP — await separate founder authorisation before any EAS Build/Submit/TestFlight.
