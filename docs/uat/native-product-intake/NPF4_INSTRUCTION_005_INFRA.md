# NPF4 Instruction 005 — infrastructure status

## I1 Local PostgreSQL

**Status:** blocked on this workstation.

Checked:

- `docker` — not installed / not on PATH
- `psql` — not installed / not on PATH
- `C:\Program Files\PostgreSQL` — absent
- No `DATABASE_URL_NPF4_TEST` in the process environment

**Founder action required:** install local PostgreSQL 15+ **or** start a disposable Docker Postgres, then set:

```text
DATABASE_URL_NPF4_TEST=postgresql://…/rveel_npf4_test
```

Verify the database name is **not** production or shared UAT before any DDL. Then run:

```text
npx jest src/__tests__/unit/productIntake/npf4/gtinReservation.postgres.test.ts --runInBand
```

(and the forthcoming concurrency suites once DATABASE_URL_NPF4_TEST is present).

## I2 Isolated Vercel project

**Created:** `truscoreapi-npf4-uat`  
**Project ID:** `prj_dC5YMFaZNZslGng8krZhluYfnyJu`  
**Team/scope:** `leightons-projects-d328c774`  
**Linked locally:** `.vercel` in NPF4 worktree

**Not yet deployed** — requires founder-provided isolated `DATABASE_URL`, evidence storage, worker secrets, and OFF staging credentials (no production / shared UAT reuse; no new paid purchase without approval).

Suggested env (isolated only):

- `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1`
- `NPF_PUBLICATION_ENABLED=1`
- `NPF_PUBLIC_OFF_WRITES=0`
- `NPF4_EA_LIVE_ADMISSION=0` until isolated EA store wired
- `RVEEL_EVIDENCE_AUTHORITY_ENV=uat`
- `NPF_BACKEND_ORIGIN=https://<this-deployment>.vercel.app`
- `NPF_OFF_STAGING_ORIGIN=https://world.openfoodfacts.net`
- `CRON_SECRET` / `NPF_WORKER_SECRET`
- `NPF_FOUNDER_ADMIN_SECRET`
- Isolated `DATABASE_URL` (never shared UAT)

## I3 OFF staging

Blocked until I1/I2 database + worker secrets are available. Staging basic auth uses documented `off:off` (configure via secure env; do not paste passwords into chat).

## I4 Physical device

Procedure documented in `NPF4_PHYSICAL_DEVICE_ACCEPTANCE.md`. Evidence not yet recorded — awaits isolated backend URL.
