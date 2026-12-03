/**
 * Client I/O for Community Agreements. No optimistic count increments.
 */

import { getBackendUrl } from '../config/backendConfig';
import { isCommunityAgreementsEnabled } from '../config/mvpFeatureGates';
import { contributorCredential } from '../evidenceAuthority/device';
import type { SharedEvidenceSnapshot } from '../evidenceAuthority/types';
import type { Product } from '../types/product';
import { presentationMatchesAgreementTargets } from './presentation';
import { buildAgreementRevision } from './revision';
import { selectAgreementTargets } from './targets';
import {
  COMMUNITY_AGREEMENT_EMPTY_VARIANT,
  type CommunityAgreementGetResponse,
  type CommunityAgreementGroup,
  type CommunityAgreementPostResponse,
} from './types';

function agreementUrl(): string {
  return `${getBackendUrl().replace(/\/$/, '')}/api/community-agreement`;
}

export type LocalAgreementEligibility = {
  eligible: boolean;
  revisionId: string;
  reason?:
    | 'no_targets'
    | 'presentation_mismatch'
    | 'no_snapshot'
    | 'barcode_mismatch'
    | 'env_mismatch';
};

/**
 * Client recomputes the same target set as the server and requires presentation coverage.
 */
export function localAgreementEligibility(
  group: CommunityAgreementGroup,
  product: Product | null | undefined,
  snapshot: SharedEvidenceSnapshot | null | undefined
): LocalAgreementEligibility {
  if (!product?.barcode || !snapshot) {
    return { eligible: false, revisionId: '', reason: 'no_snapshot' };
  }
  if (snapshot.barcode !== product.barcode) {
    return { eligible: false, revisionId: '', reason: 'barcode_mismatch' };
  }
  const pairs = selectAgreementTargets(group, snapshot);
  if (pairs.length === 0) {
    return { eligible: false, revisionId: '', reason: 'no_targets' };
  }
  if (!presentationMatchesAgreementTargets(group, product, snapshot, pairs)) {
    return { eligible: false, revisionId: '', reason: 'presentation_mismatch' };
  }
  const revision = buildAgreementRevision({
    authorityEnv: snapshot.authorityEnv,
    barcode: product.barcode,
    variantKey: COMMUNITY_AGREEMENT_EMPTY_VARIANT,
    cardGroup: group,
    pairs,
  });
  return { eligible: true, revisionId: revision.revisionId };
}

export function agreementControlsVisible(
  local: LocalAgreementEligibility,
  remote: CommunityAgreementGetResponse | null,
  surfaceEnabled = true
): boolean {
  if (surfaceEnabled !== true) return false;
  if (!local.eligible || !remote?.eligible) return false;
  if (!remote.revisionId || remote.revisionId !== local.revisionId) return false;
  return true;
}

export type AgreementRead =
  | { kind: 'answered'; body: CommunityAgreementGetResponse }
  /** The authority answered with a refusal that repeating the same read will not change. */
  | { kind: 'refused'; status: number }
  /** No answer: offline, aborted, timed out, rate limited or a server fault. */
  | { kind: 'unanswered' };

export async function fetchCommunityAgreement(input: {
  barcode: string;
  cardGroup: CommunityAgreementGroup;
  withCredential?: boolean;
  signal?: AbortSignal;
}): Promise<CommunityAgreementGetResponse | null> {
  const read = await readCommunityAgreement(input);
  return read.kind === 'answered' ? read.body : null;
}

export async function readCommunityAgreement(input: {
  barcode: string;
  cardGroup: CommunityAgreementGroup;
  withCredential?: boolean;
  signal?: AbortSignal;
}): Promise<AgreementRead> {
  if (!isCommunityAgreementsEnabled()) return { kind: 'refused', status: 0 };
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (input.withCredential) {
    try {
      const token = await contributorCredential(null);
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // Unauthenticated GET still returns count.
    }
  }
  const url = new URL(agreementUrl());
  url.searchParams.set('barcode', input.barcode);
  url.searchParams.set('cardGroup', input.cardGroup);
  url.searchParams.set('variantKey', COMMUNITY_AGREEMENT_EMPTY_VARIANT);
  try {
    const response = await fetch(url.toString(), { method: 'GET', headers, signal: input.signal });
    if (response.ok) {
      return { kind: 'answered', body: (await response.json()) as CommunityAgreementGetResponse };
    }
    if (response.status === 408 || response.status === 429 || response.status >= 500) {
      return { kind: 'unanswered' };
    }
    return { kind: 'refused', status: response.status };
  } catch {
    return { kind: 'unanswered' };
  }
}

/** Waits between unanswered agreement reads; the last delay repeats until the read is cancelled. */
export const AGREEMENT_READ_RETRY_DELAYS_MS = [1500, 4000, 10000, 20000, 30000] as const;

function waitUnlessAborted(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done);
  });
}

/**
 * Reads agreement state until the authority answers or refuses, or the caller aborts. An
 * unanswered read is retried rather than leaving the controls hidden until a rescan.
 */
export async function fetchCommunityAgreementUntilAnswered(
  input: { barcode: string; cardGroup: CommunityAgreementGroup; signal: AbortSignal },
  read: typeof readCommunityAgreement = readCommunityAgreement
): Promise<CommunityAgreementGetResponse | null> {
  for (let attempt = 0; !input.signal.aborted; attempt += 1) {
    const result = await read({
      barcode: input.barcode,
      cardGroup: input.cardGroup,
      withCredential: true,
      signal: input.signal,
    });
    if (input.signal.aborted) return null;
    if (result.kind === 'answered') return result.body;
    if (result.kind === 'refused') return null;
    const delays = AGREEMENT_READ_RETRY_DELAYS_MS;
    await waitUnlessAborted(delays[Math.min(attempt, delays.length - 1)], input.signal);
  }
  return null;
}

export type AgreeOutcome =
  | { ok: true; body: CommunityAgreementPostResponse }
  | { ok: false; reason: string; status?: number };

export async function submitCommunityAgreement(input: {
  barcode: string;
  cardGroup: CommunityAgreementGroup;
  expectedRevisionId: string;
  signal?: AbortSignal;
}): Promise<AgreeOutcome> {
  if (!isCommunityAgreementsEnabled()) {
    return { ok: false, reason: 'feature_disabled' };
  }
  let token: string;
  try {
    token = await contributorCredential(null);
  } catch {
    return { ok: false, reason: 'offline_or_credential' };
  }
  try {
    const response = await fetch(agreementUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        barcode: input.barcode,
        cardGroup: input.cardGroup,
        variantKey: COMMUNITY_AGREEMENT_EMPTY_VARIANT,
        expectedRevisionId: input.expectedRevisionId,
      }),
      signal: input.signal,
    });
    if (response.status === 409) {
      return { ok: false, reason: 'stale_revision', status: 409 };
    }
    if (response.status === 403) {
      return { ok: false, reason: 'self_agreement_not_allowed', status: 403 };
    }
    if (response.status === 429) {
      return { ok: false, reason: 'rate_limited', status: 429 };
    }
    if (!response.ok) {
      return { ok: false, reason: 'request_failed', status: response.status };
    }
    const body = (await response.json()) as CommunityAgreementPostResponse;
    return { ok: true, body };
  } catch {
    return { ok: false, reason: 'offline_or_network' };
  }
}
