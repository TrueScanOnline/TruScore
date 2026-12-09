/**
 * Real governed EA admission for NPF durable-authorisation redemption.
 *
 * Uses EvidenceAuthority finalizeManualText + submit + independent snapshot.
 * Does not mint contributors, does not enable OFF live field writes, and never
 * records mock success as admission.
 */

import { createHash } from 'crypto';
import type { Pool } from 'pg';
import { EvidenceAuthority } from '../truescan-src/evidenceAuthority/authority';
import { PostgresAuthorityStore } from './evidenceAuthorityPg';
import { parseIntakeNutritionText } from '../truescan-src/productIntake/handoffParse';
import {
  rejectEvidenceAuthorityActionIfPolicyActive,
  submitPayloadUsesProhibitedMvpSource,
} from './mvpContributionInputPolicy';
import type { NpfDurableEaAuthorization } from './npfDurableEaAuthorization';

export type NpfGovernedAdmissionResult =
  | { ok: true; snapshotVerified: boolean; versionIds: string[]; admissionSeqs: number[] }
  | { ok: false; reason: string };

type CandidateLike = {
  receiptId: string;
  barcode: string;
  payloadFingerprint: string | null;
  ingredientsText: string | null;
  nutritionText: string | null;
};

function createNpfAdmissionAuthority(pool: Pool): EvidenceAuthority {
  const authorityEnv =
    process.env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production' ? 'production' : 'uat';
  // Shared live OFF field execution remains disabled for isolated NPF UAT.
  return new EvidenceAuthority(new PostgresAuthorityStore(pool), {
    authorityEnv,
    founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
    offExecute: false,
    offCredentialsConfigured: false,
    offTarget: '',
  });
}

/**
 * Admit reviewed ingredients/nutrition for the original contributor.
 * Success requires independent snapshot verification — HTTP/outcome alone is insufficient.
 */
export async function performNpfGovernedEaAdmission(input: {
  pool: Pool;
  contributorId: string;
  auth: NpfDurableEaAuthorization;
  candidate: CandidateLike;
  admissionKey: string;
}): Promise<NpfGovernedAdmissionResult> {
  const { pool, contributorId, auth, candidate, admissionKey } = input;
  if (!contributorId.trim()) return { ok: false, reason: 'npf_ea_contributor_missing' };
  if (!candidate.ingredientsText?.trim() || !candidate.nutritionText?.trim()) {
    return { ok: false, reason: 'npf_ea_reviewed_text_incomplete' };
  }
  const nutrition = parseIntakeNutritionText(candidate.nutritionText);
  if (!nutrition || nutrition.amounts.length === 0) {
    return { ok: false, reason: 'npf_ea_nutrition_parse_failed' };
  }

  const unitId = `npf_unit_${createHash('sha256')
    .update(`${candidate.receiptId}:${candidate.payloadFingerprint}:ingredients_nutrition`)
    .digest('hex')
    .slice(0, 24)}`;
  const sessionId = `npf_sess_${createHash('sha256')
    .update(auth.authorizationId)
    .digest('hex')
    .slice(0, 24)}`;

  const facts = [
    {
      domain: 'ingredients_nutrition' as const,
      ingredientsText: candidate.ingredientsText.trim(),
      nutritionBasis: nutrition.basis,
      nutriments: nutrition.amounts,
      unitId,
    },
  ];

  const policyGate = rejectEvidenceAuthorityActionIfPolicyActive({
    action: 'submit',
    founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
    contributorId,
    submitUsesProhibitedSource: submitPayloadUsesProhibitedMvpSource({
      facts,
    }),
  });
  if (!policyGate.ok) {
    // Isolated NPF UAT may set RVEEL_MVP_PRESELECTED_ONLY=0; otherwise founder
    // allowlist bypass is required. Do not silently mock admission.
    return { ok: false, reason: `npf_ea_mvp_policy:${policyGate.error}` };
  }

  const finalizeGate = rejectEvidenceAuthorityActionIfPolicyActive({
    action: 'finalize-manual-text',
    founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
    contributorId,
    body: {
      domain: 'ingredients_nutrition',
      ingredientsText: candidate.ingredientsText,
      nutritionBasis: nutrition.basis,
      nutritionAmounts: nutrition.amounts,
    },
  });
  if (!finalizeGate.ok) {
    return { ok: false, reason: `npf_ea_mvp_policy:${finalizeGate.error}` };
  }

  const service = createNpfAdmissionAuthority(pool);
  const finalized = await service.finalizeManualTextAsset({
    contributorId,
    barcode: candidate.barcode,
    sessionId,
    unitId,
    domain: 'ingredients_nutrition',
    ingredientsText: candidate.ingredientsText.trim(),
    nutritionBasis: nutrition.basis,
    nutritionAmounts: nutrition.amounts,
    packetAbsence: false,
  });
  if (!finalized.ok) {
    return { ok: false, reason: `npf_ea_finalize_failed:${finalized.reason}` };
  }

  const submitOutcome = await service.submit(contributorId, {
    idempotencyKey: admissionKey,
    barcode: candidate.barcode,
    facts: facts.map(fact => ({
      ...fact,
      finalizedAssetId: finalized.assetId,
    })),
  });

  if (submitOutcome.status !== 'admitted') {
    return {
      ok: false,
      reason: `npf_ea_submit_not_admitted:${submitOutcome.status}`,
    };
  }

  // Independent authoritative snapshot — not the submit response alone.
  const snapshot = await service.snapshot(candidate.barcode);
  if (snapshot.authorityEnv !== service.authorityEnv) {
    return { ok: false, reason: 'npf_ea_snapshot_env_mismatch' };
  }
  const matched = (snapshot.prevailing || []).some(row => {
    const evidence = row.evidence as {
      domain?: string;
      contributorId?: string;
      submitterId?: string;
      admissionStatus?: string;
      ingredientsNutrition?: { ingredientsText?: string };
    };
    if (evidence.domain !== 'ingredients_nutrition') return false;
    if (evidence.admissionStatus && evidence.admissionStatus !== 'admitted') return false;
    const owner = evidence.contributorId || evidence.submitterId;
    if (owner && owner !== contributorId) return false;
    const text = evidence.ingredientsNutrition?.ingredientsText?.trim();
    if (text && text !== candidate.ingredientsText!.trim()) return false;
    return true;
  });
  if (!matched || submitOutcome.admissionSeqs.length === 0) {
    return { ok: false, reason: 'npf_ea_snapshot_missing_admitted_evidence' };
  }

  return {
    ok: true,
    snapshotVerified: true,
    versionIds: submitOutcome.versionIds,
    admissionSeqs: submitOutcome.admissionSeqs,
  };
}
