# Native Product Intake (NPF 3.0) — Master Acceptance — 2026-12-08

## Protection

| Item | Value |
| --- | --- |
| Protected starting SHA | `856e668dfc5d92d37884d427a9a9ed8da2a5942b` |
| Recovery tag | `preserve/npf2-pre-native-intake-20261208` → `856e668dfc5d92d37884d427a9a9ed8da2a5942b` |
| Development branch | `feat/w5-native-product-intake-20261208` |
| UAT integration merge | **NOT MERGED** |
| Public / production gate | **OFF** (`EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` default `0`; server `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED` default unset) |

## Architecture classification — RED (separately tracked)

This work authorises a **segregated candidate-product intake** for UAT design/implementation only.

| Allowed | Not authorised |
| --- | --- |
| Candidate intake records in `rveel_product_intake_candidates` | Canonical product publication |
| `/api/product-intake` behind server gate | Source-precedence changes |
| Client form + draft + receipt celebration | Altered assessment admission |
| Status retrieval with receipt credential | Evidence Authority anonymous writes |
| | Reuse of ManualProductEntry / `/api/manual-products` / legacy local scoring |

**Candidate ≠ authoritative.** `accepted_candidate` is not a published Product Result. No Overall Score, pillar rating, Confidence, or fabricated NR is shown on the submission preview.

## Storage and API contract

- **Route:** `GET/POST /api/product-intake` (`backend/vercel/api/product-intake.ts`)
- **Table:** `rveel_product_intake_candidates` (+ `rveel_product_intake_rate`) — segregated; does not write `evidence_responses` or EA tables
- **Payload:** barcode (exact GTIN digits), optional brand / brandUnknown, identity name or front photo, optional packet text + photos, idempotency key
- **Receipt:** `receiptId` + `receiptToken` (capability secret); status model includes `received` … `published`
- **Photos:** private BYTEA / metadata only — not public CDN URLs by default
- **Gates:** client `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1`; server `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1`. Both required. Store builds assert fail-closed.

## Feature-gate behaviour

- Public/default builds: contribution CTA shows **preparing** (no working intake button).
- Entitled client + destination reports `enabled: true`: **Add this product** opens native three-stage form.
- Invalid barcodes and technical retrieval errors never offer intake.

## Test evidence

### Automated

- TypeScript: `tsc --noEmit` PASS
- Focused: `src/__tests__/unit/productIntake/nativeProductIntake.test.ts` — 11/11 PASS
- Related recovery / celebration suites PASS
- Full Jest: 225 suites passed / 7 failed (10 tests) — failures are pre-existing network/integration suites (`productLookup`, `scanningWorkflow`, `userContributionE2E`, `truscoreEndToEnd`, `csvDatabaseService`, `materializeFrozenBenchmarkAttribution`, `consumerPillarNomenclature`); not intake regressions. Log: `docs/uat/native-product-intake/jest-full.txt`

### Pixel 5 (emulator-5554) — isolated UAT data

| Shot | What it shows |
| --- | --- |
| `evidence/npi-06-absent-1010.png` | Gate OFF: absent hero + preparing (no working CTA) |
| `evidence/npi-08-gate-on-cta.png` | Gate ON + destination available: **Add this product** |
| `evidence/npi-09-form-stage1.png` | Stage 1 — barcode read-only `2020202020202` |
| `evidence/npi-10-form-stage2.png` | Stage 2 — optional packet sections |
| `evidence/npi-11-form-review.png` | Stage 3 — review / Submit |
| `evidence/npi-13-celebration.png` | Confetti celebration — product_intake_received copy |
| `evidence/npi-14-submission-preview.png` | Unverified submission preview + receipt/status |

Device celebration/preview used a **local intake harness** (`scripts/uat/local-product-intake-harness.js`) pointed at by temporary Metro env. That is **client UX evidence only**.

### Real UAT server submission

| Check | Result |
| --- | --- |
| `GET https://truscoreapi-uat.vercel.app/api/product-intake` | **404** — route not deployed to UAT |
| Genuine UAT persisted receipt | **FAIL / blocked** |

**Deployment blocker (exact):** UAT Vercel project does not yet serve `/api/product-intake`. Required before live UAT receipt claims:

1. Deploy backend including `api/product-intake.ts` + `lib/productIntakePg.ts` to **non-production** `truscoreapi-uat`
2. Set `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1` on that UAT deployment only
3. Ensure `DATABASE_URL` / `POSTGRES_URL` can create `rveel_product_intake_candidates` (no EA table changes)
4. Do **not** enable `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` in store/public builds until founder release approval

Never claim production success. Production gate remains OFF. No production deploy performed.

## Outstanding governed product-publication requirements

Founder release approval is still required before:

- Public entitlement of the intake CTA
- Any promotion of candidates into canonical catalogue / scored Results
- Treating `accepted_candidate` as publication
- Changes to Evidence Authority admission or source precedence

## Final commits / SHA

| Item | Value |
| --- | --- |
| Implementation + acceptance commit | `b341554af14b7343ac0ecf5cd2d807d62da751da` |
| Docs stamp / branch HEAD | `04e3de1449362929c43ecada17b1b86ea2f83cc6` |
| Branch | `feat/w5-native-product-intake-20261208` |
| Merge status | **NOT MERGED** |
