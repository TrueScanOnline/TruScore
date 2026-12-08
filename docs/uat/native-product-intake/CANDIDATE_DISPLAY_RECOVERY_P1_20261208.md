# P1 — Post-submission Product Page + subsequent-scan recovery

**Date:** 2026-12-08  
**Correction SHA:** `7a3a4f2a9e5e5a3651686ac609daecd4abf87b94`  
**UAT backend base (prior):** `0562db5d184b8a0bf88978a0f41629972de4320b`  
**UAT deploy (this fix):** `dpl_548DAvwknbLLaS2BCtvrVfoaLyq1` → `https://truscoreapi-uat.vercel.app`  
**Branch:** `feat/w5-native-product-intake-20261208` (unmerged)

## Classification (Doctrine v0.3)

| Change | Zone | Notes |
| --- | --- | --- |
| `ProductIntakeSubmissionPreview` status copy | **GREEN** | Presentation only; no score. |
| `receiptCredentialStore` (SecureStore) | **GREEN** | Capability secret storage; not product cache. |
| `candidateRestore` helper | **GREEN** | Segregated candidate restore; no catalogue write. |
| Result restore after catalogue miss + loading-gate fix | **AMBER** | Authorised by founder P1 for candidate display/recovery. Authoritative product still wins. |
| PacketContributionModal credential persist | **AMBER** | Narrow handoff after durable receipt. |
| GET `/api/product-intake` returns text fields + optional token-gated `frontPhotoBase64` | **AMBER** | Founder-authorised smallest secure contract gap fill. Still receiptId+token capability model. **Not** public barcode lookup. |
| Evidence Authority / scoring / catalogue publication | **unchanged / RED if touched** | Not modified. |
| Production / public gate enablement | **not done** | Client default OFF; production API remains ungated/off. |

## Root causes

1. **Post-submit Product Page missing:** `unknownIntakePreview` was ephemeral React state. The Result loading spinner early-return outranked the preview whenever `loading && !product`, so confetti could fire while the Product Page was blanked or lost on remount.
2. **Rescan “no product”:** After catalogue miss, Result never called `fetchProductIntakeStatus` / local draft restore. Recovery UI (`ProductRecoveryState`) was shown. Exact string “No product to display” is not in-repo; consumer sees NPF absent recovery copy.

## Correction

1. After durable receipt → SecureStore credential (`barcode` + env-scoped `receiptId`/`receiptToken`); draft keeps fields without embedding the token.
2. Result: keep preview above loading spinner; clear preview on barcode change; after authoritative miss → `restoreSubmittedCandidatePreview`; authoritative hit clears candidate preview.
3. GET receipt (token-gated): return contribution text fields; optional `includePhoto=1` returns front bytes as base64 (never a public CDN URL).

## Acceptance

Physical Android re-verification still required for founder acceptance (submit → confetti → Product Page → rescan → Expo Go restart → no score fabrication → unrelated barcode/device isolation).
