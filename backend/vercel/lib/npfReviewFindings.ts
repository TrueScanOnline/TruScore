/**
 * Substantive NPF-VP-0 reviewer findings (Instruction 005 F7).
 *
 * A generic approved decision + nonempty notes is insufficient.
 */

export const NPF_REQUIRED_FINDING_KEYS = [
  'barcodeAssociation',
  'productIdentity',
  'foodBeverageScope',
  'productNameAndBrand',
  'ingredientsEvidence',
  'nutritionBasisUnitsValues',
  'requiredEvidenceAssets',
  'domainValidation',
  'contributorEligibility',
  'externalPublicationConsent',
  'unresolvedConflicts',
] as const;

export type NpfRequiredFindingKey = (typeof NPF_REQUIRED_FINDING_KEYS)[number];

export type NpfFindingVerdict = 'pass' | 'fail' | 'not_applicable' | 'unresolved';

export type NpfReviewFindings = Record<
  NpfRequiredFindingKey,
  { verdict: NpfFindingVerdict; note: string }
>;

export function parseNpfReviewFindings(
  value: unknown
): { ok: true; findings: NpfReviewFindings } | { ok: false; reason: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, reason: 'findings_required' };
  }
  const raw = value as Record<string, unknown>;
  const findings = {} as NpfReviewFindings;
  for (const key of NPF_REQUIRED_FINDING_KEYS) {
    const entry = raw[key];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: `finding_missing:${key}` };
    }
    const verdict = (entry as { verdict?: unknown }).verdict;
    const note = (entry as { note?: unknown }).note;
    if (
      verdict !== 'pass' &&
      verdict !== 'fail' &&
      verdict !== 'not_applicable' &&
      verdict !== 'unresolved'
    ) {
      return { ok: false, reason: `finding_verdict_invalid:${key}` };
    }
    if (typeof note !== 'string' || !note.trim()) {
      return { ok: false, reason: `finding_note_required:${key}` };
    }
    findings[key] = { verdict, note: note.trim().slice(0, 500) };
  }
  return { ok: true, findings };
}

/**
 * Approved publication requires every finding to pass (or justified N/A),
 * with unresolvedConflicts explicitly pass (none unresolved).
 */
export function findingsPermitApproval(findings: NpfReviewFindings): boolean {
  for (const key of NPF_REQUIRED_FINDING_KEYS) {
    const { verdict } = findings[key];
    if (key === 'unresolvedConflicts') {
      if (verdict !== 'pass') return false;
      continue;
    }
    if (verdict !== 'pass' && verdict !== 'not_applicable') return false;
  }
  return true;
}

export function serializeFindings(findings: NpfReviewFindings): string {
  return JSON.stringify(findings);
}
