/**
 * NPF-VP-0 verification protocol.
 *
 * GATE1 acknowledges a structurally valid, durably stored intake. GATE2 is a
 * separate publication decision. Machine checks may assist a reviewer but can
 * never manufacture GATE2 approval.
 */

import {
  findingsPermitApproval,
  parseNpfReviewFindings,
  type NpfReviewFindings,
} from './npfReviewFindings';

export const NPF_VERIFICATION_PROTOCOL = 'NPF-VP-0' as const;

export type NpfHumanVerificationDecision = {
  decision: 'approved' | 'more_info' | 'reject' | 'human_review';
  reviewerId: string;
  decidedAt: string;
  notes: string;
  /** Required for approved decisions — full NPF-VP-0 finding set. */
  findings?: NpfReviewFindings | null;
};

export type NpfMachineVerificationAssist = {
  checkId: string;
  outcome: 'pass' | 'warn' | 'fail' | 'unknown';
  detail?: string;
};

export type NpfGate1Input = {
  mandatoryTextValid: boolean;
  mandatoryEvidenceBytesStored: boolean;
  evidenceHashesVerified: boolean;
};

export function evaluateNpfGate1(
  input: NpfGate1Input
):
  | { ok: true; gate: 'GATE1'; lifecycleStatus: 'received' }
  | { ok: false; gate: 'GATE1'; lifecycleStatus: 'pending_evidence'; reasons: string[] } {
  const reasons: string[] = [];
  if (!input.mandatoryTextValid) reasons.push('mandatory_text_invalid');
  if (!input.mandatoryEvidenceBytesStored) reasons.push('mandatory_evidence_not_stored');
  if (!input.evidenceHashesVerified) reasons.push('evidence_hash_unverified');
  return reasons.length
    ? { ok: false, gate: 'GATE1', lifecycleStatus: 'pending_evidence', reasons }
    : { ok: true, gate: 'GATE1', lifecycleStatus: 'received' };
}

function validDecision(
  value: NpfHumanVerificationDecision | null | undefined
): value is NpfHumanVerificationDecision {
  if (!value) return false;
  if (!['approved', 'more_info', 'reject', 'human_review'].includes(value.decision)) return false;
  if (!value.reviewerId.trim() || !value.notes.trim()) return false;
  if (!Number.isFinite(Date.parse(value.decidedAt))) return false;
  if (value.decision === 'approved') {
    const parsed = parseNpfReviewFindings(value.findings);
    if (!parsed.ok || !findingsPermitApproval(parsed.findings)) return false;
  }
  return true;
}

export function evaluateNpfGate2ForUat(input: {
  humanDecision: NpfHumanVerificationDecision | null | undefined;
  machineAssists?: NpfMachineVerificationAssist[];
}):
  | {
      ok: true;
      gate: 'GATE2';
      decision: NpfHumanVerificationDecision['decision'];
      publishable: boolean;
    }
  | {
      ok: false;
      gate: 'GATE2';
      reason: 'explicit_human_decision_required' | 'substantive_findings_required';
      publishable: false;
    } {
  // machineAssists are intentionally not consulted for authorization.
  void input.machineAssists;
  if (!input.humanDecision) {
    return {
      ok: false,
      gate: 'GATE2',
      reason: 'explicit_human_decision_required',
      publishable: false,
    };
  }
  if (
    input.humanDecision.decision === 'approved' &&
    (!input.humanDecision.findings || !findingsPermitApproval(input.humanDecision.findings))
  ) {
    return {
      ok: false,
      gate: 'GATE2',
      reason: 'substantive_findings_required',
      publishable: false,
    };
  }
  if (!validDecision(input.humanDecision)) {
    return {
      ok: false,
      gate: 'GATE2',
      reason: 'explicit_human_decision_required',
      publishable: false,
    };
  }
  return {
    ok: true,
    gate: 'GATE2',
    decision: input.humanDecision.decision,
    publishable: input.humanDecision.decision === 'approved',
  };
}
