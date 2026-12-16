# Instruction 027 change manifest

- `src/contribution/resultContributionActions.ts` — shared representation predicates (nutrition/ingredients/origins/packet); Add only when genuinely missing
- `src/lib/scoreHighlights/highlightContributionLinks.ts` — pillar curtains use those actions (Transparency lanes independent)
- `src/__tests__/unit/wave5/highlightContributionLinks.test.ts` — represented-info suppression
- `src/__tests__/unit/claims/claimsPresentationConsistency.test.ts` — aligned with represented-packet rule
- `src/__tests__/unit/productIntake/npf4/instruction027.pillarAndAgreements.test.ts` — pillar + live NPF4 Community Agreement matrix
- `.env.development` — dedicated NPF4 UAT backend for Metro/Expo Go on this branch
- `eas.json` / `android/app/build.gradle` / `app.config.js` — unused build numbers 41 / 66
- Dedicated NPF4 DB: applied existing `db/migrations/20261107_wp09_community_agreements.sql` (restore infrastructure only)
