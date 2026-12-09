# NPF 4.0 Instruction 003 — P0 baseline

**Date:** 2026-12-10  
**Worktree:** `C:\Rveel-W5-NPF4-20261210`  
**Branch:** `feat/w5-npf4-governed-publication-20261210`  
**Starting HEAD:** `e7fe9a838452cd57f823fe31211ad9e8c385c9fb`  
**Preserve tag:** `preserve/npf3-final-pre-npf4-20261210` → `e7fe9a838452cd57f823fe31211ad9e8c385c9fb`

The NPF4 worktree was clean at P0. The preserve tag was verified and must not move.

## Original NPF workspace left untouched

The source NPF worktree `C:\Rveel-W5-Unified-Live-Dev-20261203` remained on
`feat/w5-native-product-intake-20261208` with this pre-existing dirty-tree inventory:

- modified: `docs/uat/native-product-intake/evidence/expo-go-qr.html`
- untracked temporary scripts under `backend/vercel/scripts/`:
  `tmp-check-handoff-row.cjs`, `tmp-handoff-genuine-ea-only.cjs`,
  `tmp-npf-architecture-recovery-inventory.cjs`, `tmp-npf-remediation-plan.cjs`,
  `tmp-npf-schema-probe.cjs`, `tmp-query-all-candidates.cjs`,
  `tmp-query-founder-candidate.cjs`, and `tmp-verify-founder-9414125000103.cjs`
- untracked evidence/output:
  `docs/uat/favourites2/jest-favs21-full.txt`,
  `docs/uat/native-product-intake/evidence/npf30-after-legal.png`,
  `npf30-after-skip.png`, `npf30-legal-attempt.png`, `npf30-post-legal2.png`,
  `npf30-second-device-launch.png`, `npf30-second-device-ready.png`, and
  `npi-metro-qr-20261210-083450.png`

None of those files will be copied, cleaned, staged, or committed by Instruction 003.
In particular, no temporary scripts or credentials enter this branch.

## Baseline verification record

The existing tracked full-Jest transcript is
`docs/uat/native-product-intake/jest-full.txt`. At the preserve baseline it records
**225 passed / 7 failed suites** and **2541 passed / 10 failed tests**. The seven
pre-existing failing suites are `csvDatabaseService`, `consumerPillarNomenclature`,
`truscoreEndToEnd`, `userContributionE2E`, `scanningWorkflow`, `productLookup`, and
`materializeFrozenBenchmarkAttribution`.

The bounded Instruction 003 final verification is recorded separately in the delivery
handoff so these baseline failures are not misattributed. No live OFF or Evidence
Authority write is part of that verification.

## Change-control boundary

Instruction 003 is treated as a bounded governed-publication package. It does not alter
shared Evidence Authority admission, OFF write projection/target selection, scoring,
Rateability, Confidence, Signals, or global MVP eligibility. Public OFF writes remain
blocked; the existing product-intake handoff remains an isolated no-op.
