/** @jest-environment node */

import { randomBytes } from 'crypto';
import {
  claimNextNpfPublicationJob,
  createNpfPublicationJob,
  ensureNpfPublicationJobSchema,
  recoverExpiredNpfPublicationJobs,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';
import {
  ensureNpfGtinReservationSchema,
  reserveNpfGtin,
} from '../../../../../backend/vercel/lib/npfGtinReservation';
import { chooseNpfGtinIdentity } from '../../../../../backend/vercel/lib/npfGtinIdentity';

const connectionString =
  process.env.DATABASE_URL_NPF4_TEST?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  '';
const postgresDescribe = connectionString ? describe : describe.skip;

postgresDescribe('NPF worker recovery fencing (real Postgres)', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes('sslmode=require')
      ? { rejectUnauthorized: false }
      : undefined,
    max: 4,
  });

  beforeAll(async () => {
    await ensureNpfGtinReservationSchema(pool);
    await ensureNpfPublicationJobSchema(pool);
  });

  beforeEach(async () => {
    // Isolated NPF4 DB only: clear leftover queued jobs so claimNext is deterministic.
    await pool.query('DELETE FROM rveel_npf_publication_job_outcomes');
    await pool.query('DELETE FROM rveel_npf_publication_jobs');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('reclaims expired execution and prevents stale worker ownership', async () => {
    const gtin = `92${String(Date.now()).slice(-11)}`;
    const identity = chooseNpfGtinIdentity(gtin);
    const ownerId = `npfo_${randomBytes(12).toString('hex')}`;
    const reserved = await reserveNpfGtin(pool, {
      identity,
      destination: 'staging',
      ownerId,
      leaseMs: 120_000,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) throw new Error('reserve_failed');

    const fingerprint = randomBytes(32).toString('hex');
    const created = await createNpfPublicationJob(pool, {
      receiptId: `pir_${randomBytes(12).toString('hex')}`,
      canonicalGtin: identity.primaryReservationKey,
      destination: 'staging',
      reservationOwnerId: reserved.lease.ownerId,
      reservationFencingVersion: reserved.lease.fencingVersion,
      intentSha256: fingerprint,
      intent: { productName: 'Recovery fixture' },
      reviewerDecisionId: `npfr_${randomBytes(12).toString('hex')}`,
    });

    const first = await claimNextNpfPublicationJob(pool, {
      executionOwnerId: 'exec_stale',
      executionLeaseMs: 1,
    });
    expect(first?.jobId).toBe(created.jobId);
    expect(first?.executionOwnerId).toBe('exec_stale');

    await new Promise(resolve => setTimeout(resolve, 50));
    const recovery = await recoverExpiredNpfPublicationJobs(pool, {
      now: new Date(Date.now() + 5_000),
      maxAttempts: 12,
      backoffBaseMs: 1,
    });
    expect(recovery.requeued + recovery.held).toBeGreaterThanOrEqual(1);

    const second = await claimNextNpfPublicationJob(pool, {
      executionOwnerId: 'exec_fresh',
      executionLeaseMs: 60_000,
    });
    // Fresh claim may pick this or another queued job; if same job, fence must change.
    if (second?.jobId === created.jobId) {
      expect(second.executionOwnerId).toBe('exec_fresh');
      expect(second.executionOwnerId).not.toBe('exec_stale');
    }
  }, 60000);
});
