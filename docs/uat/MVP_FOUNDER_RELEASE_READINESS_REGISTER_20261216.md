# MVP founder release readiness register — Instruction 029

**Canonical branch:** `release/mvp-founder-acceptance`  
**Permanent baseline tag (immutable):** `rveel-mvp-founder-baseline-20261216` @ `9781c2eb18fefe630c327c188ad45d556a677f35`  
**Corrected RC tag:** `rveel-mvp-npf-intake-restore-20261216` (a6ce3c59842cbdbfce9b493f674d702c1cc4ed54)  
**Backend:** `https://truscoreapi-npf4-uat.vercel.app`  
**Profiles:** `npf4-rc-founders-android` / `npf4-rc-founders-ios`

## Effective configuration (Android build 41 / cancelled iOS 65)

| Source | `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` |
|--------|--------------------------------------|
| `eas.json` npf4-rc-founders-* (pre-029) | **missing** → baked as unset → gate OFF |
| `app.config.js` default when unset | `'0'` |
| `.env.development` (pre-029) | **missing** |
| Android APK 41 (`2d15a753`, SHA `efeb360`) | **OFF** — No Product Found without Add this product |
| Cancelled iOS `42d70cdb` (SHA `9781c2e`) | Same omission in profile |

## Mandatory NPF4 founder entitlements (post-029)

| Flag | Required | Notes |
|------|----------|-------|
| `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` | `1` | Required for Add this product |
| `EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION` | `1` | Required with intake + pillars |
| `EXPO_PUBLIC_MVP_COMMUNITY_AGREEMENTS` | `1` | WP09 thumbs |
| `EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV` | `uat` | |
| `EXPO_PUBLIC_BACKEND_URL` | NPF4 UAT host | Dedicated |
| `EXPO_PUBLIC_STORE_RELEASE` | `0` | Not public store |
| `EXPO_PUBLIC_NPF_PUBLIC_OFF_WRITES` | `0` | Real public OFF writes OFF |
| `OFF_LIVE_WRITE_EXECUTE` | `0` | |
| Backend `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED` | `1` | Live GET `/api/product-intake` → `enabled:true` |

## Feature register

| Feature | Implementation | Client flags | Backend / schema | Native effective (post-029) | Consumer entry | Acceptance |
|---------|----------------|--------------|------------------|-----------------------------|----------------|------------|
| NPF intake / Add this product | `ProductRecoveryState` + `PacketContributionModal` unknown-product + `intakeClient` | `NATIVE_PRODUCT_INTAKE=1` + guided=1 | `/api/product-intake`, intake tables | ON in both profiles | Scan unknown → NPF → Add this product | **CORRECTED** — was OFF on APK 41 |
| Nutrition pillar | Result nutrition card + contribution | guided=1 | EA UAT | ON | Result | PASS (prior RC; no methodology change) |
| Ingredients | Result + contribution | guided=1 | EA UAT | ON | Result | PASS (prior RC) |
| Origins | Result Origins (EA/Vercel only) | guided=1 | EA UAT | ON | Result | PASS — remains EA-only |
| Packet Claims | Result Packet Claims (EA/Vercel only) | guided=1 | EA UAT | ON | Result | PASS — remains EA-only |
| Certifications | Result certifications (EA/Vercel only) | — | EA UAT | ON | Result | PASS — remains EA-only |
| Additives & Allergens | About These Additives / allergens surfaces | — | pack + OFF fields | ON | Result | PASS (prior RC) |
| Four score pillars | Score consumption contract | Asset/Signals intact | governed scoring | ON | Result score | PASS — no scoring change |
| Confidence | Score/confidence presentation | — | governed | ON | Result | PASS |
| Rateability / NR | Fail-closed NR | — | governed | ON | Result | PASS |
| Community Agreements | `CommunityAgreementBar` + WP09 API | `COMMUNITY_AGREEMENTS=1` | WP09 tables on NPF4 | ON | Result thumbs | PASS (027 restore); physical re-check on APK 42 |
| Product/Parent Chaining | Identity chaining | — | OFF/chaining data | ON | Result identity | PASS (prior RC) |
| Signals + recalls | Dynamic Signals Asset | `DYNAMIC_SIGNALS_ASSET=1`, recall path=1 | Asset embed | ON | Result Signals | PASS |
| Search | Search 2.0 | — | backend search | ON | Search tab | PASS (prior approved) |
| History | History 2.0 | — | local + backend | ON | History tab | PASS (prior approved) |
| Favourites | Favourites 2.1 | — | local | ON | Favourites | PASS (prior approved) |
| Account | Account tab MVP | — | auth/subscription (native may differ on Expo Go) | ON in native | Account | PASS native; Expo Go Qonversion caveat remains |
| Sharing | Share flows | share origin NPF4 | share host | ON | Share | PASS (prior approved) |
| Onboarding / first-run | First-run experience | — | — | ON | First launch | PASS (prior approved) |
| Contribution celebrations / receipts | Confetti + receipt recovery | guided=1 + intake | intake receipts | ON with NPF | After submit | **CORRECTED path** — blocked when intake OFF |
| Guided Contributions | MVP gate | guided=1 | EA | ON | Add / contribute | PASS |
| Public OFF writes | NPF publication staging | writes=0 | OFF execute=0 | **OFF** | n/a | PASS — must stay OFF |

## Preflight

`node scripts/npf4-native-release-preflight.cjs` — must PASS before EAS.

## Doctrine

- No scoring methodology changes.
- Origins / Packet Claims / Certifications stay on Rveel EA/Vercel.
- No public App Store release from this RC.
- Permanent baseline tag never moved.

