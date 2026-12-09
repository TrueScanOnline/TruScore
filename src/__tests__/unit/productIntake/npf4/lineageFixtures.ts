/**
 * Placeholder lineage fixtures for NPF-VP-0 mocked staging tests.
 * Replace only with governed, non-secret fixture IDs when the staging lineage
 * carrier is approved. Never put live OFF credentials or receipt tokens here.
 */
export const NPF_LINEAGE_FIXTURE_PLACEHOLDERS = {
  intentJobId: 'npfj_fixture_intent_0001',
  matchingObservedJobId: 'npfj_fixture_intent_0001',
  differentObservedJobId: 'npfj_fixture_preexisting_0002',
  absentObservedJobId: null,
} as const;
