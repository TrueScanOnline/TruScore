/**
 * First-party product-intake API client.
 * Never writes Evidence Authority or canonical product tables.
 */

import { getBackendUrl } from '../config/backendConfig';
import { isNativeProductIntakeEnabled } from '../config/nativeProductIntakeGate';
import {
  contributorCredential,
  refreshContributorCredential,
} from '../evidenceAuthority/device';
import { sha256Hex } from '../packetContribution/sha256';
import {
  createSubmissionContext,
  loadStagedEvidenceRefs,
  saveStagedEvidenceRefs,
  saveSubmissionContext,
} from './submissionContext';
import type {
  ProductIntakeStatusResponse,
  ProductIntakeSubmitPayload,
  ProductIntakeSubmitResult,
} from './types';

const CREDENTIAL_RECOVERY_MESSAGE =
  'Could not verify your contributor identity. Your draft was kept — check your connection and try Send again.';

class IntakeAuthError extends Error {
  constructor(message = 'contributor_credential_rejected') {
    super(message);
    this.name = 'IntakeAuthError';
  }
}

/** Local demo harness host — unreachable on physical devices; never treat as genuine UAT. */
const LOCAL_INTAKE_HARNESS_RE = /^(https?:\/\/)?(10\.0\.2\.2|127\.0\.0\.1|localhost):8791\b/i;

export function isLocalProductIntakeHarnessUrl(url: string): boolean {
  return LOCAL_INTAKE_HARNESS_RE.test(url.trim());
}

function intakeBaseUrl(): { ok: true; base: string } | { ok: false; message: string } {
  const base = getBackendUrl().replace(/\/$/, '');
  if (isLocalProductIntakeHarnessUrl(base)) {
    return {
      ok: false,
      message:
        'Product intake is pointed at a local demonstration harness, not UAT. Set EXPO_PUBLIC_BACKEND_URL to https://truscoreapi-uat.vercel.app and reload Metro.',
    };
  }
  return { ok: true, base };
}

function base64ToBytes(value: string): Uint8Array {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function stageIntakeEvidence(
  base: string,
  token: string,
  payload: ProductIntakeSubmitPayload
): Promise<Array<{ assetId: string; sha256: string }>> {
  const persisted = await loadStagedEvidenceRefs(payload.barcode, payload.submissionId);
  const staged: Array<{ assetId: string; sha256: string; kind: string }> = [];
  for (const photo of payload.photos) {
    const sha256 = sha256Hex(base64ToBytes(photo.base64));
    const prior = persisted.find(item => item.sha256 === sha256 && item.kind === photo.kind);
    if (prior) {
      staged.push({ assetId: prior.assetId, sha256: prior.sha256, kind: photo.kind });
      continue;
    }
    const authorize = await fetch(`${base}/api/npf-evidence-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'authorize',
        barcode: payload.barcode,
        kind: photo.kind,
        mimeType: photo.mimeType,
        sha256,
      }),
    });
    if (authorize.status === 401) throw new IntakeAuthError();
    const authorized = (await authorize.json().catch(() => ({}))) as Record<string, unknown>;
    if (!authorize.ok || typeof authorized.assetId !== 'string') {
      throw new Error('evidence_authorization_failed');
    }
    // Idempotent authorize may return an already-finalized asset for same content hash.
    if (authorized.lifecycleStatus === 'finalized') {
      staged.push({ assetId: authorized.assetId as string, sha256, kind: photo.kind });
      continue;
    }
    const finalize = await fetch(`${base}/api/npf-evidence-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'finalize',
        assetId: authorized.assetId,
        sha256,
        base64: photo.base64,
      }),
    });
    if (finalize.status === 401) throw new IntakeAuthError();
    const finalized = (await finalize.json().catch(() => ({}))) as Record<string, unknown>;
    if (
      !finalize.ok ||
      finalized.assetId !== authorized.assetId ||
      finalized.sha256 !== sha256
    ) {
      throw new Error('evidence_finalize_failed');
    }
    staged.push({ assetId: authorized.assetId, sha256, kind: photo.kind });
  }
  await saveStagedEvidenceRefs(payload.barcode, payload.submissionId, staged);
  return staged.map(({ assetId, sha256 }) => ({ assetId, sha256 }));
}

async function issueDurableEaAuthorization(
  base: string,
  token: string,
  receiptId: string,
  receiptToken: string
): Promise<void> {
  try {
    await fetch(`${base}/api/npf-authorize-ea`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Rveel-Intake-Receipt-Token': receiptToken,
      },
      body: JSON.stringify({ receiptId, receiptToken }),
    });
  } catch {
    // Server also issues durable auth on POST success; client reinforce is best-effort.
  }
}

export async function probeNativeProductIntakeAvailable(): Promise<boolean> {
  if (!isNativeProductIntakeEnabled()) return false;
  const dest = intakeBaseUrl();
  if (!dest.ok) return false;
  try {
    const res = await fetch(`${dest.base}/api/product-intake`, { method: 'GET' });
    if (!res.ok) return false;
    const body = (await res.json()) as { enabled?: boolean };
    return body.enabled === true;
  } catch {
    return false;
  }
}

export async function submitProductIntake(
  payload: ProductIntakeSubmitPayload
): Promise<ProductIntakeSubmitResult> {
  if (!isNativeProductIntakeEnabled()) {
    return { ok: false, reason: 'not_enabled', message: 'Native product intake is not enabled.' };
  }
  const dest = intakeBaseUrl();
  if (!dest.ok) {
    return { ok: false, reason: 'unavailable', message: dest.message };
  }
  let context;
  try {
    context = createSubmissionContext({
      barcode: payload.barcode,
      submissionId: payload.submissionId,
      idempotencyKey: payload.idempotencyKey,
      backendOrigin: payload.backendOrigin,
      authorityEnv: payload.authorityEnv,
    });
  } catch {
    return { ok: false, reason: 'validation', message: 'Submission context is invalid.' };
  }
  const persisted = await saveSubmissionContext(context);
  if (!persisted.ok) {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Secure submission storage is unavailable. Your draft was kept.',
    };
  }
  const base = dest.base;
  const runWithToken = async (contributorToken: string): Promise<ProductIntakeSubmitResult> => {
    const evidenceAssets = await stageIntakeEvidence(base, contributorToken, payload);
    if (__DEV__) {
      console.info('[productIntake] POST', `${base}/api/product-intake`, {
        barcode: payload.barcode,
        idempotencyKeyPrefix: payload.idempotencyKey.slice(0, 24),
        photoCount: payload.photos.length,
        hasNutrition: Boolean(payload.nutritionText),
        hasIngredients: Boolean(payload.ingredientsText),
      });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const {
      photos: _photos,
      authorityEnv: _authorityEnv,
      backendOrigin: _backendOrigin,
      ...receiptPayload
    } = payload;
    void _photos;
    void _authorityEnv;
    void _backendOrigin;
    let res: Response;
    try {
      res = await fetch(`${base}/api/product-intake`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': payload.idempotencyKey,
          Authorization: `Bearer ${contributorToken}`,
        },
        body: JSON.stringify({ ...receiptPayload, evidenceAssets }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (__DEV__) {
      console.info('[productIntake] response', { status: res.status, ok: res.ok });
    }
    if (res.status === 401) throw new IntakeAuthError();
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.reason === 'idempotency_conflict') {
      return {
        ok: false,
        reason: 'duplicate',
        message:
          typeof body.message === 'string'
            ? body.message
            : 'This submission key conflicts with an earlier submission.',
      };
    }
    if (body.reason === 'product_already_known') {
      return {
        ok: false,
        reason: 'already_known',
        message:
          typeof body.message === 'string'
            ? body.message
            : 'This product is already in the catalogue. Use Check product again for the normal Product Page.',
      };
    }
    if (body.reason === 'identity_lookup_unavailable') {
      return {
        ok: false,
        reason: 'lookup_unavailable',
        message:
          typeof body.message === 'string'
            ? body.message
            : 'Product identity lookup is temporarily unavailable. Try again later.',
      };
    }
    if (res.status === 503 || body.reason === 'not_enabled' || body.reason === 'unavailable') {
      return {
        ok: false,
        reason: 'unavailable',
        message: typeof body.message === 'string' ? body.message : 'Intake service unavailable.',
      };
    }
    if (res.status === 429) {
      return {
        ok: false,
        reason: 'rate_limited',
        message: 'Too many submissions. Please wait and try again.',
      };
    }
    if (res.status === 400) {
      return {
        ok: false,
        reason: 'validation',
        message:
          typeof body.message === 'string' ? body.message : 'Submission could not be validated.',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: 'server',
        message:
          typeof body.message === 'string'
            ? body.message
            : 'Server could not accept this submission.',
      };
    }
    if (
      typeof body.receiptId !== 'string' ||
      typeof body.receiptToken !== 'string' ||
      !body.receiptToken ||
      typeof body.barcode !== 'string' ||
      body.barcode !== payload.barcode
    ) {
      return { ok: false, reason: 'server', message: 'Incomplete receipt from server.' };
    }
    // Reinforce durable EA authorisation while the contributor session is live.
    // Worker redemption uses the server-side durable row after the app closes.
    if (!body.idempotentReplay) {
      await issueDurableEaAuthorization(base, contributorToken, body.receiptId, body.receiptToken);
    }
    return {
      ok: true,
      receiptId: body.receiptId,
      receiptToken: body.receiptToken,
      barcode: body.barcode,
      status: body.status === 'under_review' ? 'under_review' : 'received',
      lifecycleStatus: typeof body.lifecycleStatus === 'string' ? body.lifecycleStatus : undefined,
      receivedAt: typeof body.receivedAt === 'string' ? body.receivedAt : new Date().toISOString(),
    };
  };

  try {
    // Approved EA issue-credential path for the active backend (ordinary / first-time consumers).
    let contributorToken = await contributorCredential(null);
    try {
      return await runWithToken(contributorToken);
    } catch (error) {
      if (!(error instanceof IntakeAuthError)) throw error;
      // Expired or rejected scoped credential — re-issue once, draft remains local.
      contributorToken = await refreshContributorCredential(null);
      return await runWithToken(contributorToken);
    }
  } catch (error) {
    if (error instanceof IntakeAuthError || (error instanceof Error && error.message === 'contributor_credential_unavailable')) {
      return {
        ok: false,
        reason: 'unavailable',
        message: CREDENTIAL_RECOVERY_MESSAGE,
      };
    }
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      reason: aborted ? 'timeout' : 'network',
      message: aborted
        ? 'The request timed out. Your draft was kept.'
        : error instanceof Error && error.message.startsWith('evidence_')
          ? 'Photo upload failed. Your draft was kept — try Send again.'
          : 'Network error. Your draft was kept.',
    };
  }
}

export async function fetchProductIntakeStatus(
  receiptId: string,
  receiptToken: string,
  options?: { includePhoto?: boolean }
): Promise<ProductIntakeStatusResponse | null> {
  if (!isNativeProductIntakeEnabled()) return null;
  const dest = intakeBaseUrl();
  if (!dest.ok) return null;
  try {
    const photoQ = options?.includePhoto ? '&includePhoto=1' : '';
    // Capability secret travels in a header — never as a query parameter.
    const url = `${dest.base}/api/product-intake?receiptId=${encodeURIComponent(receiptId)}${photoQ}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'X-Rveel-Intake-Receipt-Token': receiptToken },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as ProductIntakeStatusResponse;
    if (!body?.ok || typeof body.receiptId !== 'string' || typeof body.barcode !== 'string')
      return null;
    return body;
  } catch {
    return null;
  }
}
