# NPF 4.0 — Instruction 003 Completion Report

**Date:** 2026-12-10  
**Branch:** `feat/w5-npf4-governed-publication-20261210`  
**Preserve tag:** `preserve/npf3-final-pre-npf4-20261210` → `e7fe9a838452cd57f823fe31211ad9e8c385c9fb`  
**Starting HEAD:** `e7fe9a838452cd57f823fe31211ad9e8c385c9fb`  
**Final HEAD (at report authorship):** see git tip on this branch  

## 1. Executive verdict

Instruction 003 **CONDITIONAL COMPLETE** for authorised packages.

| Package | Status |
| --- | --- |
| P0 Baseline preservation | Complete |
| P1 Secure receipt + evidence storage | Complete (source + unit) |
| P2 NPF-VP-0 gates | Complete (source + unit; human GATE2 required for UAT publish) |
| P3 GTIN reservation + durable jobs | Complete (source + unit; isolated Postgres concurrency not live-run) |
| P4 Segregated OFF identity | Complete (mocked; public writes blocked; staging gated) |
| P5 Authenticated image orchestration | Complete (mocked; public writes blocked) |
| P6 EA admission bridge | **STOP** — authenticated pre-issued capability issuer not available |
| P7 Consumer lifecycle / preview | Complete (source + unit; Android form visually checked once) |
| P8 Assurance | Partial — productIntake 80/80 pass; baseline inherited failures recorded; no public OFF; no shared UAT deploy |
| NPF-R01 | Read-only containment from prior inventory + source capability (no live DB re-query in this worktree) |

**Not done (explicitly out of scope):** public OFF writes, production/shared-UAT deploy, MVP eligibility expansion, historical remediation, integration merge.

## 2–3. Provenance and commits

See git log on this branch. Preserve tag must remain at `e7fe9a8`. Original dirty workspace `C:\Rveel-W5-Unified-Live-Dev-20261203` left untouched.

## 4. Package notes

### P6 STOP (precise)

`NPF_P6_AUTHENTICATED_ISSUER_NOT_AVAILABLE` — no approved issuer currently mints a short-lived contributor+receipt+barcode authorization while the contributor is authenticated. The bridge records/verifies such a capability if supplied but cannot mint, impersonate, or call EA admission. Minimal RED for Instruction 004: authorised issuer API + SecureStore capability handoff + consume-once worker path **without** changing shared admission rules.

### Source lineage

Fixtures A/B/C in `sourceLineageBehaviour.test.ts` prove: candidates do not write EA tables; field equality ≠ same-job authorship; assessment does not import NPF candidate tables. Scoring/source-quality rules unchanged; lineage-aware source-quality flag not claimed solved by NPF DB columns alone.

## 5. Boundaries held

- Shared `authority.ts` / `nutritionSchema.ts` / MVP policy: **unchanged**
- `productIntakeHandoff`: remains isolation no-op
- Public OFF: blocked (`NPF_PUBLIC_OFF_WRITES_BLOCKED`)
- `pending_unconfigured`: not armed
- ManualProduct / off-product-write: not reactivated

## 6. Proposed isolated UAT deploy (NOT authorised to execute)

See `NPF4_ISOLATED_UAT_DEPLOY_MANIFEST_20261210.md`.

## 7. Proposed Instruction 004

1. Authorise P6 authenticated issuer (minimal RED).  
2. Isolated UAT backend deploy + schema on **non-shared** DB.  
3. Staging OFF credentials + mocked→staging identity/image acceptance.  
4. Dual-device physical acceptance procedure.  
5. Separately: NPF-R01 live re-inventory / remediation if required.  
6. Only later: genuine public OFF acceptance + public feature gates.
