/**
 * NPF ordinary-consumer credential acquisition for product intake.
 * Uses approved Evidence Authority issue-credential for the active backend.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../config/nativeProductIntakeGate', () => ({
  isNativeProductIntakeEnabled: () => true,
}));

jest.mock('../../../config/backendConfig', () => ({
  getBackendUrl: () => process.env.EXPO_PUBLIC_BACKEND_URL || 'https://truscoreapi-npf4-uat.vercel.app',
}));

const mockContributorCredential = jest.fn();
const mockRefreshContributorCredential = jest.fn();
jest.mock('../../../evidenceAuthority/device', () => ({
  contributorCredential: (...args: unknown[]) => mockContributorCredential(...args),
  refreshContributorCredential: (...args: unknown[]) => mockRefreshContributorCredential(...args),
}));

jest.mock('../../../productIntake/submissionContext', () => {
  const actual = jest.requireActual('../../../productIntake/submissionContext');
  return {
    ...actual,
    saveSubmissionContext: jest.fn(async () => ({ ok: true })),
    loadStagedEvidenceRefs: jest.fn(async () => []),
    saveStagedEvidenceRefs: jest.fn(async () => undefined),
  };
});

import { submitProductIntake } from '../../../productIntake/intakeClient';
import {
  saveIntakeDraft,
  loadIntakeDraft,
  emptyIntakeDraft,
} from '../../../productIntake/draftStore';

const SUBMISSION_ID = `pis_${'A'.repeat(32)}`;

function payload(overrides: Partial<Parameters<typeof submitProductIntake>[0]> = {}) {
  return {
    barcode: '9414125000103',
    submissionId: SUBMISSION_ID,
    backendOrigin: 'https://truscoreapi-npf4-uat.vercel.app',
    authorityEnv: 'uat' as const,
    productName: 'Icecream wafers',
    brand: null,
    brandUnknown: true,
    ingredientsText: 'Wheat flour, sugar',
    nutritionText: 'Basis: per_100g\nenergy: 100 kJ',
    originsText: null,
    claimsText: null,
    certificationsText: null,
    photos: [{ kind: 'front_of_pack' as const, mimeType: 'image/jpeg' as const, base64: 'YQ==' }],
    idempotencyKey: 'pi_9414125000103_test_key',
    ...overrides,
  };
}

function installMemoryAsyncStorage() {
  const mem = new Map<string, string>();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(
    async (key: string) => mem.get(key) ?? null
  );
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
    mem.set(key, value);
  });
  (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (key: string) => {
    mem.delete(key);
  });
  return mem;
}

describe('product intake contributor credential acquisition', () => {
  beforeEach(() => {
    installMemoryAsyncStorage();
    mockContributorCredential.mockReset();
    mockRefreshContributorCredential.mockReset();
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://truscoreapi-npf4-uat.vercel.app';
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    (global.fetch as jest.Mock).mockReset();
  });

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
    delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  });

  it('fresh install: issues credential via approved path and submits', async () => {
    mockContributorCredential.mockResolvedValue('issued-fresh-token');
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      const auth = String(init?.headers?.Authorization || '');
      expect(auth).toBe('Bearer issued-fresh-token');
      if (String(url).includes('/api/npf-evidence-upload')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          action?: string;
          sha256?: string;
          assetId?: string;
        };
        if (body.action === 'authorize') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ assetId: 'asset_1', lifecycleStatus: 'authorized' }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ assetId: body.assetId || 'asset_1', sha256: body.sha256 }),
        };
      }
      if (String(url).includes('/api/product-intake')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            receiptId: 'pir_fresh_1',
            receiptToken: 'rtok_fresh_1',
            barcode: '9414125000103',
            status: 'received',
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    const result = await submitProductIntake(payload());
    expect(mockContributorCredential).toHaveBeenCalledWith(null);
    expect(mockRefreshContributorCredential).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.receiptId).toBe('pir_fresh_1');
      expect(result.barcode).toBe('9414125000103');
    }
  });

  it('existing consumer: reuses cached credential without refresh', async () => {
    mockContributorCredential.mockResolvedValue('cached-token');
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      expect(String(init?.headers?.Authorization || '')).toBe('Bearer cached-token');
      if (String(url).includes('/api/npf-evidence-upload')) {
        const body = JSON.parse(String(init?.body || '{}')) as { action?: string; sha256?: string; assetId?: string };
        if (body.action === 'authorize') {
          return { ok: true, status: 200, json: async () => ({ assetId: 'a1', lifecycleStatus: 'authorized' }) };
        }
        return { ok: true, status: 200, json: async () => ({ assetId: body.assetId || 'a1', sha256: body.sha256 }) };
      }
      if (String(url).includes('/api/product-intake')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            receiptId: 'pir_cached',
            receiptToken: 'rtok_cached',
            barcode: '9414125000103',
            status: 'received',
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    const result = await submitProductIntake(payload());
    expect(result.ok).toBe(true);
    expect(mockRefreshContributorCredential).not.toHaveBeenCalled();
  });

  it('expired credential: refreshes once and completes submission', async () => {
    mockContributorCredential.mockResolvedValue('expired-token');
    mockRefreshContributorCredential.mockResolvedValue('renewed-token');
    let authorizeCalls = 0;
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      const auth = String(init?.headers?.Authorization || '');
      if (String(url).includes('/api/npf-evidence-upload')) {
        const body = JSON.parse(String(init?.body || '{}')) as { action?: string; sha256?: string; assetId?: string };
        if (body.action === 'authorize') {
          authorizeCalls += 1;
          if (auth === 'Bearer expired-token') {
            return { ok: false, status: 401, json: async () => ({ reason: 'contributor_credential_required' }) };
          }
          return { ok: true, status: 200, json: async () => ({ assetId: 'a2', lifecycleStatus: 'authorized' }) };
        }
        return { ok: true, status: 200, json: async () => ({ assetId: body.assetId || 'a2', sha256: body.sha256 }) };
      }
      if (String(url).includes('/api/product-intake')) {
        expect(auth).toBe('Bearer renewed-token');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            receiptId: 'pir_renewed',
            receiptToken: 'rtok_renewed',
            barcode: '9414125000103',
            status: 'received',
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    const result = await submitProductIntake(payload());
    expect(mockRefreshContributorCredential).toHaveBeenCalledTimes(1);
    expect(authorizeCalls).toBeGreaterThanOrEqual(2);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.receiptId).toBe('pir_renewed');
  });

  it('backend switch: credential acquisition is scoped to active backend via contributorCredential', async () => {
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://truscoreapi-npf4-uat.vercel.app';
    mockContributorCredential.mockResolvedValue('npf4-scoped-token');
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      expect(String(url)).toContain('truscoreapi-npf4-uat.vercel.app');
      expect(String(init?.headers?.Authorization || '')).toBe('Bearer npf4-scoped-token');
      if (String(url).includes('/api/npf-evidence-upload')) {
        const body = JSON.parse(String(init?.body || '{}')) as { action?: string; sha256?: string; assetId?: string };
        if (body.action === 'authorize') {
          return { ok: true, status: 200, json: async () => ({ assetId: 'a3', lifecycleStatus: 'authorized' }) };
        }
        return { ok: true, status: 200, json: async () => ({ assetId: body.assetId || 'a3', sha256: body.sha256 }) };
      }
      if (String(url).includes('/api/product-intake')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            receiptId: 'pir_scoped',
            receiptToken: 'rtok_scoped',
            barcode: '9414125000103',
            status: 'received',
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    const result = await submitProductIntake(
      payload({ backendOrigin: 'https://truscoreapi-npf4-uat.vercel.app' })
    );
    expect(result.ok).toBe(true);
    expect(mockContributorCredential).toHaveBeenCalled();
  });

  it('credential failure keeps draft recoverable (does not clear local draft)', async () => {
    const draft = emptyIntakeDraft('9414125000103');
    draft.productName = 'Icecream wafers';
    draft.ingredientsText = 'Wheat';
    draft.nutritionText = 'energy: 1';
    await saveIntakeDraft(draft);

    mockContributorCredential.mockRejectedValue(new Error('contributor_credential_unavailable'));
    const result = await submitProductIntake(payload());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/draft was kept/i);
      expect(result.message).toMatch(/try Send again/i);
    }
    const kept = await loadIntakeDraft('9414125000103');
    expect(kept?.productName).toBe('Icecream wafers');
    expect(kept?.ingredientsText).toBe('Wheat');
  });

  it('duplicate prevention: surfaces idempotency conflict without clearing draft', async () => {
    const draft = emptyIntakeDraft('9414125000103');
    draft.productName = 'Icecream wafers';
    await saveIntakeDraft(draft);
    mockContributorCredential.mockResolvedValue('tok');
    (global.fetch as jest.Mock).mockImplementation(async (url: string, init?: { body?: string }) => {
      if (String(url).includes('/api/npf-evidence-upload')) {
        const body = JSON.parse(String(init?.body || '{}')) as { action?: string; sha256?: string; assetId?: string };
        if (body.action === 'authorize') {
          return { ok: true, status: 200, json: async () => ({ assetId: 'a4', lifecycleStatus: 'authorized' }) };
        }
        return { ok: true, status: 200, json: async () => ({ assetId: body.assetId || 'a4', sha256: body.sha256 }) };
      }
      return {
        ok: false,
        status: 409,
        json: async () => ({
          reason: 'idempotency_conflict',
          message: 'This submission key conflicts with an earlier submission.',
        }),
      };
    });
    const result = await submitProductIntake(payload());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('duplicate');
    expect((await loadIntakeDraft('9414125000103'))?.productName).toBe('Icecream wafers');
  });
});

describe('intake client uses approved credential issuance (source contract)', () => {
  it('calls contributorCredential / refreshContributorCredential, not existing-only dead-end', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../../../productIntake/intakeClient.ts'),
      'utf8'
    );
    expect(src).toContain('contributorCredential');
    expect(src).toContain('refreshContributorCredential');
    expect(src).not.toContain('existingContributorCredential');
    expect(src).not.toContain(
      'A verified contributor credential is required before this product can be sent.'
    );
  });
});
