# OFF remediation — synthetic product 2099000000088

**Date:** 2026-12-08  
**Incident record:** `NPF3_CONTROLLED_ACCEPTANCE_OFF_INCIDENT_20261208.md`  
**Destructive cleanup:** **not performed** (no unauthorised OFF delete)

## Contaminating record

| Field | Value |
| --- | --- |
| Barcode | `2099000000088` |
| OFF product URL | https://world.openfoodfacts.org/product/2099000000088 |
| Product name | Handoff Probe 2 |
| Ingredients | Sugar, Fruit |
| Photos | none / not required for removal |

## Recommended OFF-compliant remediation

1. Sign in to Open Food Facts with the Rveel contributor account used for UAT writes.  
2. Open https://world.openfoodfacts.org/product/2099000000088  
3. Prefer OFF contributor tools: mark as **incorrect / test product**, or request removal via OFF support if the UI does not allow deletion.  
4. Cite: accidental UAT probe write from Rveel Evidence Authority dispatch before fail-closed barcode allowlisting.  
5. Do **not** invent replacement consumer data for this barcode.

## Safeguard confirmation after incident

- All outbound live OFF field and image transports require `RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES` plus non-synthetic barcode.  
- Synthetic `2099…` barcodes are blocked even if mistakenly allowlisted.  
- Previously **sent** synthetic dispatch rows are historical; new retries cannot create further synthetic OFF writes while the gate remains deployed.  
- After authorised genuine write for `516095099046`, the temporary allowlist was **removed** and UAT returned to fail-closed.
