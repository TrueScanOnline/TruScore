# NPF4 Instruction 025 — close publication recovery

Cursor / register PASS is **not** independent acceptance.

## Correction

`publishNpfOffFieldsWithReadback` no longer skips outstanding `pending` / `failed_retryable` rows when peer rows for the same submission are already `sent`. Recovery uses the existing EA dispatcher (`dispatchPendingOff` / `armPendingUnconfiguredOff`) against actual persisted dispatch records. Sent rows are never re-sent.

## Evidence

- `state-transitions.json` — cases A–G with persisted before/mid/after statuses and transport call counts
- `025-acceptance.txt` — integrated suite PASS
- `025-regression.txt` — 021 / 022 / 024 PASS; 023 dual-HTTP blocked by Vercel Deployment Protection on production alias (see founder actions)

## Founder actions (unavoidable)

1. Restore public reachability of `https://truscoreapi-npf4-uat.vercel.app` (alias currently 404 while project deployment URL serves 200/401) or disable Deployment Protection for dedicated NPF4 UAT API UAT.
2. Approve wafer carbohydrates **72.1 g/100g** before any external OFF write.
3. Authorise shared UAT / production OFF writes separately (none performed).
4. Independent acceptance remains with the independent reviewer and founder.
