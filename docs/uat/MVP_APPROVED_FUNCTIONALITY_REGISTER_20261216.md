# Rveel MVP — approved-functionality register (pre-build lock)

**Instruction 029 consolidation**  
**Branch:** `release/mvp-founder-acceptance`  
**Permanent baseline (unchanged):** `rveel-mvp-founder-baseline-20261216` @ `9781c2eb18fefe630c327c188ad45d556a677f35`  
**Pre-build tag:** `rveel-mvp-prebuild-approved-20261216` (final SHA at lock)  
**Backend:** `https://truscoreapi-npf4-uat.vercel.app`

Status legend: **PASS** = demonstrated this cycle (source + config and/or live/runtime as noted). **BLOCKED** = mandatory pre-build item not physically demonstrated on clean native install. **FAIL** = broken (none left open at lock). Historical founder acceptance does not equal current physical native acceptance.

| Feature | Approval / acceptance reference | Implementation | Required entitlements | Backend / schema | Verification this cycle | Status |
|---------|----------------------------------|----------------|----------------------|------------------|-------------------------|--------|
| Onboarding (legal → complete) | First-run UX docs; `app/onboarding.tsx` | `app/onboarding.tsx`, settings store | — | Legal acceptance path | Source: requests tutorial only after `result.ok`; unit tutorialFirstRun | PASS (source+unit) |
| Automatic first-time Tutorial | Tutorial T1–T8; `tutorialFirstRun.test.ts` | `TutorialHost`, `tutorialController`, `tutorialPersistence` | — | Local `@rveel_tutorial_state_v1` | Unit: auto-offer once, no replay after complete/skip; root mount; Help replay | PASS (source+unit); **BLOCKED** clean-device physical UI sequence |
| Tutorial replay | Help & Support “Take the tour again” | `HelpSupportScreen` → `startTutorial('replay')` | — | Same persistence | Source+unit | PASS (source+unit) |
| Barcode scanning | Wave 5 UAT | `app/index.tsx` scan | Camera | — | Historical + source present | PASS (historical+source); physical native pending |
| Ordinary product retrieval | Wave 5 / EA | Result + EA | `EVIDENCE_AUTHORITY_ENV=uat` | NPF4 EA | Config verified | PASS (config); physical pending |
| Invalid / absent / limited / technical recovery | NPF2 master acceptance 20261208 | `productRecoveryCopy`, `ProductRecoveryState`, Result wiring | — | — | Unit recovery states; heading corrected to three dots | PASS (source+unit) |
| NPF heading exact | Founder 029: three full stops | `ABSENT_HERO_TITLE` | — | — | Equals `Oops... this is a little embarrassing.` | PASS (source+preflight) |
| NPF Add this product | NPF4 + 029 entitlement | Gate + `canOfferIntake` + PacketContributionModal unknown mode | `NATIVE_PRODUCT_INTAKE=1` + guided=1 | `/api/product-intake` enabled | Profiles+Metro entitled; backend 200 enabled:true; unit unknownProductMode | PASS (config+backend+unit); **BLOCKED** release-APK physical (no build this instruction) |
| NPF contribution / receipt / confetti | NPF4 intake | intakeClient, celebration copy | same | intake tables | Unit celebration + server contracts; no synthetic OFF | PASS (unit); physical pending |
| Four score pillars | Wave 5 doctrine §5 consumption | Result score surfaces | Asset flags | Governed scoring | No methodology change; 027 pillar invite consistency unit | PASS (unit+doctrine) |
| Nutrition / Ingredients / Origins / Packet Claims / Certifications | Wave 5 cards | Result cards; Origins/Claims/Certs EA-only | guided for contribute | EA/Vercel | 027 representation/Add rules | PASS (unit); physical pending |
| Additives & Allergens | W5-AD / S25 | Additives card | — | pack | Source present; historical | PASS (historical+source) |
| Confidence / Rateability / NR | Wave 3/5 | Score contract fail-closed | — | governed | Doctrine preserved | PASS (source+doctrine) |
| Community Agreements ×4 | WP09; Instruction 027 | `CommunityAgreementBar`, `/api/community-agreement` | `COMMUNITY_AGREEMENTS=1` | WP09 tables | Live wafer `9414125000103` all groups HTTP 200 eligible+revision; unknown fail-closed | PASS (live+unit) |
| Product/Parent Chaining | Chaining UAT | Identity chaining | — | OFF/chaining | Source; historical | PASS (historical+source) |
| Dynamic Signals + recalls | Dual UAT Expo rule | DSA Asset embed | `DYNAMIC_SIGNALS_ASSET=1`, recall path=1 | Asset | Profiles entitled | PASS (config) |
| Search / History / Favourites | Search2 / History2 / Favs2 acceptance docs | Tab screens | — | local+API | Historical SHAs in UAT list | PASS (historical+source) |
| Account + subscription | Account UX; native Qonversion | Account tab | — | subscription native | Source; Expo Go caveat for Qonversion | PASS (source); native paywall physical pending |
| Sharing / deep links | Share2 / app links | `linking.ts`, share origin NPF4 | share origin | share host | Config share origin NPF4 | PASS (config+source) |
| Contribution celebrations | Delight / intake | confetti + receipts | guided+intake | intake | Unit | PASS (unit) |
| Public OFF writes OFF | NPF4 isolation | client+server flags | writes=0, OFF_LIVE=0 | server | Profiles+preflight; no synthetic OFF | PASS (config) |

## Resolved founder configuration (effective)

Both `npf4-rc-founders-android` and `npf4-rc-founders-ios` resolve (with `extends`) to NPF4 UAT backend, UAT EA, guided+agreements+intake ON, store release 0, public OFF writes OFF, Signals Asset ON. Android versionCode **42** synced gradle↔eas. iOS build number configured **66** (65 consumed by prior finished non-entitled build `42d70cdb` — do not distribute that binary for NPF).

## Preflight

`node scripts/npf4-native-release-preflight.cjs` → **PASS** (evidence: `docs/uat/native-product-intake/evidence/npf4-029-preflight.txt`). Correct singular `/api/community-agreement`. Does not start EAS.

## Explicit non-claims

- No Android/iOS EAS build commenced under this consolidation instruction (Android `5a4a08be` canceled).
- Clean first-install Tutorial UI sequence on wiped device: **BLOCKED** pending authorised native build / founder physical run.
- NPF Add this product on standalone release APK: **BLOCKED** until authorised APK from this SHA (APK 41 lacked entitlement).
