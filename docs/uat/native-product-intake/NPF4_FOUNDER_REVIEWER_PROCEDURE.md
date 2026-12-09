# NPF4 founder reviewer procedure (Instruction 005 F7)

Authenticated Gate 2 only. Ordinary consumers must not act as founder reviewers.

## Prerequisites

- Isolated backend: `truscoreapi-npf4-uat` (project id `prj_dC5YMFaZNZslGng8krZhluYfnyJu`)
- Env: `NPF_FOUNDER_ADMIN_SECRET` (≥16 chars) **or** allowlisted EA contributor in `NPF_REVIEWER_ALLOWLIST`
- Candidate receipt id from consumer submission (`pir_…`)

## Record substantive findings

`POST /api/npf-review` with Authorization bearer (founder admin secret or allowlisted contributor) and body:

```json
{
  "receiptId": "pir_…",
  "decision": "approved",
  "notes": "Founder review complete for UAT barcode …",
  "findings": {
    "barcodeAssociation": { "verdict": "pass", "note": "…" },
    "productIdentity": { "verdict": "pass", "note": "…" },
    "foodBeverageScope": { "verdict": "pass", "note": "…" },
    "productNameAndBrand": { "verdict": "pass", "note": "…" },
    "ingredientsEvidence": { "verdict": "pass", "note": "…" },
    "nutritionBasisUnitsValues": { "verdict": "pass", "note": "…" },
    "requiredEvidenceAssets": { "verdict": "pass", "note": "…" },
    "domainValidation": { "verdict": "pass", "note": "…" },
    "contributorEligibility": { "verdict": "pass", "note": "…" },
    "externalPublicationConsent": { "verdict": "pass", "note": "…" },
    "unresolvedConflicts": { "verdict": "pass", "note": "None." }
  }
}
```

Approved decisions without the full findings set are rejected (`substantive_findings_required`).

## Promote / worker

1. `POST /api/npf-promote` (same reviewer auth) for the receipt.
2. Cron or `POST /api/npf-publication-worker` with `Authorization: Bearer $NPF_WORKER_SECRET`.

Do not approve machine-only. Do not use production credentials on the isolated project.
