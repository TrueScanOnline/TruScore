/**
 * Authenticated durable NPF publication worker.
 *
 * Only queued jobs with a current reservation fence are claimed. Tracks already
 * marked dispatching/uncertain are never sent again by this handler.
 */

import { timingSafeEqual } from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { npfPool } from '../lib/npfContributorAuth';
import { ensureNpfGtinReservationSchema } from '../lib/npfGtinReservation';
import {
  claimNextNpfPublicationJob,
  ensureNpfPublicationJobSchema,
  recoverExpiredNpfPublicationJobs,
} from '../lib/npfPublicationJobs';
import { runNpfPublicationOrchestrator } from '../lib/npfPublicationOrchestrator';
import { ensureNpfReviewSchema } from '../lib/npfReviewStore';
import { ensureProductIntakeSchema } from '../lib/productIntakePg';
import { ensureNpfDurableEaAuthSchema } from '../lib/npfDurableEaAuthorization';

function equalSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function workerAuthorized(req: VercelRequest): boolean {
  const header = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!bearer) return false;
  return [process.env.CRON_SECRET, process.env.NPF_WORKER_SECRET]
    .map(value => value?.trim() || '')
    .some(secret => secret.length >= 16 && equalSecret(bearer, secret));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, reason: 'method_not_allowed' });
  }
  if (!workerAuthorized(req)) {
    return res.status(401).json({ ok: false, reason: 'worker_not_authorized' });
  }
  if (process.env.NPF_PUBLICATION_ENABLED !== '1') {
    return res.status(200).json({ ok: true, enabled: false, processed: [] });
  }
  const pool = await npfPool();
  try {
    await ensureProductIntakeSchema(pool);
    await ensureNpfReviewSchema(pool);
    await ensureNpfGtinReservationSchema(pool);
    await ensureNpfPublicationJobSchema(pool);
    await ensureNpfDurableEaAuthSchema(pool);
    const recovery = await recoverExpiredNpfPublicationJobs(pool);
    const processed: Array<Record<string, unknown>> = [];
    for (let count = 0; count < 3; count += 1) {
      const job = await claimNextNpfPublicationJob(pool);
      if (!job) break;
      try {
        const result = await runNpfPublicationOrchestrator({ pool, job });
        processed.push({ ...result, executionOwnerId: job.executionOwnerId });
      } catch (error) {
        // Uncertain outbound results stay durable; stale workers cannot reclaim
        // once a newer execution fence exists.
        processed.push({
          jobId: job.jobId,
          status: 'manual_review',
          reason: error instanceof Error ? error.message : 'npf_worker_failed',
        });
      }
    }
    return res.status(200).json({ ok: true, enabled: true, recovery, processed });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'npf_worker_failed';
    const status = reason.includes('unconfigured') ? 503 : 500;
    console.error('[npf-publication-worker]', reason);
    return res.status(status).json({ ok: false, reason });
  } finally {
    await pool.end().catch(() => undefined);
  }
}

