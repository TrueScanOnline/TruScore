# NPF 4.0 — Instruction 005 return report

## 1. Executive verdict

**PARTIAL FUNCTIONAL COMPLETION — NOT ACCEPTED AS ISOLATED UAT COMPLETE.**

Authorised F1–F8 corrective implementation and I2 project creation progressed. Mandatory isolated runtime gates (live Postgres concurrency, OFF staging read-back, Vercel deployment with isolated DB, physical-device evidence) remain blocked on founder-only infrastructure.

## 2. Starting and final commit SHAs

- Starting HEAD (Instruction 004): `373087e7d1cdaaaef915d4733cc5806e2cd8f6b5`
- Implementation commit: `a91f13afac559eab2e65e38d52ae6d8f7ceb7abe`
- Branch tip (includes this report SHA note): `97120e84e5562c39b3aaa59e8a45bac9b4fe29d5`

## 3. Preservation checkpoint

- Tag: `preserve/npf4-instruction004-pre-completion-20261210` → `373087e7d1cdaaaef915d4733cc5806e2cd8f6b5` (pushed)
- Prior tags retained
- Worktree: `C:\Rveel-W5-NPF4-20261210` (founder Metro workspace untouched)

## 4. F1–F8 status

| ID | Status | Evidence |
|----|--------|----------|
| F1 OFF preflight before write | **Implemented + unit-accepted** | Orchestrator reads destination existence first; writes only on authoritative not_found; retrieval failure / conflict → no write. Mocked E2E asserts call order and zero writes. Residual external create-or-update race documented in orchestrator header. |
| F2 image sequencing | **Implemented + unit-accepted** | Images blocked until identity confirmed; conflict/mismatch/retrieval failure do not publish images. |
| F3 EA redeem | **Implemented (staging/mock redeem path)** | Server issues durable auth on intake POST; worker redeems via receipt lookup (no client token after disconnect); ownership binding on authorize + replay; live EA admission gated (`NPF4_EA_LIVE_ADMISSION`). |
| F4 evidence replay | **Implemented + unit-covered** | Fingerprint uses content hashes not asset ids; idempotent authorize by hash; client SecureStore staged refs; original-contributor check on receipt restore. |
| F5 job recovery | **Implemented (code)** | Execution lease/fence, awaiting_auth recoverable status, recoverExpiredNpfPublicationJobs with backoff; **Postgres concurrency not run** (I1 blocked). |
| F6 OFF confirmation | **Partially verified** | Class A requires Rveel same-job proof; no fabricated lineage; staging containment retained. Live OFF staging read-back not executed (I3 blocked). |
| F7 reviewer findings | **Implemented** | Full NPF-VP-0 findings required for approve; founder procedure doc added. |
| F8 lineage assurance | **Implemented + unit-accepted** | Controlled A/B/C scenarios with real projection, confirmEvidence, calculateTrustScore, OFF classification. Self-confirm rejected; independent confirmer increases corroboration. No scoring-rule mutation. |

## 5. I1–I4 status

| ID | Status | Notes |
|----|--------|-------|
| I1 Postgres | **Blocked** | No docker/psql/local Postgres on workstation. Exact founder action in infra doc. |
| I2 Vercel | **Project created; not deployed** | `truscoreapi-npf4-uat` / `prj_dC5YMFaZNZslGng8krZhluYfnyJu`. Needs isolated DB + secrets before deploy. |
| I3 OFF staging | **Blocked** | Awaits I1/I2. |
| I4 Physical | **Procedure ready; evidence not recorded** | See physical acceptance doc. Awaits isolated backend URL. |

## 6. Changed-file manifest

- `backend/vercel/lib/npfPublicationOrchestrator.ts`
- `backend/vercel/lib/npfPublicationJobs.ts`
- `backend/vercel/lib/npfEaAdmissionRedeem.ts` (new)
- `backend/vercel/lib/npfDurableEaAuthorization.ts`
- `backend/vercel/lib/npfEvidenceStore.ts`
- `backend/vercel/lib/npfReviewFindings.ts` (new)
- `backend/vercel/lib/npfReviewStore.ts`
- `backend/vercel/lib/npfVerificationProtocol.ts`
- `backend/vercel/api/product-intake.ts`
- `backend/vercel/api/npf-authorize-ea.ts`
- `backend/vercel/api/npf-review.ts`
- `backend/vercel/api/npf-publication-worker.ts`
- `backend/vercel/api/npf-evidence-upload.ts`
- `src/productIntake/intakeClient.ts`
- `src/productIntake/submissionContext.ts`
- `src/__tests__/unit/productIntake/npf4/*`
- `docs/uat/native-product-intake/NPF4_*`
- `src/evidenceAuthority/device.ts` — **unchanged** in this instruction

## 7–12. Runtime evidence

- DB concurrency: **not executed** (I1)
- Worker recovery: unit/code path present; live Postgres reclaim **not executed**
- EA admission: durable issue + redeem module; live snapshot verification gated off
- OFF staging read-back: **not executed**
- Vercel: project id above; **no deployment id/URL yet**
- Physical: procedure only

## 13. Governed lineage comparison

A (user-only): projects; 0 independent confirmations.  
B (same-job OFF reflection): Class A only with Rveel proof; submitter cannot self-confirm.  
C (independent confirmer / conflicting OFF): independent confirmation count 1; Class C on conflicting identity.  
No production rule changes.

## 14. Regression

- NPF4 suite: **6 passed, 1 skipped** (postgres), 37 tests passed
- `device.ts` untouched — known-product contribution path not modified in 005
- Full R-1–R-13 / Doctrine oracle matrix not re-run end-to-end in this session (time/infra); inherited failures none newly introduced in NPF4 package

## 15. Remaining blockers / founder actions

1. Install local Postgres or disposable container; set `DATABASE_URL_NPF4_TEST` to a **new** empty DB (never shared UAT).
2. Provision isolated Postgres + private evidence storage for `truscoreapi-npf4-uat` without new paid spend (or approve spend).
3. Set isolated env secrets (worker, founder admin, staging OFF, backend origin).
4. Authorise deploy of this branch to `truscoreapi-npf4-uat` only.
5. Register/verify OFF staging app credentials if required by OFF.
6. Run physical checklist on dedicated Expo Go Metro port.

## 16. Decisions without explicit guidance

- Server auto-issues durable EA auth on successful intake POST (in addition to client reinforce) so workers survive app close.
- Isolated EA redeem defaults to mock confirmation unless `NPF4_EA_LIVE_ADMISSION=1`.
- Approved Gate 2 without full findings is hard-rejected (stricter than notes-only).

## 17. Proposed genuine public OFF acceptance instruction

After isolated UAT gates pass: Instruction 006 — controlled public OFF write/read on a disposable GTIN with kill-switch, destination containment proof, unchanged Rveel retrieval against World OFF, and dual-device physical evidence. No shared UAT overwrite; no historical remediation.
