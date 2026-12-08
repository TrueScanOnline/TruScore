# Unknown-product contribution mode — change-control (AMBER)

**Date:** 2026-12-08  
**Starting SHA:** `88160ab9e303743d60d3df7d92d0075d6cc9af9f`  
**Branch:** `feat/w5-native-product-intake-20261208` (unmerged)

## Classification

| Change | Zone | Notes |
| --- | --- | --- |
| PacketContributionModal `unknown_product` entryIntent + section nav + name/photo fields | **AMBER** | Modal orchestration / UX extension of existing USER CONTRIBUTION popup. Reuses modal chrome; does not create a competing modal. |
| Coherent submit via NPF 3.0 `submitProductIntake` (not EA `transmitSessionToAuthority`) | **AMBER** | Submission orchestration switch for this mode only. Avoids partial EA admissions presented as completion. |
| Unverified Product Card preview (`ProductIntakeSubmissionPreview`) after durable receipt | **GREEN** | Presentation only; no score, Rated pillar, Confidence, or catalogue cache insert. |
| Client gate `EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE` remains default OFF | **GREEN** | No production/public feature enablement. |
| Evidence Authority admission semantics | **unchanged / RED if touched** | Not modified. |
| Authoritative product creation, scoring, publication | **unchanged / RED if touched** | Not modified. |
| Deploy `/api/product-intake` or `productIntakePg` to UAT | **separate approval** | Still required for live durable receipt. Not deployed in this change. |

## NPF 3.0 contract support

| Required / optional | Contract field | Supported? |
| --- | --- | --- |
| Product name (mandatory) | `productName` | Yes |
| Product photo (mandatory) | `photos[]` (`front_of_pack`) | Yes |
| Nutrition (mandatory) | `nutritionText` (serialized from existing NPF structured form) | Yes (text payload; structured UI on device) |
| Ingredients (mandatory) | `ingredientsText` | Yes |
| Origins (optional) | `originsText` | Yes |
| Packet claims (optional) | `claimsText` + `certificationsText` | Yes |
| Durable receipt | `receiptId` + `receiptToken` + status | Yes when API enabled |
| Idempotency | `Idempotency-Key` / `idempotencyKey` | Yes |

**Missing capability for live UAT:** UAT host still returns **404** for `/api/product-intake` until a non-production deploy with `RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1`. Client fails closed (no confetti, draft retained). No local harness substituted.

## Invariants preserved

- INV consumption: unverified preview never shows a fabricated Rveel Score / Rated / published Confidence.
- EA admission path for normal contributions unchanged.
- When an authorised published product later resolves, Result uses the existing pipeline unchanged.
