# NPF 3.0 — Final live product acceptance evidence

**Date:** 2026-12-08  
**Branch:** `feat/w5-native-product-intake-20261208` (**unmerged**)  
**Implementation HEAD:** `4720deca338a96f6f2b75c345568ee0263c08a5d`  
**UAT deployment (fail-closed after allowlist removal):** `dpl_B6Q1eHayyVjtQdTMsfDSNZX2cqdr` → `https://truscoreapi-uat.vercel.app`  
**Authorised barcode only:** `516095099046` (Ice cream wafers)  
**Receipt reused:** `pir_5b982e586aed1796598f7ec6`

## Live OFF

| Check | Result |
| --- | --- |
| Product URL | https://world.openfoodfacts.org/product/516095099046 |
| Read-back `status` | `1` |
| `product_name` | Ice cream wafers |
| `ingredients_text` | Wheat flour, Cornflour, sugar, natural flavour, 322, 120,160, 500. |
| Nutrition | energy-kj 1500; fat 3.2; sat 1.1; carbs 72.1; sugars 1.1; proteins 7.5; sodium 0.225 g (from 225 mg); `nutrition_data_per=100g` |
| Front photograph | https://images.openfoodfacts.org/images/products/051/609/509/9046/front_en.4.400.jpg (HTTP 200) |
| Handoff | `eaStatus=ok`, `offFieldsStatus=ok` (`sent:2;failed:0`), `offImageStatus=ok` |

## Vercel EA prevailing

Eight prevailing subjects retained (ingredients + 7 nutrients). OFF dispatch rows `sent` with `http_200:fields saved`. No duplicate candidate rows created.

## Normal product resolution (no receipt)

`GET https://truscoreapi-uat.vercel.app/api/product-preview?barcode=516095099046` returns name, ingredients, nutriments, and front `image_url` without intake credentials. `trust_score` remains `null` under existing Rateability (categories incomplete / governed NR) — expected, not forced.

## Safeguards after completion

| Control | Result |
| --- | --- |
| Allowlist removed | `RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES` unset |
| Image `2099…` | 403 synthetic |
| Image `5160…` / `9414…` | 403 not_allowlisted |
| Production intake | 404 |
| Public client gate | OFF |
| Synthetic remediation doc | `NPF3_OFF_SYNTHETIC_REMEDIATION_2099000000088_20261208.md` (no destructive cleanup) |

## Metro

`exp://192.168.1.228:8081` — QR `docs/uat/native-product-intake/evidence/npi-metro-live-qr.png`

## Physical acceptance remaining

Founder device checklist still required for confetti → Product Page, rescan, Expo Go restart, and a second physical handset. Backend shared-lifecycle discovery is demonstrated via product-preview / OFF without receipt credentials.
