/** @jest-environment node */

import type { Pool } from 'pg';
import { runNpfPublicationOrchestrator } from '../../../../../backend/vercel/lib/npfPublicationOrchestrator';
import type {
  NpfPublicationJob,
  NpfPublicationOutcome,
  NpfPublicationTrack,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';
import type { NpfReviewFindings } from '../../../../../backend/vercel/lib/npfReviewFindings';

const PASS_FINDINGS: NpfReviewFindings = {
  barcodeAssociation: { verdict: 'pass', note: 'Barcode matches pack.' },
  productIdentity: { verdict: 'pass', note: 'Identity consistent.' },
  foodBeverageScope: { verdict: 'pass', note: 'In scope food.' },
  productNameAndBrand: { verdict: 'pass', note: 'Name and brand match.' },
  ingredientsEvidence: { verdict: 'pass', note: 'Ingredients clear.' },
  nutritionBasisUnitsValues: { verdict: 'pass', note: 'Nutrition complete.' },
  requiredEvidenceAssets: { verdict: 'pass', note: 'Photos present.' },
  domainValidation: { verdict: 'pass', note: 'Domain ok.' },
  contributorEligibility: { verdict: 'pass', note: 'Contributor eligible.' },
  externalPublicationConsent: { verdict: 'pass', note: 'Consent recorded.' },
  unresolvedConflicts: { verdict: 'pass', note: 'No unresolved conflicts.' },
};

function baseJob(fingerprint: string): NpfPublicationJob {
  return {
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
    executionOwnerId: 'npfexec_fixture',
    executionLeaseExpiresAt: new Date(Date.now() + 60_000),
    nextAttemptAt: null,
    attemptCount: 1,
    createdAt: new Date('2026-12-10T00:00:00.000Z'),
    updatedAt: new Date('2026-12-10T00:00:00.000Z'),
  };
}

describe('NPF publication orchestrator Instruction 005', () => {
  it('F1: preflight existing product blocks writeIdentity; F2: images do not run', async () => {
    const fingerprint = 'a'.repeat(64);
    const job = baseJob(fingerprint);
    const statuses: Record<NpfPublicationTrack, NpfPublicationOutcome['status']> = {
      ea_admission: 'intent_persisted',
      identity_fields: 'intent_persisted',
      images: 'intent_persisted',
      off_fields: 'intent_persisted',
    };
    const detail: Partial<Record<NpfPublicationTrack, string>> = {};
    const writeIdentity = jest.fn(async () => ({
      ok: true as const,
      status: 'accepted_unverified' as const,
      httpStatus: 200,
    }));
    const publishImages = jest.fn(async () => []);
    const readIdentity = jest.fn(async () => ({
      available: true,
      productName: 'Independent product',
      brands: 'Other brand',
      attributedEditor: null,
      lastModified: null,
      retrievalFailed: false,
    }));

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
          notes: 'Fixture approved with findings.',
          findings: PASS_FINDINGS,
          invalidatedAt: null,
        })) as never,
        loadOutcomes: jest.fn(async () =>
          (Object.keys(statuses) as NpfPublicationTrack[]).map(track => ({
            jobId: job.jobId,
            track,
            status: statuses[track],
            attemptCount: 0,
            detail: detail[track] ?? null,
            updatedAt: new Date(),
          }))
        ) as never,
        claimTrack: jest.fn(async (_db, _jobId, track: NpfPublicationTrack) => {
          if (statuses[track] !== 'intent_persisted') return false;
          statuses[track] = 'dispatching';
          return true;
        }) as never,
        recordTrack: jest.fn(async (_db, input) => {
          statuses[input.track as NpfPublicationTrack] = input.status;
          detail[input.track as NpfPublicationTrack] = input.detail;
          return true;
        }) as never,
        recordUncertain: jest.fn(async () => true) as never,
        finishJob: jest.fn(async () => true) as never,
        writeIdentity: writeIdentity as never,
        readIdentity: readIdentity as never,
        publishImages: publishImages as never,
        updateLifecycle: jest.fn(async () => undefined) as never,
        redeemEa: jest.fn(async () => ({
          status: 'awaiting_auth' as const,
          detail: 'NPF_EA_DURABLE_AUTHORIZATION_REQUIRED',
        })) as never,
      },
    });

    expect(writeIdentity).toHaveBeenCalledTimes(0);
    expect(publishImages).toHaveBeenCalledTimes(0);
    expect(readIdentity).toHaveBeenCalled();
    expect(result.tracks.identity_fields).toBe('mismatch');
    expect(result.productAvailable).toBe(false);
    expect(result.processingComplete).toBe(false);
  });

  it('F1: authoritative not_found allows write then Class A confirmation; images require identity', async () => {
    const fingerprint = 'a'.repeat(64);
    const job = baseJob(fingerprint);
    const statuses: Record<NpfPublicationTrack, NpfPublicationOutcome['status']> = {
      ea_admission: 'intent_persisted',
      identity_fields: 'intent_persisted',
      images: 'intent_persisted',
      off_fields: 'intent_persisted',
    };
    const detail: Partial<Record<NpfPublicationTrack, string>> = {};
    let readPass = 0;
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
    const readIdentity = jest.fn(async () => {
      readPass += 1;
      if (readPass === 1) {
        return {
          available: false,
          productName: null,
          brands: null,
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: false,
        };
      }
      return {
        available: true,
        productName: 'Fixture cereal',
        brands: 'Fixture brand',
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: false,
      };
    });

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
          notes: 'Fixture approved with findings.',
          findings: PASS_FINDINGS,
          invalidatedAt: null,
        })) as never,
        loadOutcomes: jest.fn(async () =>
          (Object.keys(statuses) as NpfPublicationTrack[]).map(track => ({
            jobId: job.jobId,
            track,
            status: statuses[track],
            attemptCount: 0,
            detail: detail[track] ?? null,
            updatedAt: new Date(),
          }))
        ) as never,
        claimTrack: jest.fn(async (_db, _jobId, track: NpfPublicationTrack) => {
          if (statuses[track] !== 'intent_persisted') return false;
          statuses[track] = 'dispatching';
          return true;
        }) as never,
        recordTrack: jest.fn(async (_db, input) => {
          statuses[input.track as NpfPublicationTrack] = input.status;
          detail[input.track as NpfPublicationTrack] = input.detail;
          return true;
        }) as never,
        recordUncertain: jest.fn(async () => true) as never,
        finishJob: jest.fn(async () => true) as never,
        writeIdentity: writeIdentity as never,
        readIdentity: readIdentity as never,
        publishImages: publishImages as never,
        updateLifecycle: jest.fn(async () => undefined) as never,
        redeemEa: jest.fn(async () => ({
          status: 'confirmed' as const,
          detail: 'npf_ea_admission_confirmed;admissionKey=npf-ea:fixture:auth:fp',
          admissionKey: 'npf-ea:fixture:auth:fp',
        })) as never,
        publishOffFields: jest.fn(async () => ({
          status: 'confirmed' as const,
          detail: 'npf_off_fields_confirmed:sent=1',
        })) as never,
      },
    });

    expect(writeIdentity).toHaveBeenCalledTimes(1);
    expect(readIdentity.mock.invocationCallOrder[0]).toBeLessThan(
      writeIdentity.mock.invocationCallOrder[0]
    );
    expect(publishImages).toHaveBeenCalledTimes(1);
    expect(result.tracks.identity_fields).toBe('confirmed');
    expect(result.tracks.images).toBe('confirmed');
    expect(result.tracks.off_fields).toBe('confirmed');
    expect(result.productAvailable).toBe(true);
    expect(result.processingComplete).toBe(true);
    expect(result.status).toBe('completed');
  });

  it('F1: retrieval failure never writes', async () => {
    const fingerprint = 'a'.repeat(64);
    const job = baseJob(fingerprint);
    const statuses: Record<NpfPublicationTrack, NpfPublicationOutcome['status']> = {
      ea_admission: 'intent_persisted',
      identity_fields: 'intent_persisted',
      images: 'intent_persisted',
      off_fields: 'intent_persisted',
    };
    const writeIdentity = jest.fn();
    const publishImages = jest.fn();
    await runNpfPublicationOrchestrator({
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
          nutritionText: 'n',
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
          notes: 'ok',
          findings: PASS_FINDINGS,
          invalidatedAt: null,
        })) as never,
        loadOutcomes: jest.fn(async () =>
          (Object.keys(statuses) as NpfPublicationTrack[]).map(track => ({
            jobId: job.jobId,
            track,
            status: statuses[track],
            attemptCount: 0,
            detail: null,
            updatedAt: new Date(),
          }))
        ) as never,
        claimTrack: jest.fn(async () => true) as never,
        recordTrack: jest.fn(async () => true) as never,
        recordUncertain: jest.fn(async () => true) as never,
        finishJob: jest.fn(async () => true) as never,
        writeIdentity: writeIdentity as never,
        readIdentity: jest.fn(async () => ({
          available: false,
          productName: null,
          brands: null,
          attributedEditor: null,
          lastModified: null,
          retrievalFailed: true,
        })) as never,
        publishImages: publishImages as never,
        updateLifecycle: jest.fn(async () => undefined) as never,
        redeemEa: jest.fn(async () => ({
          status: 'awaiting_auth' as const,
          detail: 'NPF_EA_DURABLE_AUTHORIZATION_REQUIRED',
        })) as never,
      },
    });
    expect(writeIdentity).toHaveBeenCalledTimes(0);
    expect(publishImages).toHaveBeenCalledTimes(0);
  });
});
