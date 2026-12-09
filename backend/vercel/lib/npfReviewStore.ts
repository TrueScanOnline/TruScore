import { randomBytes } from 'crypto';
import type { Pool } from 'pg';
import {
  NPF_VERIFICATION_PROTOCOL,
  type NpfHumanVerificationDecision,
} from './npfVerificationProtocol';
import {
  findingsPermitApproval,
  parseNpfReviewFindings,
  serializeFindings,
  type NpfReviewFindings,
} from './npfReviewFindings';

export type NpfStoredVerificationDecision = NpfHumanVerificationDecision & {
  decisionId: string;
  receiptId: string;
  canonicalGtin: string;
  evidenceFingerprint: string;
  protocolVersion: typeof NPF_VERIFICATION_PROTOCOL;
  invalidatedAt: Date | null;
  findings: NpfReviewFindings | null;
};

export const NPF_REVIEW_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_verification_decisions (
  decision_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  canonical_gtin TEXT NOT NULL,
  evidence_fingerprint TEXT NOT NULL,
  protocol_version TEXT NOT NULL,
  decision TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  notes TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL,
  invalidated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_review_binding
  ON rveel_npf_verification_decisions
  (receipt_id, canonical_gtin, evidence_fingerprint, protocol_version, decided_at DESC);
ALTER TABLE rveel_npf_verification_decisions
  ADD COLUMN IF NOT EXISTS findings_json JSONB;
`;

export async function ensureNpfReviewSchema(db: Pick<Pool, 'query'>): Promise<void> {
  await db.query(NPF_REVIEW_DDL);
}

export async function saveNpfVerificationDecision(
  pool: Pool,
  input: {
    receiptId: string;
    canonicalGtin: string;
    evidenceFingerprint: string;
    reviewerId: string;
    decision: NpfHumanVerificationDecision['decision'];
    notes: string;
    findings?: unknown;
    now?: Date;
  }
): Promise<NpfStoredVerificationDecision> {
  if (
    !/^pir_[a-f0-9]{24}$/.test(input.receiptId) ||
    !/^\d{8,14}$/.test(input.canonicalGtin) ||
    !/^[a-f0-9]{64}$/.test(input.evidenceFingerprint) ||
    !/^[a-f0-9]{64}$/.test(input.reviewerId) ||
    !['approved', 'more_info', 'reject', 'human_review'].includes(input.decision) ||
    !input.notes.trim()
  ) {
    throw new Error('npf_review_decision_invalid');
  }

  let findings: NpfReviewFindings | null = null;
  if (input.decision === 'approved') {
    const parsed = parseNpfReviewFindings(input.findings);
    if (!parsed.ok || !findingsPermitApproval(parsed.findings)) {
      throw new Error('npf_review_findings_incomplete');
    }
    findings = parsed.findings;
  } else if (input.findings != null) {
    const parsed = parseNpfReviewFindings(input.findings);
    if (!parsed.ok) throw new Error('npf_review_findings_invalid');
    findings = parsed.findings;
  }

  const decidedAt = input.now ?? new Date();
  const decisionId = `npfr_${randomBytes(12).toString('hex')}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE rveel_npf_verification_decisions
          SET invalidated_at = $2
        WHERE receipt_id = $1
          AND invalidated_at IS NULL
          AND evidence_fingerprint <> $3`,
      [input.receiptId, decidedAt.toISOString(), input.evidenceFingerprint]
    );
    const { rows } = await client.query(
      `INSERT INTO rveel_npf_verification_decisions (
         decision_id, receipt_id, canonical_gtin, evidence_fingerprint,
         protocol_version, decision, reviewer_id, notes, decided_at, findings_json
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
       RETURNING decision_id, receipt_id, canonical_gtin, evidence_fingerprint,
                 protocol_version, decision, reviewer_id, notes, decided_at,
                 invalidated_at, findings_json`,
      [
        decisionId,
        input.receiptId,
        input.canonicalGtin,
        input.evidenceFingerprint,
        NPF_VERIFICATION_PROTOCOL,
        input.decision,
        input.reviewerId,
        input.notes.trim().slice(0, 4000),
        decidedAt.toISOString(),
        findings ? serializeFindings(findings) : null,
      ]
    );
    await client.query('COMMIT');
    return mapDecision(rows[0]);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function getBoundNpfVerificationDecision(
  db: Pick<Pool, 'query'>,
  input: {
    receiptId: string;
    canonicalGtin: string;
    evidenceFingerprint: string;
  }
): Promise<NpfStoredVerificationDecision | null> {
  const { rows } = await db.query(
    `SELECT decision_id, receipt_id, canonical_gtin, evidence_fingerprint,
            protocol_version, decision, reviewer_id, notes, decided_at,
            invalidated_at, findings_json
       FROM rveel_npf_verification_decisions
      WHERE receipt_id = $1
        AND canonical_gtin = $2
        AND evidence_fingerprint = $3
        AND protocol_version = $4
        AND invalidated_at IS NULL
      ORDER BY decided_at DESC, decision_id DESC
      LIMIT 1`,
    [input.receiptId, input.canonicalGtin, input.evidenceFingerprint, NPF_VERIFICATION_PROTOCOL]
  );
  return rows[0] ? mapDecision(rows[0]) : null;
}

function mapDecision(row: any): NpfStoredVerificationDecision {
  let findings: NpfReviewFindings | null = null;
  if (row.findings_json) {
    const parsed = parseNpfReviewFindings(
      typeof row.findings_json === 'string' ? JSON.parse(row.findings_json) : row.findings_json
    );
    if (parsed.ok) findings = parsed.findings;
  }
  return {
    decisionId: row.decision_id,
    receiptId: row.receipt_id,
    canonicalGtin: row.canonical_gtin,
    evidenceFingerprint: row.evidence_fingerprint,
    protocolVersion: row.protocol_version,
    decision: row.decision,
    reviewerId: row.reviewer_id,
    notes: row.notes,
    decidedAt: new Date(row.decided_at).toISOString(),
    invalidatedAt: row.invalidated_at ? new Date(row.invalidated_at) : null,
    findings,
  };
}
