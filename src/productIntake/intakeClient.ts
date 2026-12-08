/**
 * First-party product-intake API client.
 * Never writes Evidence Authority or canonical product tables.
 */

import { getBackendUrl } from '../config/backendConfig';
import { isNativeProductIntakeEnabled } from '../config/nativeProductIntakeGate';
import type {
  ProductIntakeStatusResponse,
  ProductIntakeSubmitPayload,
  ProductIntakeSubmitResult,
} from './types';

export async function probeNativeProductIntakeAvailable(): Promise<boolean> {
  if (!isNativeProductIntakeEnabled()) return false;
  try {
    const base = getBackendUrl().replace(/\/$/, '');
    const res = await fetch(`${base}/api/product-intake`, { method: 'GET' });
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
  try {
    const base = getBackendUrl().replace(/\/$/, '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const res = await fetch(`${base}/api/product-intake`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 503 || body.reason === 'not_enabled' || body.reason === 'unavailable') {
      return {
        ok: false,
        reason: 'unavailable',
        message: typeof body.message === 'string' ? body.message : 'Intake service unavailable.',
      };
    }
    if (res.status === 429) {
      return { ok: false, reason: 'rate_limited', message: 'Too many submissions. Please wait and try again.' };
    }
    if (res.status === 400) {
      return {
        ok: false,
        reason: 'validation',
        message: typeof body.message === 'string' ? body.message : 'Submission could not be validated.',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        reason: 'server',
        message: typeof body.message === 'string' ? body.message : 'Server could not accept this submission.',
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
    return {
      ok: true,
      receiptId: body.receiptId,
      receiptToken: body.receiptToken,
      barcode: body.barcode,
      status: body.status === 'under_review' ? 'under_review' : 'received',
      receivedAt: typeof body.receivedAt === 'string' ? body.receivedAt : new Date().toISOString(),
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      reason: aborted ? 'timeout' : 'network',
      message: aborted ? 'The request timed out. Your draft was kept.' : 'Network error. Your draft was kept.',
    };
  }
}

export async function fetchProductIntakeStatus(
  receiptId: string,
  receiptToken: string
): Promise<ProductIntakeStatusResponse | null> {
  if (!isNativeProductIntakeEnabled()) return null;
  try {
    const base = getBackendUrl().replace(/\/$/, '');
    const url = `${base}/api/product-intake?receiptId=${encodeURIComponent(receiptId)}&token=${encodeURIComponent(receiptToken)}`;
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) return null;
    const body = (await res.json()) as ProductIntakeStatusResponse;
    if (!body?.ok || typeof body.receiptId !== 'string') return null;
    return body;
  } catch {
    return null;
  }
}
