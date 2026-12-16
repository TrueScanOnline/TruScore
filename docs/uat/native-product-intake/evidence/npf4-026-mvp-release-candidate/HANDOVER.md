# NPF4 Instruction 026 — MVP release candidate handover

Cursor / engineering PASS is **not** independent founder acceptance.

## Frozen release-candidate SHA

`edbd8c0ad9453dbc8094b46bc266437a49218aa2`  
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
| Android APK | `npf4-rc-founders-android` | versionCode 40 | `fc9e6475-0a1f-4758-a594-5e09c5f11739` | pending finish — https://expo.dev/accounts/crwmlw/projects/truescan-food-scanner/builds/fc9e6475-0a1f-4758-a594-5e09c5f11739 |
| iOS founder | `npf4-rc-founders-ios` | buildNumber 65 | _(queuing)_ | TestFlight internal (no public store submit) |

Both profiles: dedicated NPF4 backend URL, `EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV=uat`, Dynamic Signals Asset on, public OFF writes off (`OFF_LIVE_WRITE_EXECUTE=0`). Shared `uat-founders-*` profiles unchanged.

## Consolidated physical checklist

See `FOUNDER_PHYSICAL_ACCEPTANCE_CHECKLIST.md`.

## Genuine unresolved / founder actions

1. Approve wafer carbohydrates **72.1 g/100g** (exact pack wording) before any external OFF write.
2. Authorise any shared UAT / production OFF write separately (none performed).
3. Independent founder acceptance of the physical checklist on the RC builds.
4. Do not submit publicly to App Store / Play for this RC.
