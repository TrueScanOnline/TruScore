/**
 * NPF4 submission identity and replay controls.
 *
 * Replay authority is the idempotency key plus an exact canonical payload
 * fingerprint and submissionId. Network address is deliberately absent.
 */

import { createHash, timingSafeEqual } from 'crypto';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function canonicalize(value: unknown): JsonValue {
  if (value === null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('non_finite_json_number');
    return value;
  }
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    const out: { [key: string]: JsonValue } = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined) out[key] = canonicalize(item);
    }
    return out;
  }
  throw new Error('unsupported_json_value');
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function sha256Hex(value: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function strictBase64Bytes(value: unknown): Buffer {
  if (typeof value !== 'string' || !value || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('invalid_photo_base64');
  }
  const bytes = Buffer.from(value, 'base64');
  if (!bytes.length) throw new Error('invalid_photo_base64');
  return bytes;
}

/**
 * Hashes every payload field. Photo base64 is replaced by a content SHA-256 so
 * fingerprints do not depend on retaining or logging encoded image content.
 */
export function fingerprintSubmissionPayload(payload: Record<string, unknown>): {
  fingerprint: string;
  canonicalPayload: string;
  photoContentHashes: string[];
} {
  const normalized: Record<string, unknown> = { ...payload };
  const photos = Array.isArray(payload.photos) ? payload.photos : [];
  const photoContentHashes: string[] = [];
  normalized.photos = photos.map(value => {
    if (!value || typeof value !== 'object') throw new Error('invalid_photo_payload');
    const photo = value as Record<string, unknown>;
    const contentSha256 = sha256Hex(strictBase64Bytes(photo.base64));
    photoContentHashes.push(contentSha256);
    const withoutContent: Record<string, unknown> = {};
    for (const key of Object.keys(photo)) {
      if (key !== 'base64') withoutContent[key] = photo[key];
    }
    return { ...withoutContent, contentSha256 };
  });
  const evidenceAssets = Array.isArray(payload.evidenceAssets) ? payload.evidenceAssets : [];
  normalized.evidenceAssets = evidenceAssets.map(value => {
    if (!value || typeof value !== 'object') throw new Error('invalid_evidence_asset');
    const asset = value as Record<string, unknown>;
    // Upload ids are transport capabilities and may change when a client must
    // restage after a lost response. Content hashes are the stable evidence identity.
    return { sha256: asset.sha256 };
  });
  const canonicalPayload = canonicalJson(normalized);
  return {
    fingerprint: sha256Hex(canonicalPayload),
    canonicalPayload,
    photoContentHashes,
  };
}

function equalHex(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(left) || !/^[a-f0-9]{64}$/.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

export type IdempotentReplayDecision =
  | { ok: true; replay: true }
  | {
      ok: false;
      status: 409 | 500;
      reason: 'idempotency_conflict' | 'replay_unavailable';
      message: string;
    };

export function evaluateIdempotentReplay(args: {
  existingFingerprint: string | null | undefined;
  requestFingerprint: string;
  existingSubmissionId: string | null | undefined;
  requestSubmissionId: string;
  existingReceiptToken: string | null | undefined;
}): IdempotentReplayDecision {
  const sameFingerprint =
    typeof args.existingFingerprint === 'string' &&
    equalHex(args.existingFingerprint, args.requestFingerprint);
  const sameSubmission =
    Boolean(args.existingSubmissionId) && args.existingSubmissionId === args.requestSubmissionId;

  if (!sameFingerprint || !sameSubmission) {
    return {
      ok: false,
      status: 409,
      reason: 'idempotency_conflict',
      // Generic by design: no barcode, receipt id, token, or prior submission detail.
      message: 'Idempotency key conflicts with an existing submission.',
    };
  }
  if (!args.existingReceiptToken) {
    return {
      ok: false,
      status: 500,
      reason: 'replay_unavailable',
      message: 'Prior submission cannot be replayed safely.',
    };
  }
  return { ok: true, replay: true };
}

export function hashContributorId(contributorId: string): string {
  return sha256Hex(`npf-contributor:${contributorId.trim()}`);
}

/** Server-derived authority binding — never trust client-supplied env/origin. */
export function serverSubmissionBinding(
  env: NodeJS.ProcessEnv = process.env
): { authorityEnv: 'uat' | 'production'; backendOrigin: string } {
  const authorityEnv = env.RVEEL_EVIDENCE_AUTHORITY_ENV;
  const rawOrigin = env.NPF_BACKEND_ORIGIN?.trim() || '';
  if (authorityEnv !== 'uat' && authorityEnv !== 'production') {
    throw new Error('product_intake_authority_env_unconfigured');
  }
  let url: URL;
  try {
    url = new URL(rawOrigin);
  } catch {
    throw new Error('product_intake_backend_origin_unconfigured');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('product_intake_backend_origin_unconfigured');
  }
  return { authorityEnv, backendOrigin: url.origin };
}
