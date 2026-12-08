# NPF 3.0 UAT readiness and physical Android verification

**Date:** 2026-12-08  
**Implementation SHA (founder-named):** `1482cb9ee90e9b3f8abbb5c4f39328adce78048b`  
**Branch HEAD at inspection:** `dd8f906d0246df323d94b4a82803b0746d6c160c`  
**Status:** Implementation candidate — **NOT founder-accepted**. **No UAT deploy performed.**

---

## TASK 1 — UAT deployment readiness (inspect only)

### Checklist against `backend/vercel/api/product-intake.ts` + `lib/productIntakePg.ts`

| # | Requirement | Result | Evidence |
| --- | --- | --- | --- |
| 1 | All six contribution fields persist | **PASS (schema/API)** | Columns: `product_name`, `ingredients_text`, `nutrition_text`, `origins_text`, `claims_text`, `certifications_text` + `photo_meta` / `photo_bytes`. POST maps all six text fields into `insertIntakeCandidate`. |
| 2 | All four mandatory fields validated **server-side** | **FAIL — gap** | Server still accepts **name OR front photo** only (`!productName && !hasFront`). Does **not** require `ingredientsText` + `nutritionText` + name **and** photo together. Client unknown-product mode enforces all four; a direct API caller can omit ingredients/nutrition. |
| 3 | Product photographs durably stored/referenced | **PARTIAL PASS** | Front-of-pack bytes stored as `photo_bytes` BYTEA; all photo kinds recorded in `photo_meta` JSONB. Non-front photo **bytes are discarded** after size validation (only first `front_of_pack` buffer kept). Unknown-product journey currently sends one front photo — OK for that path. |
| 4 | Idempotent retries return same candidate | **PASS (code)** | `findByIdempotency` + unique `idempotency_key`; replay returns same `receiptId` / `receiptToken` with `idempotentReplay: true`. **Not live-proven on UAT** (route 404). |
| 5 | Receipt tokens cannot access another candidate | **PASS (code)** | `getIntakeByReceipt` loads by `receipt_id` then requires `sha256(token) === receipt_token_hash`; mismatch → 404. Token required on GET with `receiptId`. |
| 6 | Isolated from EA / publication tables | **PASS** | Tables `rveel_product_intake_candidates` and `rveel_product_intake_rate` only. Comments and code: never writes `evidence_responses` / EA / canonical products. |
| 7 | Production feature gates remain OFF | **PASS** | Server: `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'` required. Client: `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` defaults to `0` in `app.config.js`; store assert fails closed. |

### Live UAT probe (this inspection)

| Probe | Result |
| --- | --- |
| `GET https://truscoreapi-uat.vercel.app/api/product-intake` | **404** — route not on current UAT deployment |
| Local Metro | **running** |
| Physical Android attached | **none** (emulator-5554 only) |

### Exact proposed UAT deployment configuration (**STOP — do not deploy without founder approval**)

| Item | Proposed value |
| --- | --- |
| Target | **Non-production only:** Vercel project serving `truscoreapi-uat.vercel.app` |
| Git commit to deploy | **`1482cb9ee90e9b3f8abbb5c4f39328adce78048b`** (implementation) — or branch HEAD `dd8f906…` if docs stamp must be included (no API behaviour change) |
| Backend paths | `backend/vercel/api/product-intake.ts`, `backend/vercel/lib/productIntakePg.ts`, `backend/vercel/vercel.json` route already declared |
| Env (UAT only) | `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1` |
| Env (UAT only) | Existing `DATABASE_URL` / `POSTGRES_URL` for UAT Postgres (schema auto-ensured on first request) |
| **Must NOT set on production** | `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED` |
| **Must NOT bake into store/EAS public profiles** | `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1` |

### Smallest proposed governed correction before/alongside deploy

Tighten POST validation so unknown-product / complete-intake submissions require **all four**:

- non-blank `productName`
- at least one `front_of_pack` photo with durable bytes
- non-blank `ingredientsText`
- non-blank `nutritionText`

Optional `originsText` / `claimsText` / `certificationsText` remain nullable.  
Do **not** silently treat optional candidate text as EA evidence.

---

## TASK 2 — Product lifecycle distinction

| State | What it is | Storage | Consumer effect | Can show Rveel Score? |
| --- | --- | --- | --- | --- |
| **Local draft** | Form state on device | AsyncStorage `@rveel_product_intake_draft_v1:*` | Restorable in modal; **no** confetti | **No** |
| **UAT candidate accepted** | Durable intake receipt | `rveel_product_intake_candidates` | Confetti `product_intake_received` + unverified preview only after API confirms receipt | **No** |
| **EA-admitted evidence** | Governed evidence units admitted by Evidence Authority | EA / `evidence_responses` path | May update Result for an **existing** published product via normal contribution | Only via existing governed Result pipeline |
| **Authorised catalogue product** | Product resolution returns published product | Authoritative catalogue / normal Result load | Full Result: Score, pillars, Confidence, Signals per doctrine | **Yes** — unchanged pipeline |

### Origins / Packet Claims

In unknown-product mode, optional origins and packet claims are serialized into candidate **text fields only** (`originsText`, `claimsText`, `certificationsText`) and submitted with `submitProductIntake`. The unknown-product submit path **returns before** `transmitSessionToAuthority`. Candidate text storage is **not** governed EA admission and must not be presented as published packet/origins evidence.

---

## TASK 3 — Live Android preparation (post-approval only)

Metro is kept available. **After** explicit UAT deploy approval:

1. Confirm `GET https://truscoreapi-uat.vercel.app/api/product-intake` → `{ ok: true, enabled: true }`.
2. Local/dev **only** (not store profiles), e.g. `.env.local` or temporary Metro env:
   - `EXPO_PUBLIC_BACKEND_URL=https://truscoreapi-uat.vercel.app`
   - `EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION=1` (already in `.env.development`)
   - `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1`
3. Reload Metro; physical Android Expo Go.
4. Unknown barcode → **+ Add this product** → complete six-section journey → Review → Submit → receipt → confetti → unverified preview.
5. Retry same idempotency key; confirm single candidate.
6. Do **not** enable public/store builds.

---

## TASK 4 — Acceptance evidence (current)

| Evidence | Status |
| --- | --- |
| Verified deployed UAT SHA / backend config | **Not available** — UAT still 404; deploy not approved |
| Physical Android screenshots | **Not available** — no physical device attached this session |
| Actual UAT receipt status | **Not available** |
| Retry/idempotency live results | **Code-reviewed only**; not live-proven |
| Product Card preview evidence | Client wired; not live after durable receipt |
| Automated tests | Focused client suites PASS; **do not claim physical PASS** |

### Remaining blockers

1. Founder approval to deploy intake API to **UAT only** with `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1`.
2. Server-side four-field mandatory validation gap (recommended fix before or with deploy).
3. Physical Android device + Metro session after deploy for acceptance screenshots.
4. Optional: persist all photo kind bytes if multi-photo durability is required beyond front-of-pack.

**Verdict:** Ready for **founder UAT-deploy decision**, not ready for physical acceptance PASS.
