# NPF 3.0 — RED handoff implementation (founder-authorised)

**Date:** 2026-12-08  
**Preserved base:** `7a3a4f2a9e5e5a3651686ac609daecd4abf87b94`  
**Boundary report:** `0e4ffcf9b96f96a08eac9b16d0a4f49b8e905add`  
**Branch:** `feat/w5-native-product-intake-20261208` (unmerged)

## Authorisation

Founder approved a narrowly bounded RED extension for unknown-product identity + OFF/Vercel handoff.  
Admission criteria, scoring methodology, Core Truth requirements, and publication rules were **not** changed.

## What was implemented

1. After durable candidate receipt → async `runProductIntakeHandoff` (idempotent per `product-intake:{receiptId}`).
2. **EA:** finalize + submit ingredients, nutrition (parsed), origins (parsed), claims, certifications via existing contracts.
3. **OFF fields:** existing `queueOffDispatch` / `dispatchPendingOff`, with narrow `product_name` projection for new-product identity.
4. **OFF photo:** existing `dispatchOffImage` using durable candidate front bytes.
5. Independent status rows in `rveel_product_intake_handoff` (ea / off fields / off image).
6. Candidate Product Page + SecureStore restore preserved; authoritative retrieval still wins.
7. Synthetic barcodes (`2099…`) never write live OFF.
8. Live OFF handoff requires `RVEEL_PRODUCT_INTAKE_OFF_HANDOFF_EXECUTE=1` **or** barcode on `RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES` (plus existing `OFF_LIVE_WRITE_*`).

## Founder barcode `9414125000103`

- OFF read API: **product not found** (eligible for create, not an update of an existing record).
- Live OFF write for this barcode remains gated until founder sets the allowlist / execute env after confirming the pack is a genuine product.
- Device SecureStore restore from `7a3a4f2` remains the recovery path for the contributed Product Page without full re-entry.

## Classification

| Change | Zone |
| --- | --- |
| Post-receipt EA/OFF handoff + `product_name` OFF field | **RED (authorised)** |
| Handoff status table / parsers / preview messaging | GREEN/AMBER support |
| Admission rules / scoring / Core Truth / publication latch | **unchanged** |
| Manual-product / client OFF create reactivation | **not done** |
