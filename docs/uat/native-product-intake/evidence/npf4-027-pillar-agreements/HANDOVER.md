# NPF4 Instruction 027 — final handover

Cursor / engineering PASS is **not** independent founder acceptance.

## Final pushed RC SHA

`efeb360fb59ae7a4a997564ae860fd800c6da2ba`  
Branch: `feat/w5-npf4-governed-publication-20261210`  
Preserves: `1057d3028f5e774ac8f1a6c8abfd87aa9d664959`, `a2123f7c4df2451170655aedb91424221b89f33b`

## Dedicated backend (verified)

- `https://truscoreapi-npf4-uat.vercel.app`
- GET Evidence Authority (wafer `9414125000103`): 200
- GET Community Agreement (all four groups on wafer): 200, `eligible: true`, valid zero-count
- WP09 schema applied on dedicated NPF4 Postgres only (existing migration `20261107_wp09_community_agreements.sql`)

## Native builds

| Platform | Profile | Build # | Build ID | Install |
|----------|---------|---------|----------|---------|
| Android APK | `npf4-rc-founders-android` | versionCode **41** | `2d15a753-441d-4788-ac10-154edd2247c5` | https://expo.dev/artifacts/eas/kT1G4RrYx8OG1H3qVX6In0SXP5nNIzsPHw6Fsq1sicY.apk |
| iOS TestFlight | `npf4-rc-founders-ios` | buildNumber **66** | **not available** | Blocked: expired provisioning profile; missing distribution certificate serial `17D96A1F9F0F948DC5628E2871E0F038`. Renew via interactive `eas credentials -p ios`, then build on SHA `efeb360…` (TestFlight only; no App Store submit). |

Build page: https://expo.dev/accounts/crwmlw/projects/truescan-food-scanner/builds/2d15a753-441d-4788-ac10-154edd2247c5

## Acceptance matrix

See `acceptance-matrix.json` and summary in parent instruction 027 handover. Jest: `instruction027.pillarAndAgreements.test.ts` PASS; related WP09 / highlight / claims suites PASS.

## Consolidated physical checklist

`FOUNDER_PHYSICAL_ACCEPTANCE_CHECKLIST.md`

## Genuine founder actions

1. **Renew iOS distribution certificate and provisioning profile** (EAS / Apple Developer), then run iOS `npf4-rc-founders-ios` on `efeb360fb59ae7a4a997564ae860fd800c6da2ba` for TestFlight.
2. Independent physical acceptance on Android APK above (and iOS when available).
3. Approve wafer carbohydrates **72.1 g/100g** before any external OFF write.
4. Authorise any shared UAT / production OFF write separately (none performed; OFF writes remain disabled on RC profiles).