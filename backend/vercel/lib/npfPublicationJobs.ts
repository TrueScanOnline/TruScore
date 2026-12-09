/**
 * Durable NPF publication jobs with independent field/image outcomes.
 *
 * An intent row is committed before any outbound call. An uncertain outbound
 * result can only move to read-back/reconciliation; it is never blindly replayed.
 */

import { randomBytes } from 'crypto';
import type { Pool, PoolClient } from 'pg';

export type NpfPublicationTrack = 'identity_fields' | 'images';
export type NpfPublicationOutcomeStatus =
  | 'intent_persisted'
  | 'dispatching'
  | 'uncertain'
  | 'readback_required'
  | 'confirmed'
  | 'mismatch'
  | 'blocked'
  | 'manual_review';

export type NpfPublicationOutcome = {
  jobId: string;
  track: NpfPublicationTrack;
  status: NpfPublicationOutcomeStatus;
  attemptCount: number;
  detail: string | null;
  updatedAt: Date;
};

export const NPF_PUBLICATION_JOB_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_publication_jobs (
  job_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  canonical_gtin TEXT NOT NULL,
  destination TEXT NOT NULL,
  reservation_fencing_version BIGINT NOT NULL,
  intent_sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS rveel_npf_publication_job_outcomes (
  job_id TEXT NOT NULL REFERENCES rveel_npf_publication_jobs(job_id) ON DELETE CASCADE,
  track TEXT NOT NULL,
  status TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  detail TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (job_id, track)
);
CREATE INDEX IF NOT EXISTS idx_rveel_npf_publication_receipt
  ON rveel_npf_publication_jobs (receipt_id, created_at);
`;

export async function ensureNpfPublicationJobSchema(db: Pick<Pool, 'query'>): Promise<void> {
  await db.query(NPF_PUBLICATION_JOB_DDL);
}

export async function createNpfPublicationJob(
  pool: Pool,
  input: {
    receiptId: string;
    canonicalGtin: string;
    destination: 'staging' | 'blocked';
    reservationFencingVersion: number;
    intentSha256: string;
    tracks?: NpfPublicationTrack[];
  }
): Promise<{ jobId: string; outcomes: NpfPublicationOutcome[] }> {
  const tracks = Array.from(new Set(input.tracks ?? ['identity_fields', 'images']));
  if (!tracks.length || !/^[a-f0-9]{64}$/.test(input.intentSha256)) {
    throw new Error('npf_publication_intent_invalid');
  }
  const jobId = `npfj_${randomBytes(12).toString('hex')}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO rveel_npf_publication_jobs (
         job_id, receipt_id, canonical_gtin, destination,
         reservation_fencing_version, intent_sha256
       ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        jobId,
        input.receiptId,
        input.canonicalGtin,
        input.destination,
        input.reservationFencingVersion,
        input.intentSha256,
      ]
    );
    const outcomes: NpfPublicationOutcome[] = [];
    for (const track of tracks) {
      const { rows } = await client.query(
        `INSERT INTO rveel_npf_publication_job_outcomes (job_id, track, status)
         VALUES ($1,$2,'intent_persisted')
         RETURNING job_id, track, status, attempt_count, detail, updated_at`,
        [jobId, track]
      );
      outcomes.push(mapOutcome(rows[0]));
    }
    await client.query('COMMIT');
    return { jobId, outcomes };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function nextNpfPublicationAction(
  status: NpfPublicationOutcomeStatus
): 'dispatch_once' | 'readback' | 'none' {
  if (status === 'intent_persisted') return 'dispatch_once';
  if (status === 'uncertain' || status === 'readback_required') return 'readback';
  return 'none';
}

export async function claimNpfPublicationDispatch(
  db: Pick<PoolClient, 'query'>,
  jobId: string,
  track: NpfPublicationTrack
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_job_outcomes
        SET status = 'dispatching', attempt_count = attempt_count + 1, updated_at = NOW()
      WHERE job_id = $1 AND track = $2 AND status = 'intent_persisted'`,
    [jobId, track]
  );
  return result.rowCount === 1;
}

export async function recordNpfPublicationUncertain(
  db: Pick<Pool | PoolClient, 'query'>,
  jobId: string,
  track: NpfPublicationTrack,
  detail: string
): Promise<void> {
  await db.query(
    `UPDATE rveel_npf_publication_job_outcomes
        SET status = 'uncertain', detail = $3, updated_at = NOW()
      WHERE job_id = $1 AND track = $2 AND status = 'dispatching'`,
    [jobId, track, detail.slice(0, 1000)]
  );
}

export function reconcileNpfPublicationReadback(input: {
  available: boolean;
  matchesIntent: boolean;
  lineageMatches: boolean;
}): Extract<NpfPublicationOutcomeStatus, 'confirmed' | 'mismatch' | 'manual_review'> {
  if (!input.available) return 'manual_review';
  if (input.matchesIntent && input.lineageMatches) return 'confirmed';
  return 'mismatch';
}

export async function recordNpfPublicationReconciliation(
  db: Pick<Pool | PoolClient, 'query'>,
  input: {
    jobId: string;
    track: NpfPublicationTrack;
    status: 'confirmed' | 'mismatch' | 'manual_review';
    detail: string;
  }
): Promise<void> {
  await db.query(
    `UPDATE rveel_npf_publication_job_outcomes
        SET status = $3, detail = $4, updated_at = NOW()
      WHERE job_id = $1 AND track = $2
        AND status IN ('uncertain', 'readback_required', 'dispatching')`,
    [input.jobId, input.track, input.status, input.detail.slice(0, 1000)]
  );
}

function mapOutcome(row: any): NpfPublicationOutcome {
  return {
    jobId: row.job_id,
    track: row.track,
    status: row.status,
    attemptCount: Number(row.attempt_count),
    detail: typeof row.detail === 'string' ? row.detail : null,
    updatedAt: new Date(row.updated_at),
  };
}
