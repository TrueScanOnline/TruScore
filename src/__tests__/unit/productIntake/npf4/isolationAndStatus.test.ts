/** @jest-environment node */

import * as fs from 'fs';
import * as path from 'path';
import * as SecureStore from 'expo-secure-store';
import {
  attemptNpfEaAdmissionBridge,
  NPF_EA_ADMISSION_STOP,
  recordPreissuedNpfEaAuthorization,
  verifyPreissuedNpfEaAuthorization,
  type NpfEaSubmissionAuthorization,
  type NpfEaSubmissionAuthorizationStore,
} from '../../../../../backend/vercel/lib/npfEaAdmissionBridge';
import {
  productIntakeConsumerStatus,
  productIntakeConsumerStatusLabel,
} from '../../../../productIntake/publicationStatus';
import {
  createSubmissionContext,
  createSubmissionId,
  loadSubmissionContext,
  saveSubmissionContext,
} from '../../../../productIntake/submissionContext';
import { createIdempotencyKey } from '../../../../productIntake/validation';

class MemoryAuthorizationStore implements NpfEaSubmissionAuthorizationStore {
  record: NpfEaSubmissionAuthorization | null = null;
  async save(record: NpfEaSubmissionAuthorization): Promise<void> {
    this.record = record;
  }
  async findByTokenHash(tokenHash: string): Promise<NpfEaSubmissionAuthorization | null> {
    return this.record?.tokenHash === tokenHash ? this.record : null;
  }
}

describe('submission context and consumer lifecycle', () => {
  const prevBackendUrl = process.env.EXPO_PUBLIC_BACKEND_URL;
  const prevAuthorityEnv = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;

  beforeEach(() => {
    (SecureStore as unknown as { __clearSecureStoreMock(): void }).__clearSecureStoreMock();
    // Load uses current env binding; pin fixture origins so save/load share one scope.
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://truscoreapi-uat.vercel.app';
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
  });

  afterEach(() => {
    if (prevBackendUrl === undefined) delete process.env.EXPO_PUBLIC_BACKEND_URL;
    else process.env.EXPO_PUBLIC_BACKEND_URL = prevBackendUrl;
    if (prevAuthorityEnv === undefined) delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    else process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = prevAuthorityEnv;
  });

  it('creates distinct CSPRNG identities and persists environment-bound v2 context', async () => {
    const first = createSubmissionId();
    const second = createSubmissionId();
    const firstIdempotencyKey = createIdempotencyKey('9414125000103', 1);
    const secondIdempotencyKey = createIdempotencyKey('9414125000103', 1);
    expect(first).toMatch(/^pis_[A-Za-z0-9_-]{32}$/);
    expect(second).not.toBe(first);
    expect(firstIdempotencyKey).not.toBe(secondIdempotencyKey);
    const context = createSubmissionContext({
      barcode: '9414125000103',
      submissionId: first,
      idempotencyKey: firstIdempotencyKey,
      backendOrigin: 'https://truscoreapi-uat.vercel.app/',
      authorityEnv: 'uat',
      now: 1,
    });
    await expect(saveSubmissionContext(context)).resolves.toEqual({ ok: true });
    await expect(loadSubmissionContext('9414125000103')).resolves.toEqual(context);
    expect(JSON.stringify(context)).not.toMatch(/\bip\b|forwarded/i);
  });

  it.each([
    ['draft_local', 'draft'],
    ['pending_evidence', 'submitting'],
    ['received', 'received'],
    ['under_review', 'processing'],
    ['needs_more_information', 'more_info'],
    ['uncertain', 'delayed'],
    ['published', 'available'],
    ['complete', 'complete'],
    ['rejected', 'rejected'],
  ] as const)('maps %s to %s', (backend, consumer) => {
    expect(productIntakeConsumerStatus(backend)).toBe(consumer);
    expect(productIntakeConsumerStatusLabel(consumer).length).toBeGreaterThan(0);
  });
});

describe('P6 authorization capability remains isolated', () => {
  it('records only a pre-issued authenticated capability and binds it to all identities', async () => {
    const store = new MemoryAuthorizationStore();
    const token = 'preissued_fixture_token_'.padEnd(40, 'x');
    await recordPreissuedNpfEaAuthorization(store, {
      contributorAuthenticated: true,
      contributorId: 'contributor_fixture',
      receiptId: `pir_${'a'.repeat(24)}`,
      barcode: '9414125000103',
      preissuedToken: token,
      now: new Date('2026-12-10T00:00:00.000Z'),
      expiresAt: new Date('2026-12-10T00:05:00.000Z'),
    });
    expect(store.record?.tokenHash).not.toBe(token);
    await expect(
      verifyPreissuedNpfEaAuthorization(store, {
        contributorId: 'contributor_fixture',
        receiptId: `pir_${'a'.repeat(24)}`,
        barcode: '9414125000103',
        token,
        now: new Date('2026-12-10T00:01:00.000Z'),
      })
    ).resolves.toBe(true);
    await expect(
      verifyPreissuedNpfEaAuthorization(store, {
        contributorId: 'different_contributor',
        receiptId: `pir_${'a'.repeat(24)}`,
        barcode: '9414125000103',
        token,
        now: new Date('2026-12-10T00:01:00.000Z'),
      })
    ).resolves.toBe(false);
  });

  it('exports a clear STOP and imports no admission or OFF write implementation', async () => {
    await expect(attemptNpfEaAdmissionBridge()).resolves.toEqual(NPF_EA_ADMISSION_STOP);
    const source = fs.readFileSync(
      path.join(__dirname, '../../../../../backend/vercel/lib/npfEaAdmissionBridge.ts'),
      'utf8'
    );
    expect(source).not.toMatch(/from ['"].*authority|from ['"].*evidenceAuthorityPg/);
    expect(source).not.toMatch(/projectOffWriteFields|officialOffWriteTarget|pending_unconfigured/);

    const handoff = fs.readFileSync(
      path.join(__dirname, '../../../../../backend/vercel/lib/productIntakeHandoff.ts'),
      'utf8'
    );
    expect(handoff).not.toContain('npfEaAdmissionBridge');
    expect(handoff).toContain('HANDOFF_ISOLATION_STATUS');

    const api = fs.readFileSync(
      path.join(__dirname, '../../../../../backend/vercel/api/product-intake.ts'),
      'utf8'
    );
    expect(api.indexOf('findByIdempotency(pool, idempotencyKey)')).toBeLessThan(
      api.indexOf('assertUnknownProductForIntake(barcode)')
    );
    expect(api).toContain('handoffScheduled: false');
    expect(api).not.toMatch(/runProductIntakeHandoff\s*\(/);

    const evidenceStore = fs.readFileSync(
      path.join(__dirname, '../../../../../backend/vercel/lib/npfEvidenceStore.ts'),
      'utf8'
    );
    expect(evidenceStore).toContain('rveel_npf_evidence_images');
    expect(evidenceStore).not.toMatch(/INSERT\s+INTO\s+evidence_source_assets/i);
  });
});
