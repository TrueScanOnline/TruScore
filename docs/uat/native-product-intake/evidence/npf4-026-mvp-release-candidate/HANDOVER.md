# NPF4 Instruction 026 — MVP release candidate handover

Cursor / engineering PASS is **not** independent founder acceptance.

## Frozen release-candidate SHA

_(stamped after freeze commit)_

## Dedicated backend

- Alias: `https://truscoreapi-npf4-uat.vercel.app`
- Verified: POST `issue-credential` → 201; GET `evidence-authority` → 200
- Instruction 023 dual-HTTP ACCEPTANCE_REGISTER overall=PASS (same alias)
- Deployment Protection: SSO/protection limited to preview deployments (production alias publicly reachable)

## Native builds

| Platform | EAS profile | Build number | Build ID | Install |
|----------|-------------|--------------|----------|---------|
| Android APK | `npf4-rc-founders-android` | versionCode 40 | _(pending)_ | _(pending)_ |
| iOS founder | `npf4-rc-founders-ios` | buildNumber 65 | _(pending)_ | TestFlight internal (no public store submit) |

Both profiles: dedicated NPF4 backend URL, `EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV=uat`, Dynamic Signals Asset on, public OFF writes off (`OFF_LIVE_WRITE_EXECUTE=0`). Shared `uat-founders-*` profiles unchanged.

## Consolidated physical checklist

See `FOUNDER_PHYSICAL_ACCEPTANCE_CHECKLIST.md`.

## Genuine unresolved / founder actions

1. Approve wafer carbohydrates **72.1 g/100g** (exact pack wording) before any external OFF write.
2. Authorise any shared UAT / production OFF write separately (none performed).
3. Independent founder acceptance of the physical checklist on the RC builds.
4. Do not submit publicly to App Store / Play for this RC.
