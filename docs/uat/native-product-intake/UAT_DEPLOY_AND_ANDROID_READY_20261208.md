# NPF 3.0 — Controlled UAT deploy + Android readiness

**Date:** 2026-12-08  
**Approved candidate SHA:** `0562db5d184b8a0bf88978a0f41629972de4320b`  
**Branch:** `feat/w5-native-product-intake-20261208` (**not merged**)

## Deployed UAT

| Item | Value |
| --- | --- |
| Vercel project | `truscoreapi-uat` (`prj_P7gpYd5jZhjasZwd294KxaTyxWZg`) — **not** production `truscoreapi` |
| Deployment ID | `dpl_8QWToxTKUjH7D6ULra6jcpingyzt` |
| Deployment URL | `https://truscoreapi-bbx8bv3wt-leightons-projects-d328c774.vercel.app` |
| Production alias | `https://truscoreapi-uat.vercel.app` → this deployment |
| Source | Candidate tree for `0562db5` (backend identical at branch HEAD `534b656`; SHA pushed to origin) |
| UAT env | `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1` (**UAT Production only**) |
| UAT DB | Existing UAT `DATABASE_URL` / `POSTGRES_URL` (unchanged) |
| Production intake | **OFF** — `https://truscoreapi.vercel.app/api/product-intake` → **404** |
| Store / public client gate | **OFF** (`EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` default `0` in app.config / EAS profiles unchanged) |

Pre-existing unrelated TypeScript diagnostics (`database.ts`, `evidence-authority.ts`) logged during build but **did not block** deploy (Build Completed / Ready). No unrelated systems modified.

## Genuine UAT API results (synthetic data; tokens redacted)

Evidence: `docs/uat/native-product-intake/evidence/uat-api-verify-0562db5.txt`, `uat-api-verify-receipt-0562db5.txt`

| Test | Result |
| --- | --- |
| Missing product name (whitespace) | **400** validation |
| Missing front photo | **400** validation |
| Missing nutrition | **400** validation |
| Missing ingredients | **400** validation |
| All four + optional origins/claims/certs | **201/ok** `status=received`, `durableFrontPhotoBytes=true`, `additionalPhotosMetadataOnly=true` |
| Idempotent replay | **200** same `receiptId`, `idempotentReplay=true` |
| Valid receipt token GET | **200** matching barcode/name; `durableFrontPhotoBytes=true`; front meta `bytesStored=true` |
| Invalid receipt token | **404** `not_found` (no leakage) |
| Same idempotency key, different barcode | **409** duplicate |
| Public probe enabled | `GET /api/product-intake` → `{"ok":true,"enabled":true}` |

Optional section text is accepted on POST and stored in segregated candidate columns; status GET returns identity + photo durability flags (not full optional text dump). No Evidence Authority / catalogue / scoring API was invoked by these tests; candidate path remains segregated tables only.

## Metro / physical Android prep

| Item | Value |
| --- | --- |
| Local env | `.env.local` (gitignored): `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1`, `EXPO_PUBLIC_BACKEND_URL=https://truscoreapi-uat.vercel.app`, guided contribution `1`, Dynamic Signals flags preserved |
| Metro | Clean start (`npx expo start -c --port 8081`) — **running** |
| Expo Go URL | `exp://192.168.1.228:8081` |
| Emulator (if used) | `exp://10.0.2.2:8081` |

### Founder scan steps (NZ Expo Go)

1. Same Wi‑Fi as the Metro machine.  
2. Open Expo Go → scan QR / enter `exp://192.168.1.228:8081`.  
3. Scan an unknown barcode → **+ Add this product** → complete mandatory (+ optional) → Review → Submit.  
4. Expect confetti only after durable UAT receipt → unverified Product Card preview (**no** fabricated Rveel Score).

## Remaining security limitations

- Idempotent replay binding uses edge `client_key` (typically IP); stronger consumer auth not introduced.  
- Receipt tokens are capability secrets; do not share.  
- Non-front photos are metadata-only (bytes not persisted).  
- Deployment Protection may protect some preview hostnames; the **public UAT alias API responds without SSO** for app clients (verified).  
- Unrelated TS diagnostics remain in the backend tree.

## Physical-device acceptance

**PENDING** — awaiting founder physical verification of the end-to-end journey.  
**Do not declare NPF 3.0 complete** until that demonstration succeeds.
