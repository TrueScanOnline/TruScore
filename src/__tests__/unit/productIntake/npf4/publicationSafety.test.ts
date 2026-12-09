/** @jest-environment node */

import type { Pool } from 'pg';
import {
  chooseNpfGtinIdentity,
  findAmbiguousVariantReservations,
} from '../../../../../backend/vercel/lib/npfGtinIdentity';
import {
  reservationFenceAllows,
  type NpfGtinLease,
} from '../../../../../backend/vercel/lib/npfGtinReservation';
import {
  classifyNpfOffIdentityOutcome,
  writeNpfOffIdentity,
} from '../../../../../backend/vercel/lib/npfOffIdentityTransport';
import { publishNpfEvidenceImages } from '../../../../../backend/vercel/lib/npfOffImageOrchestrator';
import {
  nextNpfPublicationAction,
  reconcileNpfPublicationReadback,
} from '../../../../../backend/vercel/lib/npfPublicationJobs';
import { NPF_LINEAGE_FIXTURE_PLACEHOLDERS } from './lineageFixtures';

describe('NPF GTIN identity and reservation fencing', () => {
  it('uses exact cleaned digits as primary and indexes shared normalization variants', () => {
    const identity = chooseNpfGtinIdentity('0400-0042-2068');
    expect(identity.primaryReservationKey).toBe('040000422068');
    expect(identity.variants).toContain('040000422068');
    expect(identity.variants).toContain('0040000422068');
    expect(
      findAmbiguousVariantReservations(identity, [
        { variant: '0040000422068', canonicalGtin: '9999999999999' },
      ])
    ).toEqual([{ variant: '0040000422068', canonicalGtin: '9999999999999' }]);
  });

  it('rejects stale/expired fences and permits only the current owner/version', () => {
    const lease: NpfGtinLease = {
      canonicalGtin: '040000422068',
      destination: 'staging',
      ownerId: 'worker-a',
      fencingVersion: 4,
      leaseExpiresAt: new Date('2026-12-10T00:10:00.000Z'),
    };
    const now = new Date('2026-12-10T00:05:00.000Z');
    expect(reservationFenceAllows(lease, { ownerId: 'worker-a', fencingVersion: 4 }, now)).toBe(
      true
    );
    expect(reservationFenceAllows(lease, { ownerId: 'worker-a', fencingVersion: 3 }, now)).toBe(
      false
    );
    expect(reservationFenceAllows(lease, { ownerId: 'worker-b', fencingVersion: 4 }, now)).toBe(
      false
    );
    expect(
      reservationFenceAllows(
        lease,
        { ownerId: 'worker-a', fencingVersion: 4 },
        new Date('2026-12-10T00:11:00.000Z')
      )
    ).toBe(false);
  });
});

describe('OFF A/B/C/D classification and public write block', () => {
  const intent = {
    jobId: NPF_LINEAGE_FIXTURE_PLACEHOLDERS.intentJobId,
    productName: 'Fixture cereal',
    brands: 'Fixture brand',
  };

  const baseReadback = {
    attributedEditor: null as string | null,
    lastModified: null as number | null,
    retrievalFailed: false,
  };

  it('classifies A only with Rveel-side same-job confirmation', () => {
    expect(
      classifyNpfOffIdentityOutcome({
        intent,
        readback: {
          ...baseReadback,
          available: true,
          productName: 'Fixture cereal',
          brands: 'Fixture brand',
        },
        rveelConfirmedSameJob: true,
      })
    ).toBe('A');
  });

  it('classifies B when fields match without Rveel confirmation', () => {
    expect(
      classifyNpfOffIdentityOutcome({
        intent,
        readback: {
          ...baseReadback,
          available: true,
          productName: 'Fixture cereal',
          brands: 'Fixture brand',
        },
        rveelConfirmedSameJob: false,
      })
    ).toBe('B');
  });

  it('classifies C on conflicting identity', () => {
    expect(
      classifyNpfOffIdentityOutcome({
        intent,
        readback: {
          ...baseReadback,
          available: true,
          productName: 'Different cereal',
          brands: 'Fixture brand',
        },
      })
    ).toBe('C');
  });

  it('classifies D on not_found vs retrieval failure', () => {
    expect(
      classifyNpfOffIdentityOutcome({
        intent,
        readback: {
          ...baseReadback,
          available: false,
          productName: null,
          brands: null,
          retrievalFailed: false,
        },
      })
    ).toBe('D');
    expect(
      classifyNpfOffIdentityOutcome({
        intent,
        readback: {
          ...baseReadback,
          available: false,
          productName: null,
          brands: null,
          retrievalFailed: true,
        },
      })
    ).toBe('D');
  });

  it('blocks identity and image writes by default without invoking fetch or storage', async () => {
    const fetchImpl = jest.fn();
    const identity = await writeNpfOffIdentity({
      jobId: intent.jobId,
      barcode: '9414125000103',
      productName: intent.productName,
      brands: intent.brands,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(identity).toMatchObject({ ok: false, status: 'blocked' });

    const images = await publishNpfEvidenceImages({
      pool: { query: jest.fn() } as unknown as Pool,
      receiptId: 'pir_fixture',
      barcode: '9414125000103',
      jobId: intent.jobId,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(images[0].status).toBe('blocked');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('publication jobs never blindly replay uncertainty', () => {
  it('routes uncertain outcomes to read-back and reconciles independently', () => {
    expect(nextNpfPublicationAction('intent_persisted')).toBe('dispatch_once');
    expect(nextNpfPublicationAction('uncertain')).toBe('readback');
    expect(nextNpfPublicationAction('dispatching')).toBe('none');
    expect(
      reconcileNpfPublicationReadback({
        available: true,
        matchesIntent: true,
        lineageMatches: true,
      })
    ).toBe('confirmed');
    expect(
      reconcileNpfPublicationReadback({
        available: true,
        matchesIntent: true,
        lineageMatches: false,
      })
    ).toBe('mismatch');
  });
});
