# NPF-R01 — Read-only containment (Instruction 003)

**Mode:** Read-only. No DB mutation, OFF edit, credential revocation, script execution, or withdrawal.

## Evidence classes

| Claim | Class |
| --- | --- |
| Counts from 2026-12-09 inventory JSON | Previously documented |
| Current executable behaviour of dispatch/handoff | Newly verified from source on NPF4 branch |
| Live DB/OFF presence today | **Not re-queried** in this worktree (no shared UAT credentials exercised) |

## Findings

1. **Five anonymous contributors** — documented. Tokens not exported; no revocation API in schema. Cryptographically residual if a token copy exists; current NPF path cannot mint/reuse them.
2. **12 submissions / 24 prevailing versions** — documented. Source still selects admitted prevailing versions into UAT assessment when a Core Truth product resolves. Can still influence governed UAT outputs if unchanged.
3. **Four `pending_unconfigured` rows** — documented. Current dispatch schedules only `pending` / `failed_retryable`. **Not executable** under current source. Must never be armed.
4. **Genuine OFF `516095099046`** — retain posture; do not delete because pathway was non-compliant.
5. **Synthetic OFF `2099000000088`** — documented contamination. Rveel reads world OFF in all envs; no synthetic read block. If still present, globally retrievable/scoreable until OFF-compliant remediation.
6. **Handoff** — remains isolated no-op; `retryHandoff` ignored.
7. **tmp scripts** — remain only in original dirty workspace; not copied into NPF4 worktree; not executed. Highest risk historically: `tmp-handoff-genuine-ea-only.cjs`.

## Disclosure for acceptance environment

Any shared UAT acceptance that can resolve Core Truth for barcodes with residual prevailing versions, or retrieve synthetic `2099000000088`, may still be influenced by historical contamination. Isolate NPF4 acceptance DB/destination where possible; treat NPF-R01 remediation as separate founder authorisation.
