# NPF4 Instruction 019 — Independent acceptance handover

## Status

Engineering evidence package for **independent acceptance**. Cursor PASS results in this folder are **not** independent acceptance.

## SHAs

| Role | SHA |
|---|---|
| Preserve / Instruction 018 baseline | `53e2419fa8dbbc2210bb46e6ac9c15897ffb0d66` |
| Instruction 018 implementation tip (pre-evidence commit) | `54b5e521addf2f6b2b01c5ae027aeeec1ca07428` |
| Branch | `feat/w5-npf4-governed-publication-20261210` |

The GitHub tip after this evidence commit is recorded in git / origin after push.

## Evidence paths (this folder)

| Path | Contents |
|---|---|
| `TEST_COMMANDS.txt` | Exact Jest commands for independent replay |
| `oracle-section10_2-candidate.txt` | §10.2 oracle transcript at candidate |
| `npf4-017-018-ea-admission.txt` | 017 equivalence + 018 correction + EA admission |
| `r-suites-and-npf4-full.txt` | §10.2 + R-1–R-12 anchors + full NPF4 suite |
| `BASELINE_CANDIDATE.txt` | Named preserve vs candidate |
| `../npf4-018-wafer-correction-proposal.json` | Proposed wafer correction (no external write) |

## Doctrine

Independent acceptance protocol: `design/wave5/plan/Rveel_Wave_5_Architectural_Doctrine_and_Protected_Invariants_v0_3.md` §15.

## Stops (pending independent review)

- No shared UAT deploy
- No production modification
- No OFF publish
- No wafer re-admission
