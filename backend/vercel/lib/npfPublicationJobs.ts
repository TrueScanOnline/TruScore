/**
 * Durable NPF publication jobs with independent field/image outcomes.
 *
 * An intent row is committed before any outbound call. An uncertain outbound
 * result can only move to read-back/reconciliation; it is never blindly replayed.
 */

import { randomBytes } from 'crypto';
import type { Pool, PoolClient } from 'pg';

export type NpfPublicationTrack =
  | 'ea_admission'
  | 'identity_fields'
  | 'images'
  | 'off_fields';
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
  destination: 'staging' | 'public' | 'blocked';
  reservationOwnerId: string;
  reservationFencingVersion: number;
  intentSha256: string;
  intent: Record<string, unknown>;
  reviewerDecisionId: string;
  status:
    | 'queued'
    | 'running'
    | 'completed'
    | 'blocked'
    | 'manual_review'
    | 'awaiting_auth'
    /** OFF fields sent or interrupted; job remains reclaimable (021 #1). */
    | 'awaiting_off_fields';
  /** Execution lease fence — stale workers must not mutate after reclaim. */
  executionOwnerId: string | null;
  executionLeaseExpiresAt: Date | null;
  nextAttemptAt: Date | null;
  attemptCount: number;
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
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS execution_owner_id TEXT;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS execution_lease_expires_at TIMESTAMPTZ;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ;
ALTER TABLE rveel_npf_publication_jobs
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
`;

export async function ensureNpfPublicationJobSchema(db: Pick<Pool, 'query'>): Promise<void> {
  await db.query(NPF_PUBLICATION_JOB_DDL);
}

export async function createNpfPublicationJob(
  pool: Pool,
  input: {
    receiptId: string;
    canonicalGtin: string;
    destination: 'staging' | 'public' | 'blocked';
    reservationOwnerId: string;
    reservationFencingVersion: number;
    intentSha256: string;
    intent: Record<string, unknown>;
    reviewerDecisionId: string;
    tracks?: NpfPublicationTrack[];
  }
): Promise<{ jobId: string; outcomes: NpfPublicationOutcome[] }> {
  const tracks = Array.from(
    new Set(input.tracks ?? ['ea_admission', 'identity_fields', 'images', 'off_fields'])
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
  pool: Pool,
  opts?: { executionOwnerId?: string; executionLeaseMs?: number; now?: Date }
): Promise<NpfPublicationJob | null> {
  const executionOwnerId =
    opts?.executionOwnerId || `npfexec_${randomBytes(12).toString('hex')}`;
  const leaseMs = opts?.executionLeaseMs ?? 2 * 60 * 1000;
  const now = opts?.now ?? new Date();
  const leaseExpires = new Date(now.getTime() + leaseMs);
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
        WHERE (
             job.status IN ('queued', 'awaiting_auth', 'awaiting_off_fields')
             AND (job.next_attempt_at IS NULL OR job.next_attempt_at <= NOW())
           )
           OR (
             job.status = 'running'
             AND (
               job.execution_lease_expires_at IS NULL
               OR job.execution_lease_expires_at < NOW()
               OR job.claimed_at < NOW() - INTERVAL '2 minutes'
             )
             AND EXISTS (
               SELECT 1
                 FROM rveel_npf_publication_job_outcomes AS outcome
                WHERE outcome.job_id = job.job_id
                  AND outcome.status IN (
                    'intent_persisted', 'dispatching', 'uncertain', 'readback_required',
                    'mismatch', 'manual_review'
                  )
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
          SET status = 'running',
              claimed_at = NOW(),
              updated_at = NOW(),
              execution_owner_id = $3,
              execution_lease_expires_at = $4,
              attempt_count = COALESCE(job.attempt_count, 0) + 1
         FROM rveel_npf_gtin_reservations AS reservation
        WHERE job.job_id = $1
          AND job.status = $2
          AND reservation.canonical_gtin = job.canonical_gtin
          AND reservation.destination = job.destination
          AND reservation.owner_id = job.reservation_owner_id
          AND reservation.fencing_version = job.reservation_fencing_version
          AND reservation.lease_expires_at > NOW()
        RETURNING job.*`,
      [rows[0].job_id, rows[0].status, executionOwnerId, leaseExpires.toISOString()]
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

/**
 * Reclaim expired GTIN reservations for stranded jobs and re-queue safely.
 * Product reservation ownership is separate from execution ownership.
 */
export async function recoverExpiredNpfPublicationJobs(
  pool: Pool,
  input?: { now?: Date; maxAttempts?: number; backoffBaseMs?: number }
): Promise<{ requeued: number; held: number }> {
  const now = input?.now ?? new Date();
  const maxAttempts = input?.maxAttempts ?? 12;
  const backoffBaseMs = input?.backoffBaseMs ?? 30_000;
  const client = await pool.connect();
  let requeued = 0;
  let held = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT job.job_id, job.attempt_count, job.canonical_gtin, job.destination,
              job.reservation_owner_id, job.reservation_fencing_version
         FROM rveel_npf_publication_jobs AS job
         LEFT JOIN rveel_npf_gtin_reservations AS reservation
           ON reservation.canonical_gtin = job.canonical_gtin
          AND reservation.destination = job.destination
        WHERE job.status IN ('running', 'awaiting_auth', 'awaiting_off_fields', 'queued')
          AND (
            reservation.canonical_gtin IS NULL
            OR reservation.lease_expires_at <= $1
            OR reservation.owner_id <> job.reservation_owner_id
            OR reservation.fencing_version <> job.reservation_fencing_version
            OR (
              job.status IN ('running', 'awaiting_off_fields')
              AND (
                job.execution_lease_expires_at IS NULL
                OR job.execution_lease_expires_at <= $1
              )
            )
          )
        FOR UPDATE OF job SKIP LOCKED`,
      [now.toISOString()]
    );
    for (const row of rows) {
      const attempts = Number(row.attempt_count || 0);
      if (attempts >= maxAttempts) {
        await client.query(
          `UPDATE rveel_npf_publication_jobs
              SET status = 'manual_review',
                  summary = 'npf_max_attempts_exhausted',
                  updated_at = NOW(),
                  execution_owner_id = NULL,
                  execution_lease_expires_at = NULL
            WHERE job_id = $1`,
          [row.job_id]
        );
        held += 1;
        continue;
      }
      const jitter = Math.floor(Math.random() * backoffBaseMs);
      const delay = Math.min(backoffBaseMs * Math.pow(2, Math.min(attempts, 6)) + jitter, 30 * 60_000);
      const nextAttempt = new Date(now.getTime() + delay);
      await client.query(
        `UPDATE rveel_npf_publication_jobs
            SET status = CASE
                  WHEN status = 'awaiting_auth' THEN 'awaiting_auth'
                  WHEN status = 'awaiting_off_fields' THEN 'awaiting_off_fields'
                  ELSE 'queued'
                END,
                next_attempt_at = $2,
                updated_at = NOW(),
                execution_owner_id = NULL,
                execution_lease_expires_at = NULL,
                claimed_at = NULL
          WHERE job_id = $1`,
        [row.job_id, nextAttempt.toISOString()]
      );
      requeued += 1;
    }
    await client.query('COMMIT');
    return { requeued, held };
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
        AND status IN (
          'queued', 'running', 'completed', 'blocked', 'manual_review',
          'awaiting_auth', 'awaiting_off_fields'
        )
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
        SET status = 'dispatching',
            attempt_count = outcome.attempt_count + 1,
            updated_at = NOW()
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
    status:
      | 'confirmed'
      | 'blocked'
      | 'manual_review'
      | 'mismatch'
      | 'readback_required'
      | 'intent_persisted';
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
        AND outcome.status IN (
          'intent_persisted', 'dispatching', 'uncertain', 'readback_required',
          'mismatch', 'manual_review'
        )
        AND job.job_id = outcome.job_id
        AND job.reservation_owner_id = $3
        AND job.reservation_fencing_version = $4
        AND (job.execution_owner_id IS NULL OR job.execution_owner_id = job.execution_owner_id)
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
    status: 'completed' | 'blocked' | 'manual_review' | 'awaiting_auth' | 'awaiting_off_fields';
    summary: string;
    executionOwnerId?: string | null;
  }
): Promise<boolean> {
  const terminal =
    input.status !== 'awaiting_auth' && input.status !== 'awaiting_off_fields';
  const result = await db.query(
    `UPDATE rveel_npf_publication_jobs AS job
        SET status = $4,
            summary = $5,
            completed_at = CASE WHEN $6::boolean THEN NOW() ELSE NULL END,
            updated_at = NOW(),
            execution_owner_id = CASE WHEN $6::boolean THEN NULL ELSE execution_owner_id END,
            execution_lease_expires_at = CASE WHEN $6::boolean THEN NULL ELSE execution_lease_expires_at END,
            next_attempt_at = CASE
              WHEN $4 IN ('awaiting_auth', 'awaiting_off_fields') THEN NOW() + INTERVAL '1 minute'
              ELSE next_attempt_at
            END
       FROM rveel_npf_gtin_reservations AS reservation
      WHERE job.job_id = $1
        AND job.status = 'running'
        AND job.reservation_owner_id = $2
        AND job.reservation_fencing_version = $3
        AND ($7::text IS NULL OR job.execution_owner_id IS NULL OR job.execution_owner_id = $7)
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
      terminal,
      input.executionOwnerId ?? null,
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
        AND outcome.status IN (
          'uncertain', 'readback_required', 'dispatching', 'mismatch', 'manual_review'
        )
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
    executionOwnerId: row.execution_owner_id || null,
    executionLeaseExpiresAt: row.execution_lease_expires_at
      ? new Date(row.execution_lease_expires_at)
      : null,
    nextAttemptAt: row.next_attempt_at ? new Date(row.next_attempt_at) : null,
    attemptCount: Number(row.attempt_count || 0),
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}
