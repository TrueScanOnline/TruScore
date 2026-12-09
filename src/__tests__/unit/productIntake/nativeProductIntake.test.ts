import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isNativeProductIntakeEnabled } from '../../../config/nativeProductIntakeGate';
import {
  isLocalProductIntakeHarnessUrl,
  submitProductIntake,
} from '../../../productIntake/intakeClient';
import {
  PRODUCT_INTAKE_RECEIVED_COPY,
  hasCelebratedProductIntake,
  markProductIntakeCelebrated,
  productIntakeSubmissionKey,
} from '../../../productIntake/celebration';
import {
  clearIntakeDraft,
  emptyIntakeDraft,
  loadIntakeDraft,
  saveIntakeDraft,
} from '../../../productIntake/draftStore';
import {
  createIdempotencyKey,
  hasIdentityEvidence,
  validateIntakeDraftForSubmit,
} from '../../../productIntake/validation';
import { copyForCelebrationVariant } from '../../../contributionDelight/copy';
import { CONTRIBUTION_ADD_PRODUCT_LABEL } from '../../../components/productRecovery/productRecoveryCopy';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('native product intake gate', () => {
  const original = process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE;
  const originalBackend = process.env.EXPO_PUBLIC_BACKEND_URL;

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE;
    else process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = original;
    if (originalBackend === undefined) delete process.env.EXPO_PUBLIC_BACKEND_URL;
    else process.env.EXPO_PUBLIC_BACKEND_URL = originalBackend;
  });

  it('defaults OFF unless EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1', () => {
    delete process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE;
    expect(isNativeProductIntakeEnabled()).toBe(false);
    process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '0';
    expect(isNativeProductIntakeEnabled()).toBe(false);
    process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '1';
    expect(isNativeProductIntakeEnabled()).toBe(true);
  });

  it('refuses the local demonstration harness as a UAT intake destination', async () => {
    expect(isLocalProductIntakeHarnessUrl('http://10.0.2.2:8791')).toBe(true);
    expect(isLocalProductIntakeHarnessUrl('https://truscoreapi-uat.vercel.app')).toBe(false);
    process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '1';
    process.env.EXPO_PUBLIC_BACKEND_URL = 'http://10.0.2.2:8791';
    const result = await submitProductIntake({
      barcode: '9414125000103',
      productName: 'Test',
      brand: null,
      brandUnknown: true,
      ingredientsText: 'Sugar',
      nutritionText: 'Basis: per_100g\nfat: 1 g',
      originsText: null,
      claimsText: null,
      certificationsText: null,
      photos: [{ kind: 'front_of_pack', mimeType: 'image/jpeg', base64: 'YQ==' }],
      idempotencyKey: 'pi_test_harness_guard',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('unavailable');
      expect(result.message).toMatch(/demonstration harness|UAT/i);
    }
  });

  it('app.config.js defaults the public gate to 0', () => {
    const cfg = read('app.config.js');
    expect(cfg).toContain('EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE');
    expect(cfg).toMatch(/EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE = '0'/);
  });
});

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
  (AsyncStorage.clear as jest.Mock).mockImplementation(async () => {
    mem.clear();
  });
  return mem;
}

describe('native product intake validation and drafts', () => {
  beforeEach(() => {
    installMemoryAsyncStorage();
  });

  it('requires name or front-of-pack photo and preserves GTIN barcode', () => {
    const draft = emptyIntakeDraft('09414742000016');
    expect(hasIdentityEvidence(draft)).toBe(false);
    expect(validateIntakeDraftForSubmit(draft).ok).toBe(false);

    draft.productName = 'Test Jam';
    const ok = validateIntakeDraftForSubmit(draft);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.payload.barcode).toBe('09414742000016');

    const photoOnly = emptyIntakeDraft('9414742000016');
    photoOnly.photos = [
      {
        kind: 'front_of_pack',
        localUri: 'file://x.jpg',
        mimeType: 'image/jpeg',
        byteLength: 100,
        base64: 'aaaa',
      },
    ];
    expect(hasIdentityEvidence(photoOnly)).toBe(true);
    expect(validateIntakeDraftForSubmit(photoOnly).ok).toBe(true);
  });

  it('rejects invalid barcodes and does not invent scores', () => {
    const draft = emptyIntakeDraft('abc');
    draft.productName = 'X';
    expect(validateIntakeDraftForSubmit(draft).ok).toBe(false);
    expect(createIdempotencyKey('9414742000016')).toMatch(/^pi_9414742000016_/);
  });

  it('persists and restores drafts independently of History/Favs keys', async () => {
    const draft = emptyIntakeDraft('9414742000016');
    draft.productName = 'Draft Jam';
    draft.ingredientsText = 'Sugar';
    await saveIntakeDraft(draft);
    const loaded = await loadIntakeDraft('9414742000016');
    expect(loaded?.productName).toBe('Draft Jam');
    expect(loaded?.ingredientsText).toBe('Sugar');
    expect(loaded?.idempotencyKey).toBe(draft.idempotencyKey);
    await clearIntakeDraft('9414742000016');
    expect(await loadIntakeDraft('9414742000016')).toBeNull();
  });
});

describe('product intake celebration semantics', () => {
  beforeEach(() => {
    installMemoryAsyncStorage();
  });

  it('uses product_intake_received copy distinct from admitted_visible', () => {
    const intake = copyForCelebrationVariant('product_intake_received');
    const admitted = copyForCelebrationVariant('admitted_visible');
    expect(intake.title).toBe(PRODUCT_INTAKE_RECEIVED_COPY.title);
    expect(intake.body).toBe(PRODUCT_INTAKE_RECEIVED_COPY.body);
    expect(intake.status).toBe(PRODUCT_INTAKE_RECEIVED_COPY.status);
    expect(intake.title).not.toBe(admitted.title);
    expect(intake.status).toMatch(/awaiting verification/i);
  });

  it('celebrates a receipt key only once', async () => {
    const key = productIntakeSubmissionKey({ barcode: '9414742000016', receiptId: 'pir_test' });
    expect(await hasCelebratedProductIntake(key)).toBe(false);
    await markProductIntakeCelebrated(key);
    expect(await hasCelebratedProductIntake(key)).toBe(true);
  });
});

describe('native product intake wiring and separation', () => {
  const recoveryUi = read('src/components/productRecovery/ProductRecoveryState.tsx');
  const modal = read('src/components/productIntake/NativeProductIntakeModal.tsx');
  const preview = read('src/components/productIntake/ProductIntakeSubmissionPreview.tsx');
  const api = read('backend/vercel/api/product-intake.ts');
  const pg = read('backend/vercel/lib/productIntakePg.ts');
  const overlay = read('src/contributionDelight/ContributionCelebrationOverlay.tsx');

  it('offers Add this product only when gate + destination allow it', () => {
    expect(CONTRIBUTION_ADD_PRODUCT_LABEL).toBe('Add this product');
    expect(recoveryUi).toContain('product-recovery-add_this_product');
    expect(recoveryUi).toContain('onAddThisProduct');
    expect(recoveryUi).toContain('isNativeProductIntakeEnabled');
    expect(recoveryUi).toContain('probeNativeProductIntakeAvailable');
    expect(recoveryUi).toContain('canOfferIntake');
    expect(recoveryUi).toContain('isGuidedContributionSubmitEnabled');
    expect(recoveryUi).not.toContain('NativeProductIntakeModal');
    expect(recoveryUi).not.toMatch(
      /ManualProductEntryModal|manualProductService|\/api\/manual-products/
    );
    expect(read('backend/vercel/api/product-intake.ts')).toContain('product-intake');
  });

  it('implements three-stage form, review, and submission preview without scores', () => {
    expect(modal).toContain('product-intake-stage-');
    expect(modal).toContain('product-intake-submit');
    expect(modal).toContain('product-intake-barcode');
    expect(modal).toContain('brandUnknown');
    expect(modal).toContain('product_intake_received');
    expect(preview).toMatch(/[Uu]nverified product|user-submitted/i);
    expect(preview).toContain('product-intake-check-again');
    expect(preview).toContain('not a scored Product Result');
    expect(preview).toContain('PRODUCT_INTAKE_RECEIVED_COPY.title');
    expect(preview).toContain('productIntakeConsumerStatusLabel');
    expect(modal).not.toMatch(/ManualProductEntryModal|saveManualProduct|\/api\/manual-products/);
  });

  it('keeps segregated server storage and fail-closed gate without EA admission', () => {
    expect(api).toContain("RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'");
    expect(api).toContain('ensureProductIntakeSchema');
    expect(api).toContain('idempotency');
    expect(api).toContain('assertUnknownProductForIntake');
    expect(pg).toContain('rveel_product_intake_candidates');
    expect(pg).toMatch(/Never writes evidence_responses/);
    expect(api).toMatch(/Never writes evidence_responses/);
    expect(api).not.toMatch(/new EvidenceAuthority/);
    expect(api).not.toMatch(/issueCredential|finalizeManualTextAsset/);
    expect(api).not.toContain('scheduleHandoff');
    const handoff = read('backend/vercel/lib/productIntakeHandoff.ts');
    expect(handoff).toContain('skipped_architecture_recovery');
    expect(handoff).not.toMatch(
      /\.issueCredential\s*\(|service\.issueCredential|finalizeManualTextAsset/
    );
    expect(handoff).not.toMatch(/new EvidenceAuthority|EvidenceAuthorityService/);
  });

  it('allows full confetti for product_intake_received without reusing admitted_visible copy', () => {
    expect(overlay).toContain("variant === 'product_intake_received'");
    expect(overlay).toContain('fullConfetti');
  });
});
