# NPF 3.0 controlled acceptance — OFF incident + founder approval gate

**Date:** 2026-12-08  
**Continuation SHA (prior):** `73092a40172bcad6f1edeac5773d5e089fdf857f`  
**Safeguard SHA:** `435114e06d9946248f70e3ce51d206d7ea021a9f`  
**UAT deploy:** `dpl_BSUrJXViWV65hejKpYnxUUbGLLFN` → `https://truscoreapi-uat.vercel.app`  
**Branch:** `feat/w5-native-product-intake-20261208` (unmerged)

## 1. OFF synthetic-write incident

### External contamination (confirmed)

| Barcode | OFF read-back | Fields present |
| --- | --- | --- |
| `2099000000088` | **EXISTS** (`status=1`) | `product_name=Handoff Probe 2`, `ingredients_text=Sugar, Fruit`, fat/proteins nutriments |
| `2099000000077` | not found | — |
| `2099000000099` | not found | — |
| Front photo for `2099000000088` | **not** present | image dispatch did not succeed / was skipped |

### Mechanism

1. Intake handoff EA-admitted ingredients/nutrition for synthetic probe `2099000000088`.
2. EA `queueOffDispatch` created **executable** `pending` rows because handoff `EvidenceAuthority` had `offExecute=true` (UAT + `OFF_LIVE_WRITE_EXECUTE=1`).
3. Handoff itself marked OFF as `skipped_synthetic` and did **not** call `dispatchPendingOff`.
4. Later verification called `GET /api/evidence-authority?barcode=2099000000088`, which runs `scheduleOffDispatch` → `dispatchPendingOff` and **sent** the pending rows to live `product_jqm2.pl`.

So the gap was **EA-triggered snapshot dispatch**, not only the intake handoff path.

### Remediation posture

- **No unauthorised destructive OFF cleanup performed.**
- Recommended OFF-compliant remediation (founder/ops): mark/remove test product `2099000000088` / “Handoff Probe 2” via OFF contributor tools or OFF support, citing accidental UAT probe.
- Safeguard corrective (this change): **every** outbound live OFF field/image send must pass `offLiveWriteGateFromEnv`:
  - production → blocked
  - synthetic `2099…` → blocked
  - barcode must be on `RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES`
  - `OFF_LIVE_WRITE_EXECUTE=1` still required for credentials arming
- Applied in:
  - `backend/vercel/api/evidence-authority.ts` (`offTransport`)
  - `backend/vercel/lib/offImageDispatch.ts`
  - `backend/vercel/lib/productIntakeHandoff.ts`
- **Unrestricted** `RVEEL_PRODUCT_INTAKE_OFF_HANDOFF_EXECUTE=1` bypass removed.

Live UAT OFF writes now **fail closed** until a specific genuine barcode is allowlisted.

### Post-deploy verification (2026-12-08)

| Check | Result |
| --- | --- |
| Alias points at safeguard deploy | `truscoreapi-uat.vercel.app` → `dpl_BSUrJXViWV65hejKpYnxUUbGLLFN` |
| Image dispatch `2099000000088` | **403** `off_image_dispatch_synthetic` |
| Image dispatch `516095099046` / `9414125000103` | **403** `off_image_dispatch_not_allowlisted` |
| Handoff OFF ops (empty allowlist) | `pending_founder_live_approval` with allowlist detail |
| Production intake | still **404** on `truscoreapi.vercel.app` |
| Further OFF contamination | no new synthetic products observed; `2099000000088` unchanged |

`RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES` is **unset** on UAT. Unrestricted `RVEEL_PRODUCT_INTAKE_OFF_HANDOFF_EXECUTE` bypass removed from code.

## 2. Founder barcode recovery

### `9414125000103`

- **No UAT candidate row** in `rveel_product_intake_candidates`.
- Consistent with the earlier harness mispoint (`10.0.2.2:8791`) — that physical submit never reached UAT.
- EA prevailing for this barcode: empty.
- OFF: not found.
- Device SecureStore may still hold a local draft/credential from a later attempt, but there is **no durable UAT receipt** to reuse for server handoff.

### Genuine UAT candidate available for lifecycle approval

| Field | Value |
| --- | --- |
| Barcode | `516095099046` |
| Product name | Ice cream wafers |
| Ingredients | Wheat flour, Cornflour, sugar, natural flavour, 322, 120,160, 500. |
| Nutrition | Basis: per_100g; energy-kj 1500 kJ; fat 3.2 g; saturated-fat 1.1 g; carbohydrates 72.1 g; sugars 1.1 g; proteins 7.5 g; sodium 225 mg |
| Origins | _(none supplied)_ |
| Packet claims / certs | _(none supplied)_ |
| Front photo | durable (`439331` bytes) |
| Receipt | `pir_5b982e586aed1796598f7ec6` |
| Received at | `2026-12-08T04:11:58.385Z` |
| OFF today | **not found** (create-eligible) |

## 3. Proposed live OFF payload (AWAITING FOUNDER APPROVAL)

**Do not execute until founder explicitly approves this barcode.**

Target: `https://world.openfoodfacts.org/cgi/product_jqm2.pl` (+ image upload for front)

Intended fields:

- `code=516095099046`
- `product_name=Ice cream wafers`
- `ingredients_text=Wheat flour, Cornflour, sugar, natural flavour, 322, 120,160, 500.`
- nutriments: energy-kj, fat, saturated-fat, carbohydrates, sugars, proteins, sodium (per 100g)
- front photograph from stored candidate bytes

Safety controls after approval:

1. Set UAT env **only**: `RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES=516095099046`
2. Keep `OFF_LIVE_WRITE_EXECUTE=1` (already armed) — allowlist still required
3. Do **not** set unrestricted handoff execute
4. Retry token-gated handoff for receipt `pir_5b982e586aed1796598f7ec6`
5. Verify OFF API read-back + EA prevailing + second-device scan

If founder instead wants `9414125000103`, that barcode must be **re-submitted on live UAT Metro** first (no server receipt exists today).

## 4. EA admission already completed for the recoverable genuine candidate

Receipt `pir_5b982e586aed1796598f7ec6` / barcode `516095099046`:

- `eaStatus=ok` — `ingredients:admitted:1|nutrition:admitted:7`
- Prevailing subjects present (ingredients + 7 nutrients)
- Origins / packet claims: none supplied on candidate
- OFF field/image rows remain blocked pending founder allowlist approval (`pending_unconfigured` / `pending_founder_live_approval`)

## 5. Physical acceptance

**Not complete.** Pending:

1. Founder approval of the live OFF barcode/payload below (or re-submit of `9414125000103` on live UAT Metro).
2. Allowlist set to that barcode only; live OFF write + OFF read-back.
3. Full Android journey checklist (submit → receipt → confetti → Product Page → rescan → Expo Go restart → second device → governed analysis).

Metro remains available: `exp://192.168.1.228:8081` (QR: `docs/uat/native-product-intake/evidence/npi-metro-live-qr.png`).

**NPF 3.0 is not declared complete.**
