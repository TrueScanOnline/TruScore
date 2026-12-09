/** @jest-environment node */

import type { Pool } from 'pg';
import {
  NPF_EA_TRACK_BLOCK,
  runNpfPublicationOrchestrator,
} from '../../../../../backend/vercel/lib/npfPublicationOrchestrator';
import type {
  NpfPublicationJob,
  NpfPublicationOutcome,
  NpfPublicationTrack,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';

describe('NPF publication orchestrator mocked end-to-end', () => {
  it('runs fenced independent tracks and reports the honest EA block', async () => {
    const fingerprint = 'a'.repeat(64);
    const job: NpfPublicationJob = {
      jobId: `npfj_${'b'.repeat(24)}`,
      receiptId: `pir_${'c'.repeat(24)}`,
      canonicalGtin: '9414125000103',
      destination: 'staging',
      reservationOwnerId: `npfo_${'d'.repeat(24)}`,
      reservationFencingVersion: 7,
      intentSha256: fingerprint,
      intent: { productName: 'Fixture cereal', brands: 'Fixture brand' },
      reviewerDecisionId: `npfr_${'e'.repeat(24)}`,
      status: 'running',
      createdAt: new Date('2026-12-10T00:00:00.000Z'),
      updatedAt: new Date('2026-12-10T00:00:00.000Z'),
    };
    const statuses: Record<NpfPublicationTrack, NpfPublicationOutcome['status']> = {
      ea_admission: 'intent_persisted',
      identity_fields: 'intent_persisted',
      images: 'intent_persisted',
    };
    const detail: Partial<Record<NpfPublicationTrack, string>> = {};
    const loadOutcomes = jest.fn(async () =>
      (Object.keys(statuses) as NpfPublicationTrack[]).map(track => ({
        jobId: job.jobId,
        track,
        status: statuses[track],
        attemptCount: statuses[track] === 'intent_persisted' ? 0 : 1,
        detail: detail[track] ?? null,
        updatedAt: new Date(),
      }))
    );
    const claimTrack = jest.fn(async (_db, _jobId, track: NpfPublicationTrack) => {
      if (statuses[track] !== 'intent_persisted') return false;
      statuses[track] = 'dispatching';
      return true;
    });
    const recordTrack = jest.fn(async (_db, input) => {
      statuses[input.track as NpfPublicationTrack] = input.status;
      detail[input.track as NpfPublicationTrack] = input.detail;
      return true;
    });
    const writeIdentity = jest.fn(async () => ({
      ok: true as const,
      status: 'accepted_unverified' as const,
      httpStatus: 200,
    }));
    const publishImages = jest.fn(async () => [
      {
        evidenceId: 'npfei_fixture',
        imageField: 'front',
        status: 'confirmed' as const,
        readbackUrl: 'https://images.openfoodfacts.net/fixture.jpg',
        reason: null,
      },
    ]);
    const finishJob = jest.fn(async () => true);
    const updateLifecycle = jest.fn(async () => undefined);

    const result = await runNpfPublicationOrchestrator({
      pool: {} as Pool,
      job,
      overrides: {
        assertFence: jest.fn(async () => true) as never,
        loadCandidate: jest.fn(async () => ({
          receiptId: job.receiptId,
          receiptTokenHash: 'f'.repeat(64),
          receiptToken: '',
          receiptTokenCiphertext: null,
          barcode: job.canonicalGtin,
          productName: 'Fixture cereal',
          brand: 'Fixture brand',
          brandUnknown: false,
          ingredientsText: 'Oats',
          nutritionText: 'Basis: per_100g\nfat: 1 g',
          originsText: null,
          claimsText: null,
          certificationsText: null,
          photoMeta: [],
          photoBytes: null,
          status: 'received',
          idempotencyKey: 'fixture',
          payloadFingerprint: fingerprint,
          submissionId: `pis_${'F'.repeat(32)}`,
          contributorIdHash: '1'.repeat(64),
          authorityEnv: 'uat',
          lifecycleStatus: 'received',
          clientKey: null,
          receivedAt: new Date(),
        })) as never,
        loadDecision: jest.fn(async () => ({
          decisionId: job.reviewerDecisionId,
          receiptId: job.receiptId,
          canonicalGtin: job.canonicalGtin,
          evidenceFingerprint: fingerprint,
          protocolVersion: 'NPF-VP-0',
          decision: 'approved',
          reviewerId: '2'.repeat(64),
          decidedAt: new Date().toISOString(),
          notes: 'Fixture approved.',
          invalidatedAt: null,
        })) as never,
        loadOutcomes: loadOutcomes as never,
        claimTrack: claimTrack as never,
        recordTrack: recordTrack as never,
        recordUncertain: jest.fn(async () => true) as never,
        finishJob: finishJob as never,
        writeIdentity: writeIdentity as never,
        readIdentity: jest.fn(async () => ({
          available: true,
          productName: 'Fixture cereal',
          brands: 'Fixture brand',
          observedLineageJobId: job.jobId,
        })) as never,
        publishImages: publishImages as never,
        updateLifecycle: updateLifecycle as never,
      },
    });

    expect(result).toEqual({
      jobId: job.jobId,
      status: 'blocked',
      tracks: {
        ea_admission: 'blocked',
        identity_fields: 'confirmed',
        images: 'confirmed',
      },
    });
    expect(detail.ea_admission).toBe(NPF_EA_TRACK_BLOCK);
    expect(writeIdentity).toHaveBeenCalledTimes(1);
    expect(publishImages).toHaveBeenCalledTimes(1);
    expect(finishJob).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'blocked' })
    );
    expect(updateLifecycle).toHaveBeenCalledWith(
      expect.anything(),
      job.receiptId,
      'delayed',
      'accepted_candidate'
    );
  });
});

