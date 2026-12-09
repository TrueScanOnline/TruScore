/**
 * Durable NPF publication jobs with independent field/image outcomes.
 *
 * An intent row is committed before any outbound call. An uncertain outbound
 * result can only move to read-back/reconciliation; it is never blindly replayed.
 */

import { randomBytes } from 'crypto';
import type { Pool, PoolClient } from 'pg';

export type NpfPublicationTrack = 'ea_admission' | 'identity_fields' | 'images';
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

export type NpfPublicationFence = {
  ownerId: string;
  fencingVersion: number;
};

export type NpfPublicationJob = {
  jobId: string;
  receiptId: string;
  canonicalGtin: string;
  destination: 'staging' | 'blocked';
  reservationOwnerId: string;
  reservationFencingVersion: number;
  intentSha256: string;
  intent: Record<string, unknown>;
  reviewerDecisionId: string;
  status: 'queued' | 'running' | 'completed' | 'blocked' | 'manual_review';
  createdAt: Date;
  updatedAt: Date;
};

export const NPF_PUBLICATION_JOB_DDL = `
CREATE TABLE IF NOT EXISTS rveel_npf_publication_jobs (
  job_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  canonical_gtin TEXT NOT NULL,
  destination TEXT NOT NULL,
  reservation_owner_id TEXT NOT NULL,
  reservation_fencing_version BIGINT NOT NULL,
  intent_sha256 TEXT NOT NULL,
  intent_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewer_decision_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued',
  claimed_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  summary TEXT,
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
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS reservation_owner_id TEXT;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS intent_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS reviewer_decision_id TEXT NOT NULL DEFAULT '';
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'queued';
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS summary TEXT;
CREATE INDEX IF NOT EXISTS idx_rveel_npf_publication_queue
  ON rveel_npf_publication_jobs (status, created_at);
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
    reservationOwnerId: string;
    reservationFencingVersion: number;
    intentSha256: string;
    intent: Record<string, unknown>;
    reviewerDecisionId: string;
    tracks?: NpfPublicationTrack[];
  }
): Promise<{ jobId: string; outcomes: NpfPublicationOutcome[] }> {
  const tracks = Array.from(
    new Set(input.tracks ?? ['ea_admission', 'identity_fields', 'images'])
  );
  if (
    !tracks.length ||
    !/^[a-f0-9]{64}$/.test(input.intentSha256) ||
    !/^npfr_[a-f0-9]{24}$/.test(input.reviewerDecisionId)
  ) {
    throw new Error('npf_publication_intent_invalid');
  }
  const jobId = `npfj_${randomBytes(12).toString('hex')}`;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO rveel_npf_publication_jobs (
         job_id, receipt_id, canonical_gtin, destination,
         reservation_owner_id, reservation_fencing_version, intent_sha256,
         intent_json, reviewer_decision_id, status
       )
       SELECT $1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'queued'
         FROM rveel_npf_gtin_reservations
        WHERE canonical_gtin = $3
          AND destination = $4
          AND owner_id = $5
          AND fencing_version = $6
          AND lease_expires_at > NOW()`,
      [
        jobId,
        input.receiptId,
        input.canonicalGtin,
        input.destination,
        input.reservationOwnerId,
        input.reservationFencingVersion,
        input.intentSha256,
        JSON.stringify(input.intent),
        input.reviewerDecisionId,
      ]
    );
    if (inserted.rowCount !== 1) throw new Error('npf_publication_fence_lost');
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

export async function claimNextNpfPublicationJob(
  pool: Pool
): Promise<NpfPublicationJob | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT job.job_id, job.status
         FROM rveel_npf_publication_jobs AS job
         JOIN rveel_npf_gtin_reservations AS reservation
           ON reservation.canonical_gtin = job.canonical_gtin
          AND reservation.destination = job.destination
          AND reservation.owner_id = job.reservation_owner_id
          AND reservation.fencing_version = job.reservation_fencing_version
          AND reservation.lease_expires_at > NOW()
        WHERE job.status = 'queued'
           OR (
             job.status = 'running'
             AND job.claimed_at < NOW() - INTERVAL '2 minutes'
             AND EXISTS (
               SELECT 1
                 FROM rveel_npf_publication_job_outcomes AS outcome
                WHERE outcome.job_id = job.job_id
                  AND outcome.status IN ('dispatching', 'uncertain', 'readback_required')
             )
           )
        ORDER BY job.created_at, job.job_id
        FOR UPDATE OF job SKIP LOCKED
        LIMIT 1`
    );
    if (!rows[0]) {
      await client.query('COMMIT');
      return null;
    }
    const claimed = await client.query(
      `UPDATE rveel_npf_publication_jobs AS job
          SET status = 'running', claimed_at = NOW(), updated_at = NOW()
         FROM rveel_npf_gtin_reservations AS reservation
        WHERE job.job_id = $1
          AND job.status = $2
          AND reservation.canonical_gtin = job.canonical_gtin
          AND reservation.destination = job.destination
          AND reservation.owner_id = job.reservation_owner_id
          AND reservation.fencing_version = job.reservation_fencing_version
          AND reservation.lease_expires_at > NOW()
        RETURNING job.*`,
      [rows[0].job_id, rows[0].status]
    );
    await client.query('COMMIT');
    return claimed.rows[0] ? mapJob(claimed.rows[0]) : null;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function findActiveNpfPublicationJob(
  db: Pick<Pool, 'query'>,
  input: { receiptId: string; intentSha256: string }
): Promise<NpfPublicationJob | null> {
  const { rows } = await db.query(
    `SELECT *
       FROM rveel_npf_publication_jobs
      WHERE receipt_id = $1
        AND intent_sha256 = $2
        AND status IN ('queued', 'running', 'completed', 'blocked', 'manual_review')
      ORDER BY created_at DESC, job_id DESC
      LIMIT 1`,
    [input.receiptId, input.intentSha256]
  );
  return rows[0] ? mapJob(rows[0]) : null;
}

export async function getNpfPublicationOutcomes(
  db: Pick<Pool | PoolClient, 'query'>,
  jobId: string
): Promise<NpfPublicationOutcome[]> {
  const { rows } = await db.query(
    `SELECT job_id, track, status, attempt_count, detail, updated_at
       FROM rveel_npf_publication_job_outcomes
      WHERE job_id = $1
      ORDER BY track`,
    [jobId]
  );
  return rows.map(mapOutcome);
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
  track: NpfPublicationTrack,
  fence: NpfPublicationFence
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_job_outcomes AS outcome
        SET status = 'dispatching', attempt_count = attempt_count + 1, updated_at = NOW()
       FROM rveel_npf_publication_jobs AS job
       JOIN rveel_npf_gtin_reservations AS reservation
         ON reservation.canonical_gtin = job.canonical_gtin
        AND reservation.destination = job.destination
      WHERE outcome.job_id = $1
        AND outcome.track = $2
        AND outcome.status = 'intent_persisted'
        AND job.job_id = outcome.job_id
        AND job.reservation_owner_id = $3
        AND job.reservation_fencing_version = $4
        AND reservation.owner_id = $3
        AND reservation.fencing_version = $4
        AND reservation.lease_expires_at > NOW()`,
    [jobId, track, fence.ownerId, fence.fencingVersion]
  );
  return result.rowCount === 1;
}

export async function recordNpfPublicationUncertain(
  db: Pick<Pool | PoolClient, 'query'>,
  jobId: string,
  track: NpfPublicationTrack,
  fence: NpfPublicationFence,
  detail: string
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_job_outcomes AS outcome
        SET status = 'uncertain', detail = $5, updated_at = NOW()
       FROM rveel_npf_publication_jobs AS job
       JOIN rveel_npf_gtin_reservations AS reservation
         ON reservation.canonical_gtin = job.canonical_gtin
        AND reservation.destination = job.destination
      WHERE outcome.job_id = $1
        AND outcome.track = $2
        AND outcome.status = 'dispatching'
        AND job.job_id = outcome.job_id
        AND job.reservation_owner_id = $3
        AND job.reservation_fencing_version = $4
        AND reservation.owner_id = $3
        AND reservation.fencing_version = $4
        AND reservation.lease_expires_at > NOW()`,
    [jobId, track, fence.ownerId, fence.fencingVersion, detail.slice(0, 1000)]
  );
  return result.rowCount === 1;
}

export async function recordNpfPublicationTrackResult(
  db: Pick<Pool | PoolClient, 'query'>,
  input: {
    jobId: string;
    track: NpfPublicationTrack;
    fence: NpfPublicationFence;
    status: 'confirmed' | 'blocked' | 'manual_review' | 'mismatch' | 'readback_required';
    detail: string;
  }
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_job_outcomes AS outcome
        SET status = $5, detail = $6, updated_at = NOW()
       FROM rveel_npf_publication_jobs AS job
       JOIN rveel_npf_gtin_reservations AS reservation
         ON reservation.canonical_gtin = job.canonical_gtin
        AND reservation.destination = job.destination
      WHERE outcome.job_id = $1
        AND outcome.track = $2
        AND outcome.status IN ('intent_persisted', 'dispatching', 'uncertain', 'readback_required')
        AND job.job_id = outcome.job_id
        AND job.reservation_owner_id = $3
        AND job.reservation_fencing_version = $4
        AND reservation.owner_id = $3
        AND reservation.fencing_version = $4
        AND reservation.lease_expires_at > NOW()`,
    [
      input.jobId,
      input.track,
      input.fence.ownerId,
      input.fence.fencingVersion,
      input.status,
      input.detail.slice(0, 1000),
    ]
  );
  return result.rowCount === 1;
}

export async function finishNpfPublicationJob(
  db: Pick<Pool | PoolClient, 'query'>,
  input: {
    jobId: string;
    fence: NpfPublicationFence;
    status: 'completed' | 'blocked' | 'manual_review';
    summary: string;
  }
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_jobs AS job
        SET status = $4, summary = $5, completed_at = NOW(), updated_at = NOW()
       FROM rveel_npf_gtin_reservations AS reservation
      WHERE job.job_id = $1
        AND job.status = 'running'
        AND job.reservation_owner_id = $2
        AND job.reservation_fencing_version = $3
        AND reservation.canonical_gtin = job.canonical_gtin
        AND reservation.destination = job.destination
        AND reservation.owner_id = $2
        AND reservation.fencing_version = $3
        AND reservation.lease_expires_at > NOW()`,
    [
      input.jobId,
      input.fence.ownerId,
      input.fence.fencingVersion,
      input.status,
      input.summary.slice(0, 1000),
    ]
  );
  return result.rowCount === 1;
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
    fence: NpfPublicationFence;
    status: 'confirmed' | 'mismatch' | 'manual_review';
    detail: string;
  }
): Promise<boolean> {
  const result = await db.query(
    `UPDATE rveel_npf_publication_job_outcomes AS outcome
        SET status = $5, detail = $6, updated_at = NOW()
       FROM rveel_npf_publication_jobs AS job
       JOIN rveel_npf_gtin_reservations AS reservation
         ON reservation.canonical_gtin = job.canonical_gtin
        AND reservation.destination = job.destination
      WHERE outcome.job_id = $1
        AND outcome.track = $2
        AND outcome.status IN ('uncertain', 'readback_required', 'dispatching')
        AND job.job_id = outcome.job_id
        AND job.reservation_owner_id = $3
        AND job.reservation_fencing_version = $4
        AND reservation.owner_id = $3
        AND reservation.fencing_version = $4
        AND reservation.lease_expires_at > NOW()`,
    [
      input.jobId,
      input.track,
      input.fence.ownerId,
      input.fence.fencingVersion,
      input.status,
      input.detail.slice(0, 1000),
    ]
  );
  return result.rowCount === 1;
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

function mapJob(row: any): NpfPublicationJob {
  return {
    jobId: row.job_id,
    receiptId: row.receipt_id,
    canonicalGtin: row.canonical_gtin,
    destination: row.destination,
    reservationOwnerId: row.reservation_owner_id,
    reservationFencingVersion: Number(row.reservation_fencing_version),
    intentSha256: row.intent_sha256,
    intent: row.intent_json && typeof row.intent_json === 'object' ? row.intent_json : {},
    reviewerDecisionId: row.reviewer_decision_id,
    status: row.status,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}
