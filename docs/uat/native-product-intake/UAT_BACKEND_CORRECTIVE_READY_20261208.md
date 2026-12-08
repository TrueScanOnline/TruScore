# NPF 3.0 — Final backend corrective before UAT

**Starting implementation SHA:** `1482cb9ee90e9b3f8abbb5c4f39328adce78048b`  
**Corrective candidate SHA:** `0562db5d184b8a0bf88978a0f41629972de4320b`  
**Status:** Corrective authorised and implemented. **NOT deployed. NOT founder-accepted for live UAT.**

## Classification

| Change | Class |
| --- | --- |
| Server POST requires all four mandatory fields | **AMBER** (candidate-intake contract tightening — founder-authorised) |
| Idempotent replay bound to submission `client_key` | **AMBER** (candidate-intake security — founder-authorised) |
| Photo meta `bytesStored` + response honesty flags | **GREEN** (presentation / durability honesty) |
| Evidence Authority / scoring / publication | **unchanged** |
| Production / public gates | **OFF** |

## Files changed

- `backend/vercel/lib/productIntakeValidation.ts` (new)
- `backend/vercel/api/product-intake.ts`
- `backend/vercel/lib/productIntakePg.ts`
- `src/__tests__/unit/productIntake/productIntakeMandatoryServer.test.ts` (new)
- `src/__tests__/unit/productIntake/productIntakeServerContract.test.ts`
- this readiness record

## Mandatory validation (Task 1)

POST now rejects unless:

1. `productName` non-empty after trim  
2. ≥1 valid `front_of_pack` photo  
3. `nutritionText` non-empty and meaningful (NPF structured-form shape: Basis / nutrient attributes + digits)  
4. `ingredientsText` non-empty after trim  

Optional: `originsText`, `claimsText`, `certificationsText`.

## Durability / security (Task 2)

| Check | Result |
| --- | --- |
| Mandatory texts + front bytes stored | Yes — columns + `photo_bytes` BYTEA |
| Front bytes survive retrieval path | Yes — stored Buffer; GET reports `durableFrontPhotoBytes` |
| Additional photos not claimed durable | Yes — `bytesStored: false` in meta; `additionalPhotosMetadataOnly` on create |
| Idempotent replay same candidate | Yes — no UPDATE; returns prior receipt |
| Same key cannot overwrite with new payload | Yes — insert skipped; prior row kept |
| Different client cannot obtain token via same key | Yes — `evaluateIdempotentReplay` 409 when `client_key` differs |
| Receipt lookup needs valid token | Yes — SHA-256 hash compare |
| No EA / catalogue writes | Yes — segregated tables only |

**Escalate (not implemented):** full consumer authentication beyond edge `client_key` / IP for idempotency binding.

## Database migration / rollback

| Item | Detail |
| --- | --- |
| Migration | **None required.** `ensureProductIntakeSchema` already creates `rveel_product_intake_candidates` + `rveel_product_intake_rate` with required columns (`client_key` already present). |
| Rollback | Redeploy prior API revision; leave tables in place (safe). Or unset `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED` on UAT for immediate disable. |
| Destructive DDL | **None.** |

## Confirmed UAT-only deployment configuration (**STOP — await founder authorisation**)

| Item | Value |
| --- | --- |
| Target | `truscoreapi-uat.vercel.app` only |
| Deploy SHA | **corrective candidate SHA** (this commit) — not the earlier `1482cb9` alone |
| Env | `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1` |
| DB | Existing UAT `DATABASE_URL` / `POSTGRES_URL` |
| Production | Do **not** set intake enablement |
| Store / EAS public | Keep `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` default `0` |

## Production / public gates

- Server: enabled only when `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'`  
- Client: `app.config.js` defaults `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` to `0`  
- Store assert: `assertNativeProductIntakeReleaseSafe()` remains

## Test results

Focused suites (productIntake + unknown-product + contribution UX/device modal + recovery): **PASS**.  
Backend `tsc` still reports **pre-existing** errors in unrelated files (`evidence-authority.ts`, `database.ts`, `evidenceImageRef.ts`); **no** errors in `product-intake` / `productIntake*` paths.

## Request

Please authorise a **separate** UAT-only deploy of this corrective SHA to `truscoreapi-uat.vercel.app` for live physical Android testing.
