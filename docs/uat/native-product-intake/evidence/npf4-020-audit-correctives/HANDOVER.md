# NPF4 Instruction 020 — Independent audit correctives

## Status

Engineering evidence package for **independent acceptance** of F1–F7 correctives against protected baseline `8805cf2c59ca6a5e4ce1aea63ee41755348e1fb8`. Cursor PASS results in this folder are **not** independent acceptance.

## SHAs

| Role | SHA |
|---|---|
| Protected baseline (Instruction 019 tip) | `8805cf2c59ca6a5e4ce1aea63ee41755348e1fb8` |
| Instruction 020 candidate tip | recorded in `BASELINE_CANDIDATE.txt` after commit |
| Branch | `feat/w5-npf4-governed-publication-20261210` |

## Findings covered

| ID | Corrective |
|---|---|
| F1 | Publication complete only after independent OFF ingredients/nutrition read-back |
| F2 | EA admission separated from gated OFF dispatch; submission-scoped writer reuse |
| F3 | Additive/allergen consumption via governed contracts; empty ≠ absence |
| F4 | Exclusive domains (Origins / Packet Claims / Certifications) EA-only behavioural proofs |
| F5 | §10.2 compact-G candidate equals frozen baseline golden from protected tip |
| F6 | Consumer retrieval without isolated receipt/cache dependency |
| F7 | Wafer proposal: exact pack wording/order; carbs 72.1 awaiting founder approval |

## Evidence paths (this folder)

| Path | Contents |
|---|---|
| `TEST_COMMANDS.txt` | Exact Jest commands for independent replay |
| `f1-f7-audit-and-related.txt` | 020 audit + orchestrator + 017/018 + EA + §10.2 + wave4a |
| `npf4-full-suite.txt` | Full `src/__tests__/unit/productIntake/npf4` suite |
| `oracle-section10_2-candidate.txt` | §10.2 oracle transcript at candidate |
| `section10_2-baseline-golden.json` | Frozen compact-G from protected baseline |
| `../npf4-018-wafer-correction-proposal.json` | F7 wafer correction proposal (no external write) |

## Doctrine

Independent acceptance protocol: `design/wave5/plan/Rveel_Wave_5_Architectural_Doctrine_and_Protected_Invariants_v0_3.md` §15.

## Stops (pending independent review)

- No shared UAT deploy
- No production modification
- No public OFF write
- No wafer re-admission / carbs correction without founder approval
- No protected methodology changes
