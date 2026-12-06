# SHARE 2.0 — Release and Rollback Plan

## Source control

- Feature branch: `feat/w5-share2-viral-growth-20261207`
- Release ID: `SHARE2-CANDIDATE-20261207` (do not re-pin tip SHA in docs after every commit)
- Integrity checkpoint: `95f43a5`
- Rollback SHA (pre-SHARE2): `c9c1612d4ed410fb22ca14c6200fdcb433edd0a0`
- Vercel production (landing): `dpl_5d2j1Z7zUPCXQW2Ggqmioq2aQuXe`
- Vercel rollback: `https://truscoreapi-mkhkl9y7d-leightons-projects-d328c774.vercel.app`
- Do not force-push. Do not merge Account Tab. Do not move preserve tags.

## Deploy surfaces

| Surface | Change type | Rollback |
|---|---|---|
| App JS (Expo) | Metro / EAS | Revert commits or pin prior SHA |
| Vercel landing HTML/meta | Backend deploy | Redeploy prior Vercel deployment |
| Association files (AASA/DAL) | Careful | Keep prior fingerprints; dual-host if needed |
| Analytics | Additive events | Feature-flag off / stop writing new events |

## Public store release

Requires explicit founder approval. This programme ships development / UAT candidates only unless founders authorise otherwise.

## Production migrations

No uncontrolled production DB migration. Share representation storage, if introduced, uses separate controlled infrastructure — not Evidence Authority mutation.
