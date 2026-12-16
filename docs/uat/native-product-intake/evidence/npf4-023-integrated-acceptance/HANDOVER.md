# NPF4 Instruction 023 — integrated acceptance handover

Cursor / register PASS is **not** independent acceptance.

## Acceptance command

```text
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/npf4-023-acceptance.ps1
```

## Endpoints

- Dedicated NPF4 UAT API: `https://truscoreapi-npf4-uat.vercel.app`
- Evidence Authority GET: `https://truscoreapi-npf4-uat.vercel.app/api/evidence-authority?barcode=<gtin>`
- Evidence Authority POST: `https://truscoreapi-npf4-uat.vercel.app/api/evidence-authority` (`issue-credential`)
- Deployed revision (submissionKey fix): `dpl_ELE7wV5DrbVkvD19w9q4aSocDQia`
- Inspect: `https://vercel.com/leightons-projects-d328c774/truscoreapi-npf4-uat/ELE7wV5DrbVkvD19w9q4aSocDQia`
- Independent probe: `deployed-api-snapshot-probe.json` / `RUNTIME_ENDPOINTS.txt` (barcode `9397383005114`; `offDispatch[].submissionKey` present; status `pending_unconfigured` because public OFF writes remain disabled)

## Register

`ACCEPTANCE_REGISTER.json` — B1–B8 from requirement-level assertions; untested = BLOCKED.

## Raw evidence

- `023-integrated-acceptance.txt`
- `023-baseline-022-contract.txt`
- `023-baseline-regression-r.txt`
- `requirement-results.jsonl`
- `deployed-api-snapshot-probe.json`
- `RUNTIME_ENDPOINTS.txt`
- `acceptance-runner-console.txt`
- `CHANGE_MANIFEST.md`
- `TEST_COMMANDS.txt`

## Genuine unavoidable founder actions

1. Approve wafer carbohydrates correction **72.1 g/100g** (preserve exact pack wording) before any external OFF write.
2. Authorise any shared UAT deploy / production OFF write separately (none performed; `OFF_LIVE_WRITE_EXECUTE=0` forced in acceptance).
3. Independent acceptance remains exclusively with the independent reviewer and founder.
4. Staging OFF account credentials for live staging create remain founder-gated if product-create against OFF staging is required.
