# NPF 4.0 — Instruction 004 Completion Report

**Date:** 2026-12-10  
**Branch:** `feat/w5-npf4-governed-publication-20261210`  
**Start HEAD:** `618170391b09a55eb3012b8a1bb319bfc22866d0`  
**Preserve:** `preserve/npf4-instruction003-pre-correction-20261210` → `6181703`  
**NPF3 preserve:** `preserve/npf3-final-pre-npf4-20261210` → `e7fe9a8`

## 1. Executive verdict

**CORRECTIVE IMPLEMENTATION ADVANCED — FUNCTIONAL COMPLETION NOT CLAIMED.**

Executable promote → fenced reservation → durable job → authenticated worker → orchestrator pathway is now wired. Critical Instruction 003 defects (reservation race, fake OFF lineage field, image URL-as-proof, missing worker) are corrected in source with unit/mocked evidence.

Still blocked for functional completion: isolated Postgres concurrency proof (unless `DATABASE_URL_NPF4_TEST`), isolated Vercel deploy, staging OFF credentials, physical dual-device acceptance, and EA admission redeem wiring into live submit (durable auth issuer exists; worker still honestly blocks EA track until redeem is integrated end-to-end).

## 2–3. Git provenance

| Commit | Summary |
| --- | --- |
| `2c54f28` | C3 — close GTIN reservation race + postgres test scaffold |
| `9afddc0` | C1/C2 — secure intake, staged evidence, Gate 2 review API |
| `ec920b7` | C4 — promote, worker, orchestrator, mocked E2E |
| `3f809e3` | C5/C6/C7/C8 — OFF lineage, imgid proof, durable EA auth, assessment fixtures |

Final HEAD: see `git rev-parse HEAD` on branch after push.

## 4. C1–C11 status

| ID | Status | Evidence class |
| --- | --- | --- |
| C1 | Implemented | Source + unit (fingerprint, AES-GCM token helper, staged upload API, contributor auth, server env bind, 3.75MB body cap) |
| C2 | Implemented | Source + unit (authenticated `npf-review`, decision bound to fingerprint) |
| C3 | Implemented | Source + unit; postgres concurrent test file present (skipped without isolated DB URL) |
| C4 | Implemented | Source + mocked E2E; cron wired in vercel.json (must not run against shared UAT until isolated deploy) |
| C5 | Implemented | Source + unit; Class A via Rveel same-job proof; no OFF custom lineage field |
| C6 | Implemented | Source + unit; requires OFF `imgid`; pre-existing URL ≠ confirmed |
| C7 | Partial | Durable auth issue/verify/consume modules + `npf-authorize-ea` API; orchestrator still records EA track **blocked** until redeem→submit path is fully exercised |
| C8 | Partial | Assessment projection fixtures + isolation from NPF tables; deeper Rateability/Confidence matrix not fully instrumented |
| C9 | Blocked | No isolated Vercel project/DB authorised/available in this session without shared UAT risk |
| C10 | Blocked | Staging credentials not exercised; physical device not claimed |
| C11 | Partial | productIntake **92 pass / 1 skip**; broader oracle not re-run full |

## 5. Executable worker sequence

1. Authenticated `POST /api/npf-review` (Gate 2)  
2. Authenticated `POST /api/npf-promote` → reservation + queued job  
3. Authenticated `GET/POST /api/npf-publication-worker` (CRON_SECRET / NPF_WORKER_SECRET)  
4. Orchestrator: fence → re-prove Gate2 → EA blocked-or-future-redeem → identity write/readback → images with imgid → lifecycle update  

Receipt alone never publishes. Legacy handoff remains no-op.

## 6–7. Auth mechanisms

- Contributor: existing EA Bearer via `authenticateNpfContributor`  
- Reviewer: founder admin header / allowlist via `authenticateNpfReviewer`  
- Durable EA auth: issued online via `/api/npf-authorize-ea`, bound to contributor+receipt+gtin+fingerprint+env+origin; consume only after successful admission  

## 8–11. Tests / staging / deploy / device

- Unit/mocked: pass as above  
- Postgres concurrency: skipped without `DATABASE_URL_NPF4_TEST`  
- Staging OFF: not run (credentials / isolation)  
- Isolated deploy: not executed  
- Physical device: not claimed  

## 12. NPF-R01

Unchanged from Instruction 003 read-only containment doc. No live re-inventory credentials exercised this session. Historical remediation still separate.

## 13. Remaining blockers

1. Isolated Postgres + Vercel project (C9)  
2. Staging OFF credentials + containment proof (C10B)  
3. Complete EA redeem→submit end-to-end in worker (C7 remainder)  
4. Physical Android/iOS against isolated backend (C10C)  
5. Full §10.2 / R-suite candidate comparison (C11)  

## 14. Decisions without further guidance

- Used Rveel-side “wrote under this fence” as same-job proof for Class A after successful write+matching readback (not OFF custom fields).  
- Kept EA track honestly blocked in orchestrator until durable auth is redeemed into submit.  
- Cron every 5 minutes added in vercel.json — safe only when deployed to isolated project with worker secret.

## 15. Proposed Instruction 005

Genuine public OFF acceptance only after: isolated UAT green, staging read-back green, EA redeem green, dual-device physical green, lineage behavioural matrix signed, public-write kill-switch proven.
