# Instruction 026 change manifest

- `src/evidenceAuthority/authority.ts` — ordinary `armPendingUnconfiguredOff` / `dispatchPendingOff` refuse withdrawn/superseded/non-prevailing rows; `markOffDispatchesSent` for lost write-response reconcile
- `backend/vercel/lib/npfOffFieldsPublication.ts` — pre-retry reconcile of `failed_retryable` rows already present on World OFF; stale check before rearm
- `src/__tests__/unit/productIntake/npf4/instruction025.publicationRecovery.test.ts` — case D = lost transport response; case G asserts ordinary arm/dispatch no-op
- `eas.json` — isolated `npf4-rc-founders-ios` / `npf4-rc-founders-android` (shared founder profiles untouched)
- evidence under `docs/uat/native-product-intake/evidence/npf4-026-mvp-release-candidate/`
- Instruction 023 dual-HTTP re-run PASS against dedicated alias after Deployment Protection preview-only fix
