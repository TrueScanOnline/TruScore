/**
 * Secure local receipt credentials for unverified product-intake candidates.
 * Capability secrets only — never logged, never written into product/History caches.
 * SecureStore keys must match /^[\w.-]+$/ — no colon separators.
 */

import * as SecureStore from 'expo-secure-store';
import { getBackendUrl } from '../config/backendConfig';
import {
  createSubmissionContext,
  createSubmissionId,
  currentAuthorityEnv,
  loadSubmissionContext,
  normalizeBackendOrigin,
  saveSubmissionContext,
  secureRandomToken,
  type ProductIntakeSubmissionContextV2,
} from './submissionContext';

export type ProductIntakeReceiptCredential = {
  version: 2;
  barcode: string;
  receiptId: string;
  receiptToken: string;
  /** Backend host tag so UAT / production credentials never collide. */
  envTag: string;
  savedAt: number;
  /** Submission binding stored beside the receipt capability. */
  submissionId: string;
  idempotencyKey: string;
  backendOrigin: string;
  authorityEnv: ProductIntakeSubmissionContextV2['authorityEnv'];
};

const KEY_PREFIX = 'rveel_pi_receipt_v1.';

export type ReceiptPersistResult =
  { ok: true } | { ok: false; reason: 'secure_store_unavailable' | 'invalid_key' };

export function intakeEnvTag(backendUrl = getBackendUrl()): string {
  try {
    const host = backendUrl
      .replace(/^https?:\/\//i, '')
      .replace(/\/$/, '')
      .toLowerCase();
    // SecureStore-safe: word chars, dot, hyphen only.
    return host.replace(/[^a-z0-9._-]/gi, '_').slice(0, 80) || 'unknown';
  } catch {
    return 'unknown';
  }
}

/** SecureStore-safe key. No ':' characters. */
export function receiptStorageKey(barcode: string, envTag = intakeEnvTag()): string {
  const safeBarcode = barcode.replace(/[^0-9]/g, '');
  const safeEnv = envTag.replace(/[^a-z0-9._-]/gi, '_');
  return `${KEY_PREFIX}${safeEnv}.${safeBarcode}`;
}

function assertSecureStoreKey(key: string): boolean {
  return /^[\w.-]+$/.test(key);
}

function parseCredential(
  raw: string,
  barcode: string,
  envTag: string
): ProductIntakeReceiptCredential | null {
  try {
    const parsed = JSON.parse(raw) as {
      version?: 1 | 2;
      barcode?: string;
      receiptId?: string;
      receiptToken?: string;
      envTag?: string;
      savedAt?: number;
      submissionId?: string;
      idempotencyKey?: string;
      backendOrigin?: string;
      authorityEnv?: ProductIntakeSubmissionContextV2['authorityEnv'];
    };
    if (
      !parsed ||
      (parsed.version !== 1 && parsed.version !== 2) ||
      parsed.barcode !== barcode ||
      parsed.envTag !== envTag ||
      typeof parsed.receiptId !== 'string' ||
      !parsed.receiptId ||
      typeof parsed.receiptToken !== 'string' ||
      !parsed.receiptToken
    ) {
      return null;
    }
    if (parsed.version === 2) {
      if (
        typeof parsed.submissionId !== 'string' ||
        typeof parsed.idempotencyKey !== 'string' ||
        typeof parsed.backendOrigin !== 'string' ||
        typeof parsed.savedAt !== 'number' ||
        (parsed.authorityEnv !== 'uat' &&
          parsed.authorityEnv !== 'production' &&
          parsed.authorityEnv !== 'unconfigured')
      ) {
        return null;
      }
      if (
        parsed.backendOrigin !== normalizeBackendOrigin() ||
        parsed.authorityEnv !== currentAuthorityEnv()
      ) {
        return null;
      }
      return parsed as ProductIntakeReceiptCredential;
    }

    // One-way migration of a legacy receipt. This local binding is not used to
    // authorize a replay or an EA admission.
    const context = createSubmissionContext({
      barcode,
      submissionId: createSubmissionId(),
      idempotencyKey: `legacy_${secureRandomToken(24)}`,
    });
    return {
      version: 2,
      barcode,
      receiptId: parsed.receiptId,
      receiptToken: parsed.receiptToken,
      envTag,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      submissionId: context.submissionId,
      idempotencyKey: context.idempotencyKey,
      backendOrigin: context.backendOrigin,
      authorityEnv: context.authorityEnv,
    };
  } catch {
    return null;
  }
}

export async function saveReceiptCredential(args: {
  barcode: string;
  receiptId: string;
  receiptToken: string;
  submissionContext?: ProductIntakeSubmissionContextV2;
}): Promise<ReceiptPersistResult> {
  const envTag = intakeEnvTag();
  const key = receiptStorageKey(args.barcode, envTag);
  if (!assertSecureStoreKey(key)) {
    return { ok: false, reason: 'invalid_key' };
  }
  const context =
    args.submissionContext ??
    (await loadSubmissionContext(args.barcode)) ??
    createSubmissionContext({
      barcode: args.barcode,
      submissionId: createSubmissionId(),
      idempotencyKey: `legacy_${secureRandomToken(24)}`,
    });
  const payload: ProductIntakeReceiptCredential = {
    version: 2,
    barcode: args.barcode,
    receiptId: args.receiptId,
    receiptToken: args.receiptToken,
    envTag,
    savedAt: Date.now(),
    submissionId: context.submissionId,
    idempotencyKey: context.idempotencyKey,
    backendOrigin: context.backendOrigin,
    authorityEnv: context.authorityEnv,
  };
  try {
    const contextSaved = await saveSubmissionContext(context);
    if (!contextSaved.ok) return { ok: false, reason: 'secure_store_unavailable' };
    await SecureStore.setItemAsync(key, JSON.stringify(payload));
    return { ok: true };
  } catch {
    // No AsyncStorage fallback — secrets must not silently downgrade.
    return { ok: false, reason: 'secure_store_unavailable' };
  }
}

export async function loadReceiptCredential(
  barcode: string
): Promise<ProductIntakeReceiptCredential | null> {
  const envTag = intakeEnvTag();
  const key = receiptStorageKey(barcode, envTag);
  if (!assertSecureStoreKey(key)) return null;
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return null;
    const credential = parseCredential(raw, barcode, envTag);
    if (credential && JSON.parse(raw).version === 1) {
      await SecureStore.setItemAsync(key, JSON.stringify(credential));
    }
    return credential;
  } catch {
    return null;
  }
}

export async function clearReceiptCredential(barcode: string): Promise<void> {
  const key = receiptStorageKey(barcode);
  if (!assertSecureStoreKey(key)) return;
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // ignore
  }
}
