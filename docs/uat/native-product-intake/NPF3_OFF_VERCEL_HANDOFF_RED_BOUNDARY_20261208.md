# NPF 3.0 — OFF / Vercel lifecycle handoff (RED boundary STOP)

**Date:** 2026-12-08  
**Continuation SHA:** `7a3a4f2a9e5e5a3651686ac609daecd4abf87b94`  
**UAT deployment (unchanged):** `dpl_548DAvwknbLLaS2BCtvrVfoaLyq1` → `https://truscoreapi-uat.vercel.app`  
**Branch:** `feat/w5-native-product-intake-20261208` (unmerged)

## Founder instruction obeyed

Integrate candidate-intake with approved OFF / Vercel mechanisms **wherever existing contracts permit**.  
If architecture does not support unknown-product creation / required handoff → **identify the gap, propose the smallest RED corrective, STOP for founder approval**.

**Status: STOPPED at RED. No handoff code shipped in this corrective.**

All previously delivered NPF 3.0 work (contribution popup, mandatory/optional fields, durable candidate receipt, confetti, immediate unverified Product Page, SecureStore rescan restore, authoritative-first precedence) is **preserved unchanged**.

---

## 1. Existing approved mechanisms identified

### A. Vercel governed contribution (Evidence Authority)

| Step | Mechanism |
| --- | --- |
| Client | `PacketContributionModal` → `transmitSessionToAuthority` (`src/evidenceAuthority/device.ts`) |
| API | `POST /api/evidence-authority` `action: 'submit'` |
| Admit | `EvidenceAuthority.submit` — barcode-keyed evidence versions |
| Refresh | `SharedEvidenceSnapshot` → Result reassessment **when a catalogue product is already loaded** |
| Retired | `POST /api/contribution-evidence` → **410** (not admission) |

**Contract reality:** EA **amends evidence for a barcode**. It does **not** create Rveel product identity, Core Truth publication, or a scored Result for an absent catalogue product. Unknown-product mode intentionally returns **before** `transmitSessionToAuthority`.

### B. OFF product-information write-back (approved, UAT-gated)

| Step | Mechanism |
| --- | --- |
| Trigger | Only after EA admits scoring-eligible `ingredients_nutrition` |
| Queue | `EvidenceAuthority.queueOffDispatch` → `evidence_off_dispatch` |
| Target | `https://world.openfoodfacts.org/cgi/product_jqm2.pl` only |
| Fields | `code`, `ingredients_text`, Per-100g nutriment keys via `projectOffWriteFields` |
| Gates | `RVEEL_EVIDENCE_AUTHORITY_ENV≠production`, `OFF_LIVE_WRITE_EXECUTE=1`, dedicated user/password |

**Not written by this path:** `product_name`, front photograph, origins, packet claims, certifications.

**UAT note:** `OFF_LIVE_WRITE_*` is present on `truscoreapi-uat`. Staging OFF env vars exist but **do not authorise** writes (`world.openfoodfacts.net` is rejected). Founder forbids fictitious products in the **live** OFF catalogue for test writes.

### C. OFF photograph write-back (approved, UAT-gated)

| Step | Mechanism |
| --- | --- |
| Client | `uploadPhotoToOpenFoodFacts` → `POST /api/off-image-dispatch` |
| Server | `dispatchOffImage` → `product_image_upload.pl` |
| Fields | `front`, `ingredients`, `nutrition`, `packaging` (not country-label) |

Hero / legacy `saveManualProduct` can also reach this path; **manual-product OFF create is INV-EA-4 / Doctrine §8 — must not be reactivated**.

### D. What NPF 3.0 candidate-intake does **not** invoke today

| Mechanism | Invoked? |
| --- | --- |
| `transmitSessionToAuthority` / EA admit | **No** |
| OFF `product_jqm2.pl` field dispatch | **No** |
| `/api/off-image-dispatch` | **No** |
| Canonical product / publication / scoring | **No** |
| Retired `manual-products` / client OFF create | **No** (correctly) |

Candidate rows in `rveel_product_intake_candidates` + device SecureStore receipt restore ≠ shared catalogue publication.

---

## 2. Precise missing capability (RED)

**Missing:** An authorised **unknown-product identity handoff** that, after a durable candidate receipt, feeds the **shared** retrieval pipeline so:

1. OFF (or another approved shared source) holds enough identity (at minimum name + front image + ingredients/nutrition) for **other devices** to resolve the barcode via normal `fetchProductOptimized`, and  
2. Applicable fields also reach **governed Vercel EA** without changing admission / Core Truth / publication rules, and  
3. The candidate preview remains until authoritative retrieval succeeds — without fabricating a Rated score.

**Why existing contracts are insufficient alone**

| Desired outcome | Why current contracts stop short |
| --- | --- |
| Other devices see the product | Candidate store is **receipt-token private**; EA snapshot does not create a catalogue product; OFF field write omits `product_name` and is live-OFF only |
| Authoritative Result + Rveel analysis | Requires a resolved catalogue/OFF product + Core Truth publication path — **not** candidate receipt |
| OFF new-product create with name | Only legacy `submitProductToOpenFoodFacts` / manual-product path — **§8 dormant / INV-EA-4 — reactivation RED** |
| Safe UAT OFF test of fictitious barcode | Code allows only **live** `world.openfoodfacts.org`; founder forbids fictitious live-OFF pollution; staging host is rejected |

Treating a candidate receipt as authoritative publication would **conceal** this gap — explicitly forbidden.

---

## 3. Smallest proposed RED corrective (awaiting founder approval)

**Do not implement until explicit founder approval.**

### Proposed scope (single bounded handoff)

After durable `product-intake` receipt (idempotent per `receiptId`; no duplicate EA/OFF on retry):

1. **Vercel EA (reuse, no admission-rule change)**  
   Build `ingredients_nutrition` manual-text units from the already-validated candidate payload and call existing `transmitSessionToAuthority` → `/api/evidence-authority` submit.  
   Origins/claims remain out of OFF; optional later EA domains only if founder authorises the same handoff for those domains.

2. **OFF photo (reuse existing image dispatch)**  
   One-time `front` upload via `/api/off-image-dispatch` using stored front bytes (server-side preferred so the device token is not required twice).

3. **OFF identity field gap (true RED extension)**  
   Approved EA OFF projection today has **no** `product_name`. Smallest addition: allow a **UAT-only**, receipt-gated `product_name` line on the existing `product_jqm2.pl` dispatch for this handoff only — **or** founder-authorised use of an approved OFF testing host (requires relaxing `officialOffWriteTarget`, also RED).

4. **Consumer honesty**  
   Preview status stays “Contributed — awaiting verification” until normal catalogue retrieval succeeds. Never show a fabricated Rveel Score. Authoritative Result wins when available.

5. **Recovery**  
   Reuse existing SecureStore receipt + UAT candidate GET for the founder device barcode (physical founder barcode previously seen: `9414125000103`). Do not force full re-entry when draft/credential survive. Idempotent keys prevent duplicate candidate/EA/OFF on retry.

### Explicitly out of scope (still forbidden)

- Reactivating `ManualProductEntryModal` / `saveManualProduct` / `/api/manual-products` / client OFF credentials  
- Changing EA admission rules, Core Truth, Rateability, Confidence, or publication latch  
- Writing fictitious products to live OFF without a founder-approved test barcode / OFF test environment  
- Production / public gate enablement / merge

---

## 4. Actual OFF / Vercel / EA statuses (now)

| Check | Status |
| --- | --- |
| UAT product-intake | `{"ok":true,"enabled":true}` on `dpl_548DAvw…` |
| UAT evidence-authority | `{"success":true,"authorityEnv":"uat"}` |
| Candidate → EA transmit | **Not wired** (by design; STOP) |
| Candidate → OFF field/photo | **Not wired** (STOP) |
| Production intake | **404 / OFF** |
| Live OFF write for this journey | **Not executed** (no fictitious live-OFF create) |

---

## 5. Classification

| Item | Zone |
| --- | --- |
| Preserve candidate intake + preview + SecureStore restore | already GREEN/AMBER — **unchanged** |
| Document boundary / propose handoff | GREEN (docs) |
| Post-receipt EA transmit + off-image-dispatch + product_name OFF field / test-host | **RED — needs founder approval** |
| Reactivate manual-product / client OFF create | **RED — must not** |

---

## 6. Acceptance impact

Founder acceptance items **1–4** (contribution stages, confetti, immediate Product Page, rescan/restart restore) remain achievable on the current candidate path.  

Items **5–8** (OFF write-back, governed Vercel lifecycle for shared retrieval, other-device normal scan, unmodified analysis on that product) **cannot be honestly declared PASS** until the RED handoff above is approved and implemented (or an alternative founder-approved architecture is specified).

**FINAL FOUNDER ACCEPTANCE is therefore blocked on explicit approval of the RED corrective in §3.**
