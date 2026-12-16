# NPF4 Instruction 022 — change manifest

## Package tip

Recorded after evidence stamp commit (see git tip / `ACCEPTANCE_REGISTER.json`).

## Implementation SHA (pre-evidence)

`f98514131fafe55add7e9a8c9e5d8c95e3f6f354`

## Files changed

| Path | Role |
|---|---|
| `backend/vercel/lib/npfOffFieldsReadback.ts` | B4 precision; unit schema fallback; sodium canonical |
| `backend/vercel/lib/npfOffFieldsPublication.ts` | B2 refuse queued≠approved; recovery helpers |
| `backend/vercel/lib/npfPublicationJobs.ts` | B3 reclaim `awaiting_off_fields` on expired lease |
| `src/__tests__/unit/productIntake/npf4/instruction022.acceptanceContract.test.ts` | B1–B8 behavioural acceptance |
| `src/__tests__/unit/productIntake/npf4/instruction021.finalAuditDeficiencies.test.ts` | Align with queued≠approved rule |
| `scripts/npf4-022-acceptance.ps1` | Reusable acceptance command + register writer |
| `scripts/npf4-022-dump-section10-2-dual-sha.ps1` | Real baseline/candidate checkout G dump |
| `docs/uat/native-product-intake/evidence/npf4-022-acceptance/**` | Evidence + register |

## Explicit non-changes

- No public OFF writes
- No shared UAT deploy
- No production modifications
- No protected methodology / scoring weight changes
- Wafer pack wording + carbs 72.1 remain founder-gated (`npf4-018-wafer-correction-proposal.json`)
