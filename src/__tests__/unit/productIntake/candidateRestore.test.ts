import AsyncStorage from '@react-native-async-storage/async-storage';
import { __clearSecureStoreMock } from '../../__mocks__/expo-secure-store';
import { restoreSubmittedCandidatePreview } from '../../../productIntake/candidateRestore';
import {
  saveIntakeDraft,
  clearIntakeDraft,
  emptyIntakeDraft,
} from '../../../productIntake/draftStore';
import {
  clearReceiptCredential,
  loadReceiptCredential,
  saveReceiptCredential,
  intakeEnvTag,
} from '../../../productIntake/receiptCredentialStore';
import * as intakeClient from '../../../productIntake/intakeClient';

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

describe('receipt credential SecureStore', () => {
  const originalBackend = process.env.EXPO_PUBLIC_BACKEND_URL;

  beforeEach(() => {
    installMemoryAsyncStorage();
    __clearSecureStoreMock();
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://truscoreapi-uat.vercel.app';
  });

  afterEach(() => {
    if (originalBackend === undefined) delete process.env.EXPO_PUBLIC_BACKEND_URL;
    else process.env.EXPO_PUBLIC_BACKEND_URL = originalBackend;
  });

  it('scopes credentials by barcode and UAT env tag', async () => {
    expect(intakeEnvTag()).toContain('truscoreapi-uat');
    await saveReceiptCredential({
      barcode: '9414125000103',
      receiptId: 'pir_abc',
      receiptToken: 'tok_secret',
    });
    const loaded = await loadReceiptCredential('9414125000103');
    expect(loaded?.version).toBe(2);
    expect(loaded?.receiptId).toBe('pir_abc');
    expect(loaded?.receiptToken).toBe('tok_secret');
    expect(loaded?.submissionId).toMatch(/^pis_/);
    expect(loaded?.authorityEnv).toBe('uat');
    expect(await loadReceiptCredential('9999999999999')).toBeNull();
    await clearReceiptCredential('9414125000103');
    expect(await loadReceiptCredential('9414125000103')).toBeNull();
  });

  it('uses SecureStore-safe keys without colon separators and without AsyncStorage fallback', async () => {
    const storeSrc = require('fs').readFileSync(
      require('path').join(__dirname, '../../../productIntake/receiptCredentialStore.ts'),
      'utf8'
    );
    expect(storeSrc).toContain('/^[\\w.-]+$/');
    expect(storeSrc).toContain("KEY_PREFIX = 'rveel_pi_receipt_v1.'");
    expect(storeSrc).not.toMatch(/AsyncStorage\.(setItem|getItem)/);
    expect(storeSrc).toContain("reason: 'secure_store_unavailable'");
    const { receiptStorageKey } =
      require('../../../productIntake/receiptCredentialStore') as typeof import('../../../productIntake/receiptCredentialStore');
    const key = receiptStorageKey('9414125000103', 'truscoreapi-uat.vercel.app');
    expect(key).toMatch(/^[\w.-]+$/);
    expect(key).not.toContain(':');
  });
});

describe('restoreSubmittedCandidatePreview', () => {
  const originalBackend = process.env.EXPO_PUBLIC_BACKEND_URL;
  const originalGate = process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE;

  beforeEach(() => {
    installMemoryAsyncStorage();
    __clearSecureStoreMock();
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://truscoreapi-uat.vercel.app';
    process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '1';
    jest.spyOn(intakeClient, 'fetchProductIntakeStatus').mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalBackend === undefined) delete process.env.EXPO_PUBLIC_BACKEND_URL;
    else process.env.EXPO_PUBLIC_BACKEND_URL = originalBackend;
    if (originalGate === undefined) delete process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE;
    else process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = originalGate;
  });

  it('returns no_credential when this device never submitted the barcode', async () => {
    const result = await restoreSubmittedCandidatePreview('9414125000103');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('no_credential');
  });

  it('rebuilds unverified Product Page fields from token-gated UAT receipt', async () => {
    await saveReceiptCredential({
      barcode: '9414125000103',
      receiptId: 'pir_restore',
      receiptToken: 'tok_restore',
    });
    (intakeClient.fetchProductIntakeStatus as jest.Mock).mockResolvedValue({
      ok: true,
      receiptId: 'pir_restore',
      barcode: '9414125000103',
      status: 'received',
      productName: 'Restore Jam',
      brand: null,
      brandUnknown: true,
      ingredientsText: 'Sugar, Fruit',
      nutritionText: 'Basis: per_100g\nenergy: 100 kJ',
      originsText: 'Made in NZ',
      claimsText: null,
      certificationsText: null,
      hasFrontPhoto: true,
      frontPhotoBase64: 'YQ==',
      frontPhotoMimeType: 'image/jpeg',
      receivedAt: '2026-12-08T00:00:00.000Z',
    });

    const result = await restoreSubmittedCandidatePreview('9414125000103');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.source).toBe('uat_receipt');
    expect(result.draft.productName).toBe('Restore Jam');
    expect(result.draft.ingredientsText).toBe('Sugar, Fruit');
    expect(result.draft.nutritionText).toContain('energy');
    expect(result.draft.originsText).toBe('Made in NZ');
    expect(
      result.draft.photos.some(p => p.kind === 'front_of_pack' && p.localUri.startsWith('data:'))
    ).toBe(true);
    expect(result.draft.receiptToken).toBeUndefined();
    expect(result.status).toBe('received');
  });

  it('migrates legacy AsyncStorage receiptToken into SecureStore', async () => {
    const draft = emptyIntakeDraft('9414125000103');
    draft.productName = 'Legacy';
    draft.receiptId = 'pir_legacy';
    draft.receiptToken = 'tok_legacy';
    draft.serverStatus = 'received';
    await saveIntakeDraft(draft);

    (intakeClient.fetchProductIntakeStatus as jest.Mock).mockResolvedValue({
      ok: true,
      receiptId: 'pir_legacy',
      barcode: '9414125000103',
      status: 'received',
      productName: 'Legacy',
      brand: null,
      ingredientsText: 'Sugar',
      nutritionText: 'fat: 1',
      hasFrontPhoto: false,
      receivedAt: null,
    });

    const result = await restoreSubmittedCandidatePreview('9414125000103');
    expect(result.ok).toBe(true);
    const cred = await loadReceiptCredential('9414125000103');
    expect(cred?.receiptToken).toBe('tok_legacy');
  });

  it('fails closed for an unrelated barcode without inventing a product', async () => {
    await saveReceiptCredential({
      barcode: '9414125000103',
      receiptId: 'pir_a',
      receiptToken: 'tok_a',
    });
    await clearIntakeDraft('9999999999999');
    const result = await restoreSubmittedCandidatePreview('9999999999999');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('no_credential');
  });
});

describe('wiring: candidate display and recovery', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const REPO = path.join(__dirname, '../../../..');
  const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

  it('Result restores candidates after catalogue miss and keeps preview above the loading spinner', () => {
    const result = read('app/result/[barcode].tsx');
    expect(result).toContain('restoreSubmittedCandidatePreview');
    expect(result).toContain('!unknownIntakePreview');
    expect(result).toContain('!unknownIntakeRestoring');
    expect(result).toContain('setUnknownIntakePreview(null)');
    expect(result).toContain('Authoritative catalogue wins');
    expect(result).toContain('never fabricate a scored Result');
    expect(result).toContain('ProductIntakeSubmissionPreview');
  });

  it('GET receipt returns token-gated contribution fields without public photo URLs', () => {
    const api = read('backend/vercel/api/product-intake.ts');
    expect(api).toContain('ingredientsText: record.ingredientsText');
    expect(api).toContain('nutritionText: record.nutritionText');
    expect(api).toContain('includePhoto');
    expect(api).toContain('frontPhotoBase64');
    expect(api).not.toMatch(/cdn\.|publicUrl|signedUrl/);
    expect(api).toMatch(/Never writes evidence_responses/);
  });

  it('PacketContributionModal persists receipt tokens via SecureStore helper', () => {
    const modal = read('src/components/PacketContributionModal.tsx');
    expect(modal).toContain('saveReceiptCredential');
    expect(modal).toContain('receiptToken: undefined');
  });
});
