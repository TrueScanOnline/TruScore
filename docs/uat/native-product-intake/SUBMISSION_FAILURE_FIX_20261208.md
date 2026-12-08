# NPF 3.0 — Physical Android submission failure fix

**UAT backend SHA:** `0562db5d184b8a0bf88978a0f41629972de4320b`  
**Client corrective SHA:** _filled after commit_

## Root cause (evidence)

| Finding | Evidence |
| --- | --- |
| Request destination was **not** UAT | Metro log during founder scan of `9414125000103`: `DEBUG [BackendConfig] Using backend URL: http://10.0.2.2:8791` (`terminals/154020.txt`) |
| That host is the **local demonstration harness** | `scripts/uat/local-product-intake-harness.js` listens on port `8791`; `10.0.2.2` is the emulator→host alias |
| Harness was down | Probe `http://127.0.0.1:8791/api/product-intake` → unreachable |
| Physical phone cannot use that route | `10.0.2.2` is not a LAN address for a real Android handset |
| Shell env overrode `.env.local` | Process had `EXPO_PUBLIC_BACKEND_URL=http://10.0.2.2:8791` while `.env.local` correctly had `https://truscoreapi-uat.vercel.app` |
| UAT API itself healthy | Public `GET https://truscoreapi-uat.vercel.app/api/product-intake` → `{"ok":true,"enabled":true}` |

**Conclusion:** The request either never left the phone successfully to a reachable host, or failed as a client **network** error against the dead harness. It was **not** a UAT validation rejection of a well-formed payload, and **not** a durable UAT store without client handling. Confetti/preview correctly stayed blocked (no false success).

## Correction (smallest; GREEN)

1. Cleared harness shell override; Metro restarted with `EXPO_PUBLIC_BACKEND_URL=https://truscoreapi-uat.vercel.app` and intake gate `1`.
2. `src/productIntake/intakeClient.ts`: fail closed if destination is the local harness; DEV log of destination host + safe request identifiers (no tokens/photos).

No modal, EA, scoring, publication, or production-gate changes. Five founder-passed stages untouched.

## Classification

| Change | Class |
| --- | --- |
| Env/Metro pointed at genuine UAT | **GREEN** |
| Fail-closed harness destination guard + safe logging | **GREEN** |

## Verification

- Focused Jest: native intake + unknown-product + mandatory server suites **PASS** (includes harness-refusal test).
- UAT endpoint still enabled.
- **Physical-device re-verification REQUIRED** for founder acceptance (confetti + unverified Product Card).

## Metro access after fix

- URL: `exp://192.168.1.228:8081`
- Reload Expo Go after reconnect so the new backend URL is bundled.
