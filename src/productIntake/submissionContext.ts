/**
 * NPF submission identity and environment binding.
 *
 * Submission identifiers are CSPRNG values. The durable v2 context is stored only
 * in SecureStore; it never includes an IP address and never falls back to
 * AsyncStorage.
 */

import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { getBackendUrl } from '../config/backendConfig';

export type ProductIntakeAuthorityEnv = 'uat' | 'production' | 'unconfigured';

export type ProductIntakeSubmissionContextV2 = {
  version: 2;
  barcode: string;
  submissionId: string;
  idempotencyKey: string;
  backendOrigin: string;
  authorityEnv: ProductIntakeAuthorityEnv;
  createdAt: number;
};

const KEY_PREFIX = 'rveel_pi_submission_v2.';
const SUBMISSION_ID_RE = /^pis_[A-Za-z0-9_-]{32}$/;

function base64Url(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const value = (a << 16) | (b << 8) | c;
    out += alphabet[(value >>> 18) & 63];
    out += alphabet[(value >>> 12) & 63];
    if (i + 1 < bytes.length) out += alphabet[(value >>> 6) & 63];
    if (i + 2 < bytes.length) out += alphabet[value & 63];
  }
  return out;
}

export function secureRandomToken(byteLength = 24): string {
  if (!Number.isInteger(byteLength) || byteLength < 16 || byteLength > 64) {
    throw new Error('invalid_secure_random_length');
  }
  return base64Url(Crypto.getRandomValues(new Uint8Array(byteLength)));
}

export function createSubmissionId(): string {
  return `pis_${secureRandomToken(24)}`;
}

export function currentAuthorityEnv(
  raw: string | undefined = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV
): ProductIntakeAuthorityEnv {
  return raw === 'uat' || raw === 'production' ? raw : 'unconfigured';
}

export function normalizeBackendOrigin(raw = getBackendUrl()): string {
  try {
    const url = new URL(raw);
    return url.origin.toLowerCase();
  } catch {
    return raw.trim().replace(/\/+$/, '').toLowerCase();
  }
}

export function createSubmissionContext(args: {
  barcode: string;
  submissionId: string;
  idempotencyKey: string;
  now?: number;
  backendOrigin?: string;
  authorityEnv?: ProductIntakeAuthorityEnv;
}): ProductIntakeSubmissionContextV2 {
  const barcode = args.barcode.replace(/\D/g, '');
  if (!/^\d{8,14}$/.test(barcode)) throw new Error('invalid_submission_context_barcode');
  if (!SUBMISSION_ID_RE.test(args.submissionId)) throw new Error('invalid_submission_id');
  if (!args.idempotencyKey.trim()) throw new Error('invalid_idempotency_key');
  return {
    version: 2,
    barcode,
    submissionId: args.submissionId,
    idempotencyKey: args.idempotencyKey.trim(),
    backendOrigin: normalizeBackendOrigin(args.backendOrigin),
    authorityEnv: args.authorityEnv ?? currentAuthorityEnv(),
    createdAt: args.now ?? Date.now(),
  };
}

function safeScope(
  context: Pick<ProductIntakeSubmissionContextV2, 'backendOrigin' | 'authorityEnv'>
): string {
  const host = context.backendOrigin
    .replace(/^https?:\/\//i, '')
    .replace(/[^a-z0-9._-]/gi, '_')
    .slice(0, 80);
  return `${context.authorityEnv}.${host || 'unknown'}`;
}

export function submissionContextStorageKey(
  barcode: string,
  binding: Pick<ProductIntakeSubmissionContextV2, 'backendOrigin' | 'authorityEnv'> = {
    backendOrigin: normalizeBackendOrigin(),
    authorityEnv: currentAuthorityEnv(),
  }
): string {
  return `${KEY_PREFIX}${safeScope(binding)}.${barcode.replace(/\D/g, '')}`;
}

function parseContext(raw: string, barcode: string): ProductIntakeSubmissionContextV2 | null {
  try {
    const value = JSON.parse(raw) as ProductIntakeSubmissionContextV2;
    if (
      value?.version !== 2 ||
      value.barcode !== barcode ||
      !SUBMISSION_ID_RE.test(value.submissionId) ||
      typeof value.idempotencyKey !== 'string' ||
      !value.idempotencyKey ||
      typeof value.backendOrigin !== 'string' ||
      !value.backendOrigin ||
      !['uat', 'production', 'unconfigured'].includes(value.authorityEnv)
    ) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export async function saveSubmissionContext(
  context: ProductIntakeSubmissionContextV2
): Promise<{ ok: true } | { ok: false; reason: 'secure_store_unavailable' | 'invalid_context' }> {
  const checked = createSubmissionContext({ ...context, now: context.createdAt });
  const key = submissionContextStorageKey(checked.barcode, checked);
  if (!/^[\w.-]+$/.test(key)) return { ok: false, reason: 'invalid_context' };
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(checked));
    return { ok: true };
  } catch {
    return { ok: false, reason: 'secure_store_unavailable' };
  }
}

export async function loadSubmissionContext(
  barcode: string
): Promise<ProductIntakeSubmissionContextV2 | null> {
  const cleaned = barcode.replace(/\D/g, '');
  const key = submissionContextStorageKey(cleaned);
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? parseContext(raw, cleaned) : null;
  } catch {
    return null;
  }
}

export type StagedEvidenceRef = {
  assetId: string;
  sha256: string;
  kind: string;
};

function stagedEvidenceKey(barcode: string, submissionId: string): string {
  return `rveel_pi_staged_v1.${barcode.replace(/\D/g, '')}.${submissionId}`;
}

/** Durable client refs so retries reuse content-stable staged assets. */
export async function saveStagedEvidenceRefs(
  barcode: string,
  submissionId: string,
  refs: StagedEvidenceRef[]
): Promise<void> {
  const key = stagedEvidenceKey(barcode, submissionId);
  if (!/^[\w.-]+$/.test(key)) return;
  try {
    await SecureStore.setItemAsync(key, JSON.stringify(refs));
  } catch {
    // Best-effort; server-side content-hash authorize remains authoritative.
  }
}

export async function loadStagedEvidenceRefs(
  barcode: string,
  submissionId: string
): Promise<StagedEvidenceRef[]> {
  const key = stagedEvidenceKey(barcode, submissionId);
  try {
    const raw = await SecureStore.getItemAsync(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StagedEvidenceRef[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      item =>
        typeof item?.assetId === 'string' &&
        typeof item?.sha256 === 'string' &&
        /^[a-f0-9]{64}$/.test(item.sha256)
    );
  } catch {
    return [];
  }
}
