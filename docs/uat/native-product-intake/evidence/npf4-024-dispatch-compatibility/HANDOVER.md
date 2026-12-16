# NPF4 Instruction 024 — actual dispatch compatibility

Cursor / register PASS is **not** independent acceptance.

## Defect

EA queues ingredients and nutrition as separate `offDispatch` rows. Pre-correction `queuedOffFieldsMatchApproved` required each row to equal the full approved map. Instruction 023 masked this by substituting `fields: approved`.

## Correction

- Each authorised row is validated as a permitted subset of the approved payload (forbidden / unrelated / conflicting / stale rejected).
- Combined coverage of scoped rows must equal the complete approved payload (missing rejected).
- Tests use actual persisted `row.fields`, `submissionKey`, and lineage; only external OFF transport is simulated.

## Proof

| Artefact | Meaning |
|---|---|
| `baseline-fail-on-33dd9c0.json` | Against protected SHA `33dd9c0`, publish with actual split fields → `mismatch`, `dispatchCalls=0` |
| `baseline-fail-console.txt` | Jest FAIL expecting `confirmed`, received `mismatch` |
| `024-pass-after-correction.txt` | After correction: 024 suite PASS |
| `persisted-off-dispatch-rows.json` | Actual EA-queued fields (ingredients-only + nutrition-only) |
| `worker-dispatch-recovery-completion.json` | Worker: dispatch → readback_required → recover → completed; transport once |

## Acceptance command

```text
npx jest --no-coverage src/__tests__/unit/productIntake/npf4/instruction024.dispatchCompatibility.test.ts src/__tests__/unit/productIntake/npf4/instruction022.acceptanceContract.test.ts
```

## Founder actions (unavoidable)

1. Approve wafer carbohydrates correction **72.1 g/100g** before any external OFF write.
2. Authorise any shared UAT / production OFF write separately (none performed; public OFF writes remain disabled).
3. Independent acceptance remains with the independent reviewer and founder.
