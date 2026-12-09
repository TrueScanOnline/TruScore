# NPF 3.0 — Controlled architectural recovery UAT deployment

**Date:** 2026-12-09  
**Priority:** P0 — Architectural integrity  
**Authorisation:** Founder controlled UAT-only recovery deployment (not NPF release)

| Item | Value |
| --- | --- |
| Protected baseline | `856e668dfc5d92d37884d427a9a9ed8da2a5942b` |
| Pre-recovery SHA | `06430b21ee0017b6761c59a78fe38bd2fd76e4a0` |
| Corrected recovery SHA (authorised / deployed source) | `9d01954cbcbbc467d017429d18b05a7c1af33c3a` |
| Preserve tag | `preserve/npf3-pre-architecture-recovery-20261209` → `06430b2` |
| Branch | `feat/w5-native-product-intake-20261208` (pushed; **not merged**) |

## 1. Immediate containment

| Control | Result |
| --- | --- |
| UAT `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED` | Set to **`0`** (not `1`) |
| Live candidate intake | **Disabled** — `GET /api/product-intake` → `{"ok":true,"enabled":false}` |
| POST / GET receipt / retry while disabled | **503** `not_enabled` (no new candidates; no receipt retry path) |
| Live OFF allowlist | Remains **unset** (`RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES` absent) |
| `OFF_LIVE_WRITE_EXECUTE` | Still present (existing UAT OFF credential arming retained); empty allowlist + recovered shared OFF keep writes fail-closed for NPF |
| DB records | **Preserved** (read-only inventory only) |

## 2. Preflight summary

| Check | Result |
| --- | --- |
| Exact SHA pushed / available | **PASS** — `origin/feat/w5-native-product-intake-20261208` = `9d01954…` |
| Target UAT only | **PASS** — project `truscoreapi-uat` (`prj_P7gpYd5jZhjasZwd294KxaTyxWZg`) |
| UAT DB isolation | **PASS** — same UAT Postgres/Neon; production project untouched |
| Production / public gates OFF | **PASS** — `https://truscoreapi.vercel.app/api/product-intake` → **404**; client default `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=0` |
| Rejected NPF handoff not executable (source) | **PASS** — isolation stub + API no longer schedules/retries handoff |
| Candidate API cannot mint EA / admit / OFF | **PASS** — behavioural isolation suite |
| Original contributor / MVP eligibility | **PASS** — MVP policy + credential scope suites |
| EA/OFF modules vs baseline `856e668` | **PASS** — `authority.ts` / `nutritionSchema.ts` / `types.ts` diff empty vs baseline |
| SecureStore no AsyncStorage secret fallback | **PASS** |
| Unknown-product eligibility = approved product-resolution rules | **FAIL / BLOCKER for re-enable** — current gate is OFF `status===0` only; Result uses `fetchProductFromOFF` (product-payload hit, variants, HTTP 404=`not_found`). Intake remains **disabled** until a separately authorised alignment corrective |
| Governed regression protections | **PASS** — see §6 |

**Deploy decision:** Containment deploy of exact `9d01954` to UAT proceeded with intake forced off. Full preflight **not** green for intake re-enable due to eligibility-rule divergence.

## 3. UAT deployment verification

| Item | Value |
| --- | --- |
| Deployment ID | `dpl_Bcj7kVL6nKCMhpseZ5TwWgUCFyPW` |
| Deployment URL | `https://truscoreapi-70a8i1msn-leightons-projects-d328c774.vercel.app` |
| Alias | `https://truscoreapi-uat.vercel.app` → **this deployment** (explicitly aliased after CLI prod deploy) |
| Source binding | Clean working tree at `9d01954` (uncommitted files stashed before upload); SHA pushed to GitHub |
| Vercel git meta | CLI filesystem deploy — commit SHA not embedded in Vercel gitSource metadata; provenance = local HEAD + pushed origin + deploy ID |
| Inspect | https://vercel.com/leightons-projects-d328c774/truscoreapi-uat/Bcj7kVL6nKCMhpseZ5TwWgUCFyPW |
| Rejected handoff executable? | **No** — isolation stub deployed; intake disabled blocks retry surface |
| Queued unsafe OFF arming? | Baseline restore does **not** arm `pending_unconfigured`; allowlist empty |
| Production affected? | **No** — production intake still 404 |

## 4. Proof points

### Rejected handoff not executable
- Source: `productIntakeHandoff.ts` writes only `skipped_architecture_recovery`; no EA/OFF imports.
- API: no `scheduleHandoff` / `runProductIntakeHandoff(`; `retryHandoff` ignored when intake enabled.
- Live: intake disabled → receipt/retry returns 503 before handoff logic.
- Behavioural tests: `productIntakeHandoffIsolation.behaviour.test.ts` (2 passed).

### Original credentials / admission intact
- Suites: `mvpContributionInputPolicy.server`, `credentialScope`, `mvpFeatureGates`, `submitReplay`, `wave4aSharedAuthority` (source-hash + OFF projection + non-arming).

### Original OFF protocol
- Working tree matches baseline for `queueOffDispatch` / `projectOffWriteFields` / `pending_unconfigured` non-arming.
- Image accept restored; allowlist containment retained.

### Candidate isolation
- Segregated tables retained; confetti/preview/draft UX retained in source.
- Live intake **not re-enabled**.

## 5. Historical remediation proposal (read-only — not executed)

Artifacts:
- `evidence/npf30-architecture-recovery-inventory.json`
- `evidence/npf30-architecture-recovery-remediation-proposal.json`

### Credentials from rejected handoff (anonymous `account_id=null`)
`rveel_921d876e7229ce04`, `rveel_f000be9db55e4c54`, `rveel_55b360035e37ff88`, `rveel_9c2fe154719852ea`, `rveel_d4bd63bc118580fc`

**Proposal:** revoke via original founder/admin contributor revocation procedure only after explicit approval. Do not delete submission history.

### Barcode-level classes
| Barcode | Class | Key notes |
| --- | --- | --- |
| `516095099046` | Genuine live OFF created | EA ok + OFF fields/image sent; retain OFF product; EA prevailing from handoff |
| `9414125000103` | EA admitted; OFF blocked | Allowlist pending; EA prevailing present |
| `2099000000088` | Synthetic + live OFF contamination | OFF-compliant remediation doc already exists; no destructive cleanup executed |
| `2099000000077` / `2099000000099` / other `2099…` | Synthetic probes | EA may be ok/failed; OFF skipped_synthetic |
| Restore probes `9414125…` | Candidate-only / no successful handoff | Retain candidates |

### Evidence / prevailing
- 24 prevailing versions on affected barcodes from `product-intake:…` submission keys — propose founder-authorised **original EA withdrawal** per subject/version; preserve version history; do not overwrite.

### OFF operations
- `sent`×4 (incl. genuine `516095099046`) — retain; OFF remediation only via OFF-compliant process.
- `pending_unconfigured`×4 — non-executable under restored baseline; leave rows for provenance.

### Legacy receipt secrets
- Devices may hold AsyncStorage draft tokens or failed SecureStore writes from invalid `:` keys.
- **Proposal:** inventory devices; migrate via existing restore helper; rotate/invalidate server receipt tokens only with founder approval. No mass revoke executed.

### Legitimate pre-existing evidence
- Inventory filter was NPF-linked barcodes/submission keys. Separately confirm no non-NPF prevailing rows share subjects before any withdrawal.

## 6. Regression assurance

**Command pattern:** Jest unit suites (mocked transports; no live OFF/EA).

| Suite group | Result |
| --- | --- |
| productIntake/* + behavioural isolation | PASS |
| wave4aSharedAuthority | PASS (25) — NPF arming test **removed** earlier in recovery (not reintroduced) |
| mvpContributionInputPolicy | PASS (5) |
| credentialScope | PASS (5) |
| mvpFeatureGates | PASS (5) |
| submitReplay | PASS (6) |
| contributionUxPresentation | PASS (14) |
| consumerSurfaceJourneys | PASS (6) |
| governedOutcomeOracle §10.2 | PASS (8) |

**Final counted run:** **15 suites, 128 tests, 0 failures.**

**Modified/removed vs pre-recovery:** NPF `arms pending_unconfigured` test removed during recovery SHA; handoffParse/nativeProductIntake assertions updated to isolation contracts; unknown-gate tests still encode OFF `status===0` (known preflight gap).

## 7. Compliant NPF UX retained (source)

Contribution modal, mandatory/optional fields, review, validation, segregated storage, durable receipt, confetti-as-receipt, unverified preview — retained. No new Product Page pathway. No automatic publication. Intake **not** re-enabled on UAT.

## 8. Outstanding architectural limitations

1. **Unknown-product eligibility gate diverges** from approved Result/`fetchProductFromOFF` resolution (variants, product-payload hit, HTTP 404). Blocks intake re-enable.
2. Historical anonymous credentials + EA prevailing + live OFF products remain until separate founder remediation.
3. Device legacy receipt secret rotation not performed.
4. Ideal unknown→immediate normal Product Page remains limited by original architecture.
5. CLI deploy provenance relies on clean-tree + SHA push + deploy ID (no Vercel gitSource SHA field).

## STOP

No merge. No production deploy. No intake re-enable. No live OFF writes. No governed data mutation. No further NPF development under this authorisation.
