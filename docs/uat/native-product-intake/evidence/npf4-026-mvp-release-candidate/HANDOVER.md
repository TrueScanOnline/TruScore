# NPF4 Instruction 026 — MVP release candidate handover

Cursor / engineering PASS is **not** independent founder acceptance.

## Frozen release-candidate SHA

`1057d3028f5e774ac8f1a6c8abfd87aa9d664959`  
Preserves `a2123f7c4df2451170655aedb91424221b89f33b`.

## Dedicated backend

- Alias: `https://truscoreapi-npf4-uat.vercel.app`
- Verified: POST `issue-credential` → 201; GET `evidence-authority` → 200
- Instruction 023 dual-HTTP ACCEPTANCE_REGISTER overall=PASS (same alias)
- Deployment Protection: SSO/protection limited to preview deployments (production alias publicly reachable)
- Deployment: `dpl_Gfgc9k5tBpSGwrPog5ovaKMv6Qht` (READY, aliased)

## Native builds

| Platform | EAS profile | Build number | Build ID | Install |
|----------|-------------|--------------|----------|---------|
| Android APK | `npf4-rc-founders-android` | versionCode **40** | `cb74b9df-2c98-4374-a11e-723e0e698198` | https://expo.dev/artifacts/eas/uz1XlSly6uPdU-FigwMcQkFuiAns0BTAdPAjr8K3lTE.apk |
| iOS founder | `npf4-rc-founders-ios` | buildNumber **65** | **blocked** | Apple Distribution Certificate / Provisioning Profile expired — renew with interactive `eas credentials -p ios`, then `npx eas-cli build -p ios --profile npf4-rc-founders-ios --non-interactive` on SHA `1057d3028f5e774ac8f1a6c8abfd87aa9d664959` (TestFlight only; no public App Store submit) |

Page: https://expo.dev/accounts/crwmlw/projects/truescan-food-scanner/builds/cb74b9df-2c98-4374-a11e-723e0e698198

Both profiles: dedicated NPF4 backend URL, `EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV=uat`, Dynamic Signals Asset on, public OFF writes off (`OFF_LIVE_WRITE_EXECUTE=0`). Shared `uat-founders-*` profiles unchanged.

## Consolidated physical checklist

See `FOUNDER_PHYSICAL_ACCEPTANCE_CHECKLIST.md`.

## Genuine unresolved / founder actions

1. **Renew iOS signing credentials** (expired provisioning profile + missing distribution certificate serial `17D96A1F9F0F948DC5628E2871E0F038`) then build/install iOS RC on the frozen SHA above.
2. Approve wafer carbohydrates **72.1 g/100g** (exact pack wording) before any external OFF write.
3. Authorise any shared UAT / production OFF write separately (none performed).
4. Independent founder acceptance of the physical checklist on the RC builds.
5. Do not submit publicly to App Store / Play for this RC.
