# NPF4 Instruction 021 — Final audit deficiencies

## Status

Engineering evidence package for **independent acceptance** of deficiencies 1–5 against baseline `cf13598f2bc751de323c8cee9d34ce88fe413d30`. Cursor PASS results in this folder are **not** independent acceptance.

## SHAs

| Role | SHA |
|---|---|
| Instruction 020 / 021 protected baseline | `cf13598f2bc751de323c8cee9d34ce88fe413d30` |
| Pre-NPF4 preserve (full §10.2 G golden) | `856e668dfc5d92d37884d427a9a9ed8da2a5942b` |
| Instruction 021 candidate tip | recorded in `BASELINE_CANDIDATE.txt` after commit |
| Branch | `feat/w5-npf4-governed-publication-20261210` |

## Deficiencies covered

| ID | Corrective |
|---|---|
| 1 | OFF field publication recoverable after sent / interrupted read-back / pending_unconfigured / worker reclaim; no terminal seal |
| 2 | Read-back verifies immutable approved payload (not queued aggregates); required nutrients, units, basis; missing fails |
| 3 | Successful EA admission + independent retrieval of Origins, Claims, Certifications; never OFF |
| 4 | Full Doctrine §10.2 G (ledgers, Confidence, prevailing, Chaining, Signals, certs) vs pre-NPF4 golden |
| 5 | Normal OFF + shared EA consumer retrieval for additives/allergens + provenance |

## Evidence paths (this folder)

| Path | Contents |
|---|---|
| `TEST_COMMANDS.txt` | Exact Jest commands for independent replay |
| `d1-d5-audit-and-related.txt` | 021 + 020 + orchestrator + 017/018 + EA + §10.2 + wave4a |
| `npf4-full-suite.txt` | Full `src/__tests__/unit/productIntake/npf4` suite |
| `r-suites-section10_3.txt` | Doctrine §10.3 R-suite anchors |
| `section10_2-full-baseline-golden.json` | Frozen full G from pre-NPF4-equivalent scoring |

## Stops (pending independent review)

- No shared UAT deploy
- No production modification
- No public OFF write
- No new assessment pathways
- No protected methodology changes
