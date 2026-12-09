# NPF 3.0 — Final implementation completion

**Date:** 2026-12-09  
**Priority:** P1 — Complete unknown-product contribution within recovered architecture  
**Branch:** `feat/w5-native-product-intake-20261208` (**unmerged**)

## Final SHA

`ee4a6228fe382b9cda598903b1f5923715940b70`

Parent recovery: `9d01954cbcbbc467d017429d18b05a7c1af33c3a`  
Protected baseline: `856e668dfc5d92d37884d427a9a9ed8da2a5942b`

## UAT deployment and gates

| Item | Value |
| --- | --- |
| Deployment ID | `dpl_CoWcGMosN4MvfkSzDAeP9dAUsBoL` |
| Alias | `https://truscoreapi-uat.vercel.app` → this deployment |
| Intake | **Enabled for UAT only** — `GET /api/product-intake` → `{"ok":true,"enabled":true}` |
| Known-barcode gate probe | POST `516095099046` → **409** `product_already_known` |
| Production intake | **OFF** — `https://truscoreapi.vercel.app/api/product-intake` → **404** |
| Live OFF allowlist | **Unset** |
| Rejected EA/OFF handoff | Remains isolated (`skipped_architecture_recovery`; no schedule/retry) |

## What was corrected

1. **Unknown-product gate** now calls approved `fetchProductFromOFF` (+ `toWorldOffLookupBarcode`) — `not_found` permits intake; `hit` rejects; `retrieval_error` fails closed. No `status===0`-only rule.
2. Client maps `already_known` / `lookup_unavailable` with honest messages (return to normal Product Page / retry).
3. Contribution preview handoff copy states segregated receipt — no automatic EA/OFF claim when isolated.
4. Journey retained: NO PRODUCT → Add this product → PacketContributionModal (unknown mode) → Review → Submit → confetti → ProductIntakeSubmissionPreview → Check again / restore.

## Regression

**15 suites / 130 tests / 0 failures** (mocked; no live OFF/EA side effects), including:

- productIntake/* (gate, isolation behavioural, SecureStore, server contract, mandatory)
- wave4aSharedAuthority, credentialScope, mvpContributionInputPolicy, mvpFeatureGates, submitReplay
- contributionUxPresentation, consumerSurfaceJourneys
- Wave 5 §10.2 governed-outcome oracle

## Architectural compliance / containment

- No alternative credentials / anonymous EA mint from candidate path.
- MVP contributor eligibility unchanged on EA path.
- Shared OFF protocols remain at recovered baseline (no product_name identity create; no pending_unconfigured arming).
- Candidate data stays segregated; preview is not a scored Result.
- Historical remediation **not** executed.

## Emulator verification

- AVD `Pixel_5` online (`emulator-5554`).
- Metro `npx expo start -c --port 8081` running with `.env.local` UAT flags (`EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1`, backend UAT).
- Expo Go opened via `exp://10.0.2.2:8081`.
- Logs: onboarding complete → `Main` → Scan camera active (first-run does not block).

## Live Expo Go (physical)

| Item | Value |
| --- | --- |
| Connection URL | `exp://192.168.1.228:8081` |
| QR evidence | `docs/uat/native-product-intake/evidence/npi-metro-live-qr.png` |
| QR HTML | `docs/uat/native-product-intake/evidence/expo-go-qr.html` |
| Emulator URL | `exp://10.0.2.2:8081` |

Metro and emulator left running for immediate founder testing.

## Remaining limitations

- Candidate does **not** auto-publish to OFF/EA; segregated receipt + preview is the maximum authorised feedback.
- Ideal immediate normal Product Page after contribution only when approved retrieval legitimately finds the product.
- Physical handset acceptance: **PENDING founder test** (not claimed here).
- Historical anonymous credentials / prior EA/OFF rows remain for separate remediation authorisation.

## Physical founder acceptance status

**Not claimed.** Awaiting founder physical Android verification of the live journey.
