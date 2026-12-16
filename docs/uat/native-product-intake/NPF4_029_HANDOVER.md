# Instruction 029 — NPF intake entitlement restore (Android-first)

## Root cause

Standalone Android APK **41** (`2d15a753`, SHA `efeb360`) baked founder profile env **without** `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1`.

`ProductRecoveryState` requires `isNativeProductIntakeEnabled()` (== env `1`) plus guided contribution and live `/api/product-intake` before showing **Add this product**. Backend was already healthy (`enabled:true`); the native client entitlement was omitted. Cancelled iOS build `42d70cdb` inherited the same profile omission.

## Correction (this RC)

- `eas.json` `npf4-rc-founders-android` + `npf4-rc-founders-ios`: set `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1` (and retain guided/agreements/UAT/NPF4 URL/OFF writes OFF).
- `.env.development`: same entitlements for Metro / Expo Go.
- Android `versionCode` **42**.
- Preflight: `node scripts/npf4-native-release-preflight.cjs`
- Register: `docs/uat/MVP_FOUNDER_RELEASE_READINESS_REGISTER_20261216.md`

## Git

| Ref | Value |
|-----|-------|
| Branch | `release/mvp-founder-acceptance` |
| Permanent baseline (unchanged) | `rveel-mvp-founder-baseline-20261216` @ `9781c2eb18fefe630c327c188ad45d556a677f35` |
| Corrected RC tag | `rveel-mvp-npf-intake-restore-20261216` @ a6ce3c59842cbdbfce9b493f674d702c1cc4ed54 |

## Android APK 42

Stamped after EAS finish.

## Founder physical acceptance checklist (APK 42)

1. Install APK 42; confirm NPF4 backend (not shared UAT/prod).
2. Scan **absent** barcode (e.g. `0000000000017` — OFF status 0).
3. See **No Product Found** and **Add this product**.
4. Open contribution modal (unknown-product mode); photos + fields available.
5. Submit → receipt + confetti + awaiting-verification (no fabricated score).
6. Retry / receipt recovery still works.
7. On a known product (e.g. wafer): Community Agreement thumbs visible.
8. Confirm technical/invalid barcode paths still distinct from absence.

**Do not rebuild iOS until founder confirms steps 3–7.**

## iOS (deferred)

After Android acceptance: build `npf4-rc-founders-ios` from the **same corrected SHA**, build number next available (≥65), TestFlight AU Founder only. No public App Store release.

