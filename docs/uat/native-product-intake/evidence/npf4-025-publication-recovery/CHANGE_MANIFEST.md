# Instruction 025 change manifest

- `backend/vercel/lib/npfOffFieldsPublication.ts` — dispatch outstanding pending/failed even when peers are sent; arm pending_unconfigured when authorised; refuse withdrawn/stale lineage; optional `authority` seam for mocked OFF transport with real Postgres store
- `src/evidenceAuthority/authority.ts` — `armPendingUnconfiguredOff`
- `src/__tests__/unit/productIntake/npf4/instruction025.publicationRecovery.test.ts`
- evidence under `docs/uat/native-product-intake/evidence/npf4-025-publication-recovery/`
