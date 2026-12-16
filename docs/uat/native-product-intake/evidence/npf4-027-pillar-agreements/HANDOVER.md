# NPF4 Instruction 027 — final handover

Cursor / engineering PASS is **not** independent founder acceptance.

## Final pushed RC SHA

`efeb360fb59ae7a4a997564ae860fd800c6da2ba`  
Preserves `1057d3028f5e774ac8f1a6c8abfd87aa9d664959` and `a2123f7c4df2451170655aedb91424221b89f33b`.

Branch: `feat/w5-npf4-governed-publication-20261210` (pushed).  
Commit: https://github.com/TrueScanOnline/TruScore/commit/efeb360fb59ae7a4a997564ae860fd800c6da2ba

## Dedicated backend

- `https://truscoreapi-npf4-uat.vercel.app`
- Evidence Authority GET verified
- Community Agreement API: all four groups eligible on `9414125000103` (WP09 schema applied on dedicated NPF4 DB)
- Metro `.env.development`: NPF4 backend + guided contribution + Community Agreements ON
- Public OFF writes disabled

## Native builds

| Platform | Profile | Build # | Build ID | Install |
|----------|---------|---------|----------|---------|
| Android APK | `npf4-rc-founders-android` | versionCode **41** | `2d15a753-441d-4788-ac10-154edd2247c5` | https://expo.dev/artifacts/eas/kT1G4RrYx8OG1H3qVX6In0SXP5nNIzsPHw6Fsq1sicY.apk |
| iOS TestFlight | `npf4-rc-founders-ios` | buildNumber **66** | **blocked** | Apple Distribution Certificate / Provisioning Profile expired (serial `17D96A1F9F0F948DC5628E2871E0F038`) |

Page: https://expo.dev/accounts/crwmlw/projects/truescan-food-scanner/builds/2d15a753-441d-4788-ac10-154edd2247c5

## Acceptance matrix

- Pillar invitations: represented nutrition/ingredients/origins/packet suppress redundant Add; missing lanes still invite; Planet empty; tap revalidation uses same rules (`instruction027.pillarAndAgreements.test.ts` PASS).
- Community Agreements live API: nutrition/ingredients/origins/packet_information → HTTP 200, `eligible=true`, `count=0` on wafer; unknown barcode `eligible=false` (`acceptance-matrix.json`).
- Protected regressions: highlightContributionLinks, claimsPresentationConsistency, WP09 community agreement suites PASS.

Physical checklist: `FOUNDER_PHYSICAL_ACCEPTANCE_CHECKLIST.md`

## Founder actions

1. Renew iOS signing credentials interactively (`eas credentials -p ios`), then `npx eas-cli build -p ios --profile npf4-rc-founders-ios --non-interactive` on SHA `efeb360…` (TestFlight only; no public App Store submit).
2. Independent physical acceptance on the checklist (wafer `9414125000103` + OFF + NPF product).
3. Wafer carbs **72.1 g/100g** write approval remains separate; public OFF writes stay off.
