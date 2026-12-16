# Instruction 024 change manifest

- `backend/vercel/lib/npfOffFieldsPublication.ts` — subset + combined coverage validation; keep 022 mismatch detail string
- `src/__tests__/unit/productIntake/npf4/instruction024.dispatchCompatibility.test.ts` — actual persisted fields + worker path
- `src/__tests__/unit/productIntake/npf4/instruction023.integratedAcceptance.test.ts` — stop substituting `fields: approved`
- evidence under `docs/uat/native-product-intake/evidence/npf4-024-dispatch-compatibility/`
