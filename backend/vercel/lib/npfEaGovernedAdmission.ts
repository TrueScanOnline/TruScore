/**
 * Real governed EA admission for NPF durable-authorisation redemption.
 *
 * Ingredients/nutrition reuse the shared EA→OFF projection/dispatch path.
 * Origins / packet claims / certifications admit to EA only (never OFF).
 */

import { createHash } from 'crypto';
import type { Pool } from 'pg';
import { parseIntakeNutritionText } from '../truescan-src/productIntake/handoffParse';
import {
  rejectEvidenceAuthorityActionIfPolicyActive,
  submitPayloadUsesProhibitedMvpSource,
} from './mvpContributionInputPolicy';
import type { NpfDurableEaAuthorization } from './npfDurableEaAuthorization';
import {
  assertIngredientsNutritionOffFieldsOnly,
  createEvidenceAuthorityForPool,
} from './evidenceAuthorityLiveFactory';
import {
  buildNpfExclusiveDomainUnits,
  type NpfExclusiveTexts,
} from './npfExclusiveDomainAdmission';

export type NpfGovernedAdmissionResult =
  | {
      ok: true;
      snapshotVerified: boolean;
      versionIds: string[];
      admissionSeqs: number[];
      offDispatch: { queued: number; sent: number; failed: number };
    }
  | { ok: false; reason: string };

export type NpfAdmissionCandidate = {
  receiptId: string;
  barcode: string;
  payloadFingerprint: string | null;
  ingredientsText: string | null;
  nutritionText: string | null;
  originsText?: string | null;
  claimsText?: string | null;
  certificationsText?: string | null;
};

function exclusiveTexts(candidate: NpfAdmissionCandidate): NpfExclusiveTexts {
  return {
    originsText: candidate.originsText ?? null,
    claimsText: candidate.claimsText ?? null,
    certificationsText: candidate.certificationsText ?? null,
  };
}

/**
 * Admit reviewed NPF evidence for the original contributor.
 * Success requires independent snapshot verification — HTTP/outcome alone is insufficient.
 */
export async function performNpfGovernedEaAdmission(input: {
  pool: Pool;
  contributorId: string;
  auth: NpfDurableEaAuthorization;
  candidate: NpfAdmissionCandidate;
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

  const unitIdBase = `npf_unit_${createHash('sha256')
    .update(`${candidate.receiptId}:${candidate.payloadFingerprint}:ingredients_nutrition`)
    .digest('hex')
    .slice(0, 24)}`;
  const sessionId = `npf_sess_${createHash('sha256')
    .update(auth.authorizationId)
    .digest('hex')
    .slice(0, 24)}`;

  const exclusive = buildNpfExclusiveDomainUnits({
    barcode: candidate.barcode,
    sessionId,
    unitIdBase,
    texts: exclusiveTexts(candidate),
  });
  if (!exclusive.ok) return { ok: false, reason: exclusive.reason };

  for (const domain of ['origins', 'packet_claims', 'certifications'] as const) {
    const needed = exclusive.facts.some((fact) => fact.domain === domain);
    if (needed && !auth.permittedDomains.includes(domain)) {
      return { ok: false, reason: `npf_ea_domain_not_authorised:${domain}` };
    }
  }

  const ingredientsUnitId = `${unitIdBase}_ingredients_nutrition`;
  const facts = [
    {
      domain: 'ingredients_nutrition' as const,
      ingredientsText: candidate.ingredientsText.trim(),
      nutritionBasis: nutrition.basis,
      nutriments: nutrition.amounts,
      unitId: ingredientsUnitId,
    },
    ...exclusive.facts,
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

  const service = createEvidenceAuthorityForPool(pool);

  const finalizedIngredients = await service.finalizeManualTextAsset({
    contributorId,
    barcode: candidate.barcode,
    sessionId,
    unitId: ingredientsUnitId,
    domain: 'ingredients_nutrition',
    ingredientsText: candidate.ingredientsText.trim(),
    nutritionBasis: nutrition.basis,
    nutritionAmounts: nutrition.amounts,
    packetAbsence: false,
  });
  if (!finalizedIngredients.ok) {
    return { ok: false, reason: `npf_ea_finalize_failed:${finalizedIngredients.reason}` };
  }

  const assetByUnit = new Map<string, string>();
  assetByUnit.set(ingredientsUnitId, finalizedIngredients.assetId);

  for (const draft of exclusive.drafts) {
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      ...draft,
    });
    if (!finalized.ok) {
      return { ok: false, reason: `npf_ea_finalize_failed:${draft.domain}:${finalized.reason}` };
    }
    assetByUnit.set(draft.unitId, finalized.assetId);
  }

  const submitOutcome = await service.submit(contributorId, {
    idempotencyKey: admissionKey,
    barcode: candidate.barcode,
    facts: facts.map((fact) => ({
      ...fact,
      finalizedAssetId: assetByUnit.get(fact.unitId!) || finalizedIngredients.assetId,
    })),
  });

  if (submitOutcome.status !== 'admitted') {
    return {
      ok: false,
      reason: `npf_ea_submit_not_admitted:${submitOutcome.status}`,
    };
  }

  // Field-destination guard: only ingredients/nutrition keys may be queued for OFF.
  const queued = (submitOutcome.snapshot?.offDispatch || []).filter(
    (row) => row.status === 'pending' || row.status === 'pending_unconfigured'
  );
  for (const row of queued) {
    const check = assertIngredientsNutritionOffFieldsOnly(row.fields || {});
    if (!check.ok) {
      return {
        ok: false,
        reason: `npf_ea_off_payload_forbidden:${check.keys.join(',')}`,
      };
    }
  }

  // Reuse ordinary EA dispatch continuation (gated; no-op when unarmed / test).
  const dispatched = await service.dispatchPendingOff(candidate.barcode);

  const snapshot = await service.snapshot(candidate.barcode);
  if (snapshot.authorityEnv !== service.authorityEnv) {
    return { ok: false, reason: 'npf_ea_snapshot_env_mismatch' };
  }
  const matched = (snapshot.prevailing || []).some((row) => {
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

  // Exclusive domains that were submitted must appear in the snapshot.
  for (const domain of ['origins', 'packet_claims', 'certifications'] as const) {
    const expected = exclusive.facts.filter((fact) => fact.domain === domain).length;
    if (expected === 0) continue;
    const found = (snapshot.prevailing || []).filter((row) => {
      const evidence = row.evidence as { domain?: string; admissionStatus?: string };
      return evidence.domain === domain && (!evidence.admissionStatus || evidence.admissionStatus === 'admitted');
    }).length;
    if (found < expected) {
      return { ok: false, reason: `npf_ea_snapshot_missing_exclusive:${domain}` };
    }
  }

  return {
    ok: true,
    snapshotVerified: true,
    versionIds: submitOutcome.versionIds,
    admissionSeqs: submitOutcome.admissionSeqs,
    offDispatch: {
      queued: queued.length,
      sent: dispatched.sent,
      failed: dispatched.failed,
    },
  };
}
