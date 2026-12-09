# NPF 4.0 — Isolated UAT deployment manifest (proposed)

**Status:** Prepared for subsequent founder approval. **Not executed under Instruction 003.**

## Forbidden under 003 / until authorised

- Deploy over production `truscoreapi.vercel.app`
- Deploy over current shared active UAT `truscoreapi-uat.vercel.app` without explicit isolation approval
- Production env/schema changes
- Public OFF writes
- Public feature-gate activation
- Integration branch merge

## Proposed isolated target

| Item | Proposal |
| --- | --- |
| Project/alias | New Vercel preview or dedicated `truscoreapi-npf4-uat` alias |
| Database | Separate Postgres (not production; not the live shared UAT DB used by AU/NZ dual UAT unless founders explicitly accept) |
| Schema | `ensure*` DDL for candidates, NPF evidence, reservations, jobs, outcomes only |
| Env | `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1` on isolated alias only |
| Staging OFF | `NPF_OFF_STAGING_WRITE_ENABLED=0` until staging credentials approved; never set public execute |
| Worker | Cron for NPF publication worker **disabled** until promote auth ready |
| Client | Expo Go `.env.local` pointing at isolated alias for NPF4 device tests only |

## Rollback / containment

1. Disable intake enable flag and worker cron on isolated alias.  
2. Retain received candidates.  
3. Do not assume OFF staging edits reverse by code rollback.  
4. Shared EA/OFF production transport remains untouched.

## Acceptance before promote-to-shared-UAT

- P6 issuer authorised or EA package deferred with founder acceptance  
- Staging write proof that public destination remains unreachable  
- Dual-device scan acceptance on isolated backend  
- Regression suite comparison vs preserve baseline
