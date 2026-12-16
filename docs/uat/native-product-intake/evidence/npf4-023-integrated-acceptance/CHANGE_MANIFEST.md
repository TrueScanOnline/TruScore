# Instruction 023 change manifest

- `src/evidenceAuthority/authority.ts` — include `submissionKey` on `offDispatch` snapshot rows
- `src/evidenceAuthority/types.ts` — `SharedEvidenceSnapshot.offDispatch.submissionKey`
- `backend/vercel/lib/npfOffFieldsPublication.ts` — require exact `submissionKey` match (no unscoped fallback)
- `src/__tests__/unit/productIntake/npf4/instruction023.integratedAcceptance.test.ts` — integrated runtime acceptance
- `scripts/npf4-023-acceptance.ps1` — reusable acceptance command
- evidence under `docs/uat/native-product-intake/evidence/npf4-023-integrated-acceptance/`
