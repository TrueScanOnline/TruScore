# NPF 3.0 — Architectural recovery (founder directive)

**Priority:** P0 — Architectural integrity  
**Protected baseline:** `856e668dfc5d92d37884d427a9a9ed8da2a5942b`  
**Audited HEAD preserved:** `06430b21ee0017b6761c59a78fe38bd2fd76e4a0`  
**Preserve tag:** `preserve/npf3-pre-architecture-recovery-20261209` → `06430b2`  
**Mode:** Corrected source candidate only — **no deploy / merge / live OFF / governed remediation**

## 1. Files retained / corrected / isolated / selectively reverted

| Area | Action |
| --- | --- |
| `backend/vercel/lib/productIntakeHandoff.ts` | **Isolated** — no-op stub records `skipped_architecture_recovery`; no credential mint, EA admit, or OFF dispatch |
| `backend/vercel/api/product-intake.ts` | **Corrected** — removed `scheduleHandoff` / retry execution; added unknown-product gate; receipt token header |
| `backend/vercel/lib/productIntakeUnknownGate.ts` | **Added** — fail-closed OFF identity lookup (`status=0` only; errors ≠ unknown) |
| `src/evidenceAuthority/authority.ts` | **Selectively restored** to baseline (no `pending_unconfigured` arming; no `product_name` identity queue) |
| `src/evidenceAuthority/types.ts` | **Restored** — removed `offProductName` / `offIngredientsFallback` |
| `src/ingredientsNutrition/nutritionSchema.ts` | **Restored** — `projectOffWriteFields` without `product_name` |
| `backend/vercel/lib/offImageDispatch.ts` | **Corrected** — baseline image acceptance; **retained** empty-allowlist containment via `offLiveWriteGateFromEnv` |
| `src/productIntake/receiptCredentialStore.ts` | **Corrected** — SecureStore-safe keys (`/^[\w.-]+$/`); no AsyncStorage secret fallback |
| `PacketContributionModal` / `NativeProductIntakeModal` | **Corrected** — explicit SecureStore persist failure handling |
| `ProductRecoveryState` / `app/result/[barcode].tsx` | **Retained/corrected** — gate+probe CTA; candidate restore only after authoritative `not_found` |
| `app/_layout.tsx` | **Restored** — `assertNativeProductIntakeReleaseSafe()` |
| Compliant NPF UX | **Retained** — USER CONTRIBUTION popup, mandatory fields, preview, drafts, confetti-as-receipt, segregated candidates |

## 2. Anonymous EA admission bypass — no longer executable (source)

- Handoff module contains no `.issueCredential(` / `EvidenceAuthority` / `finalizeManualTextAsset` / `dispatchPendingOff` / `dispatchOffImage`.
- Candidate API does not import or call `runProductIntakeHandoff`; `retryHandoff` is logged and ignored.
- New posts set `handoffScheduled: false`.

## 3. Original contributor credentials / eligibility

- Shared EA credential issue remains only on the approved `evidence-authority` Bearer path.
- MVP preselected / founder allowlist server policy tests pass (`mvpContributionInputPolicy.server.test.ts`, `credentialScope.test.ts`, `mvpFeatureGates.test.ts`).
- Candidate receipt tokens never authorise EA admission.

## 4. Shared OFF protocols restored

- Working tree `authority.ts` / `nutritionSchema.ts` / `types.ts` match protected baseline behaviour for queue + `pending_unconfigured` non-arming.
- Image accept restored to baseline response checks; allowlist containment kept (not a new global OFF policy).
- NPF arming regression test removed; Wave 4A shared authority suite passes.

## 5. Secure receipt persistence

- Keys: `rveel_pi_receipt_v1.{env}.{barcode}` — SecureStore charset only.
- Failure returns `{ ok: false, reason: 'secure_store_unavailable' | 'invalid_key' }` — no silent AsyncStorage downgrade.
- **Migration assessment (non-destructive):** devices that previously hit invalid `:` keys or AsyncStorage draft tokens may still hold legacy secrets in draft storage; `candidateRestore` migrates draft token → SecureStore once. **No mass invalidation/rotation performed** — requires separate founder approval after device inventory.

## 6. Candidate isolation + unknown-product eligibility

- Insert path remains `rveel_product_intake_candidates` only.
- `assertUnknownProductForIntake`: `status=1` → 409; network/HTTP/ambiguous → 503; only `status=0` allows intake.
- Preview restores only after catalogue `not_found`; technical retrieval failure clears preview.

## 7. Inventory (read-only UAT)

See `docs/uat/native-product-intake/evidence/npf30-architecture-recovery-inventory.json`.

| Class | Count / notes |
| --- | --- |
| Candidates | 10 |
| Handoff rows | 5 (`ea ok`×4, `failed`×1) |
| Server-minted contributors (account_id null) | 5 (`rveel_*`) |
| EA submissions linked | 12 |
| Evidence versions | 24 prevailing active on affected barcodes |
| OFF dispatch | 8 (`sent`×4, `pending_unconfigured`×4) |
| Live OFF genuine | `516095099046` — retain; no delete |
| Synthetic OFF | `2099000000088` — documented remediation; no destructive cleanup |

**Proposed remediation (not executed):** retain provenance; do not withdraw/overwrite without original authorised procedure; after corrected API deploy, mark historical NPF handoff rows operationally inert; consider founder-approved contributor/token review for the five anonymous IDs.

## 8. Regression evidence (mocked / isolated)

Suites executed green:

- `productIntake/*` (gate, handoff isolation, unknown gate, SecureStore, server contract, mandatory)
- `evidenceAuthority/wave4aSharedAuthority`
- `evidenceAuthority/credentialScope`
- `backend/mvpContributionInputPolicy`
- `config/mvpFeatureGates`
- `contribution/contributionUxPresentation`
- `contribution/consumerSurfaceJourneys`
- `wave5/governedOutcomeOracle.section10_2`

No live OFF writes; no governed admission side effects in tests.

## 9. Corrected SHA

Recorded at commit time in git log for this recovery commit on `feat/w5-native-product-intake-20261208`.

## 10. Unresolved blockers

1. **Live UAT still runs audited handoff code until a founder-authorised redeploy** of this corrected SHA. Source isolation alone does not stop `truscoreapi-uat` from executing prior `retryHandoff` / schedule paths. Required containment action (not executed): redeploy corrected API **or** explicitly disable UAT intake + block the deployed handoff surface under founder approval.
2. Historical EA admissions / OFF `sent` rows / live OFF products remain; remediation needs separate founder procedure.
3. Device receipt secrets may exist under legacy storage; rotation/invalidation not performed.
4. Ideal unknown-product → immediate normal Product Page journey remains limited by original architecture until an independently approved extension exists.
