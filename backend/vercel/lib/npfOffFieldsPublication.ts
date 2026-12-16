/**
 * NPF OFF ingredients/nutrition publication track.
 * Separated from EA admission. Reuses EvidenceAuthority.dispatchPendingOff.
 * Instruction 021: reconcile previously sent fields before retry; verify immutable approved payload.
 * Instruction 025: do not skip outstanding pending/failed rows when some peers are already sent.
 */

import type { Pool } from 'pg';
import { parseIntakeNutritionText } from '../truescan-src/productIntake/handoffParse';
import {
  establishNutrition,
  projectOffWriteFields,
} from '../truescan-src/ingredientsNutrition/nutritionSchema';
import type { EvidenceAuthority } from '../truescan-src/evidenceAuthority/authority';
import {
  assertIngredientsNutritionOffFieldsOnly,
  createEvidenceAuthorityForPool,
} from './evidenceAuthorityLiveFactory';
import { isNpfPublicOffWriteArmed } from './npfOffIdentityTransport';
import {
  approvedOffPayloadIsComplete,
  intentFromApprovedOffFields,
  matchNpfOffFieldsReadback,
  nutrientsMatchWithinPrecision,
  offReadKeyForWriteField,
  readBackNpfOffProductFields,
  type NpfOffFieldIntent,
  type NpfOffFieldReadback,
} from './npfOffFieldsReadback';

/** Immutable approved OFF write map from the reviewed intake candidate (021 #2). */
export function buildNpfApprovedOffFieldsFromCandidate(input: {
  barcode: string;
  ingredientsText: string | null | undefined;
  nutritionText: string | null | undefined;
}): Record<string, string> | null {
  const ingredients = String(input.ingredientsText || '').trim();
  const parsed = parseIntakeNutritionText(input.nutritionText);
  if (!ingredients || !parsed) return null;
  const nutrition = establishNutrition(parsed);
  if (!nutrition) return null;
  return projectOffWriteFields({
    barcode: input.barcode,
    ingredientsText: ingredients,
    nutrition,
  });
}

export type NpfOffFieldsPublicationResult =
  | { status: 'confirmed'; detail: string }
  | {
      status: 'blocked' | 'manual_review' | 'mismatch' | 'readback_required';
      detail: string;
      /** When true, the publication job must remain reclaimable (021 #1). */
      recoverable: boolean;
    };

export type NpfOffDispatchListRow = {
  dispatchId?: string;
  submissionKey?: string;
  status: string;
  fields?: Record<string, string>;
  versionId?: string;
  lineage?: Array<{ versionId?: string; offField?: string; subjectKey?: string; basis?: string }>;
};

/**
 * True when a single queued OFF row's comparable fields are already present on
 * remote World OFF and still match the immutable approved payload. Used to
 * reconcile a write that was accepted remotely but whose transport response was lost.
 */
export function queuedRowAlreadyPresentOnReadback(
  queued: Record<string, string>,
  approved: Record<string, string>,
  observed: NpfOffFieldReadback
): boolean {
  if (observed.retrievalFailed || !observed.available) return false;
  if (!queuedOffFieldsPermittedSubset(queued || {}, approved).ok) return false;

  const hasIngredients =
    typeof queued.ingredients_text === 'string' && queued.ingredients_text.trim().length > 0;
  const hasNutrition = Object.keys(queued || {}).some(
    (key) => key.startsWith('nutriment_') && !key.endsWith('_unit')
  );
  if (!hasIngredients && !hasNutrition) return false;

  if (hasIngredients) {
    const expected = String(approved.ingredients_text ?? queued.ingredients_text ?? '').trim();
    if ((observed.ingredientsText || '').trim() !== expected) return false;
  }

  if (hasNutrition) {
    const basis = String(
      queued.nutrition_data_per || approved.nutrition_data_per || ''
    ).trim();
    if (basis && (observed.nutritionDataPer || '').trim() !== basis) return false;
    for (const [key, raw] of Object.entries(queued || {})) {
      if (!key.startsWith('nutriment_') || key.endsWith('_unit')) continue;
      const readKey = offReadKeyForWriteField(key, basis || undefined);
      if (!readKey) continue;
      const expected = Number(approved[key] ?? raw);
      if (!Number.isFinite(expected)) return false;
      const got = observed.nutriments[readKey];
      if (typeof got !== 'number' || !nutrientsMatchWithinPrecision(expected, got)) {
        return false;
      }
    }
  }
  return true;
}

function liveFieldGatesOk(barcode: string, destination: string, env: NodeJS.ProcessEnv): boolean {
  if (destination !== 'public') return false;
  if (env.OFF_LIVE_WRITE_EXECUTE !== '1') return false;
  if (!isNpfPublicOffWriteArmed(env, barcode)) return false;
  return true;
}

export function isRecoverableOffFieldsDetail(detail: string | null | undefined): boolean {
  const text = String(detail || '');
  if (!text.trim()) return false;
  if (
    text === 'readback_required' ||
    text === 'mismatch' ||
    text === 'manual_review'
  ) {
    return true;
  }
  return (
    /gates_unarmed|destination_blocked|pending_unconfigured|zero_dispatch|dispatch_incomplete|readback_required|retrieval_failed|product_unavailable|intent_incomplete|admission_key_missing|stale_or_withdrawn/i.test(
      text
    ) ||
    /npf_off_fields_(mismatch|nutrition_mismatch|ingredients_mismatch|basis_mismatch|unit_mismatch|required_field_missing)/i.test(
      text
    )
  );
}

function recoverable(
  status: Exclude<NpfOffFieldsPublicationResult['status'], 'confirmed'>,
  detail: string
): NpfOffFieldsPublicationResult {
  return { status, detail, recoverable: true };
}

const COMPARABLE_OFF_KEYS = new Set([
  'ingredients_text',
  'nutrition_data_per',
  'code',
]);

function isComparableOffKey(key: string): boolean {
  return COMPARABLE_OFF_KEYS.has(key) || key.startsWith('nutriment_');
}

/**
 * Each authorised dispatch record may carry only a subset of the approved OFF map
 * (EA queues ingredients_text and nutrition surfaces separately). Every present
 * comparable key must equal the approved value; forbidden / unrelated keys fail.
 */
export function queuedOffFieldsPermittedSubset(
  queued: Record<string, string>,
  approved: Record<string, string>
): { ok: true } | { ok: false; reason: string } {
  const exclusive = assertIngredientsNutritionOffFieldsOnly(queued || {});
  if (!exclusive.ok) {
    return { ok: false, reason: 'forbidden_fields' };
  }
  for (const key of Object.keys(queued || {})) {
    if (!isComparableOffKey(key)) continue;
    const q = String(queued[key] ?? '').trim();
    if (!(key in approved)) {
      return { ok: false, reason: 'unrelated_fields' };
    }
    const a = String(approved[key] ?? '').trim();
    if (q !== a) {
      return { ok: false, reason: 'conflicting_or_stale_fields' };
    }
  }
  return { ok: true };
}

/**
 * Merge authorised dispatch row fields and require full coverage of the immutable
 * approved payload. Conflicting values across rows fail closed.
 */
export function queuedOffFieldsCombinedCoverApproved(
  queuedRows: Array<Record<string, string>>,
  approved: Record<string, string>
): { ok: true; merged: Record<string, string> } | { ok: false; reason: string } {
  const merged: Record<string, string> = {};
  for (const row of queuedRows) {
    const subset = queuedOffFieldsPermittedSubset(row || {}, approved);
    if (!subset.ok) return { ok: false, reason: subset.reason };
    for (const [key, value] of Object.entries(row || {})) {
      if (!isComparableOffKey(key)) continue;
      const v = String(value ?? '').trim();
      if (merged[key] !== undefined && merged[key] !== v) {
        return { ok: false, reason: 'conflicting_fields' };
      }
      merged[key] = v;
    }
  }
  for (const key of Object.keys(approved || {})) {
    if (!isComparableOffKey(key)) continue;
    const a = String(approved[key] ?? '').trim();
    if (!a) continue;
    if (String(merged[key] ?? '').trim() !== a) {
      return { ok: false, reason: 'missing_fields' };
    }
  }
  return { ok: true, merged };
}

/** @deprecated Prefer queuedOffFieldsPermittedSubset; kept as boolean subset check for 022. */
export function queuedOffFieldsMatchApproved(
  queued: Record<string, string>,
  approved: Record<string, string>
): boolean {
  return queuedOffFieldsPermittedSubset(queued, approved).ok;
}

function dispatchRowTiedToPrevailing(
  row: NpfOffDispatchListRow,
  prevailingVersionIds: Set<string>
): boolean {
  const ids = new Set<string>();
  if (row.versionId) ids.add(row.versionId);
  for (const entry of row.lineage || []) {
    if (entry.versionId) ids.add(entry.versionId);
  }
  if (ids.size === 0) return false;
  for (const id of ids) {
    if (!prevailingVersionIds.has(id)) return false;
  }
  return true;
}

/**
 * Dispatch only this submission's pending/failed OFF field rows (never re-send sent),
 * then independently read World OFF back against the immutable approved payload.
 */
export async function publishNpfOffFieldsWithReadback(input: {
  pool: Pool;
  barcode: string;
  submissionKey: string;
  destination: string;
  /** Immutable reviewer-approved OFF write map (not an aggregate of queued rows). */
  approvedFields: Record<string, string>;
  env?: NodeJS.ProcessEnv;
  /**
   * Optional EA instance (Postgres store + mocked OFF transport for tests).
   * When omitted, uses createEvidenceAuthorityForPool unless dispatch/list seams are both set.
   */
  authority?: EvidenceAuthority;
  /** Test seams */
  dispatch?: (barcode: string, opts: { submissionKey: string }) => Promise<{ sent: number; failed: number }>;
  listDispatchRows?: () => Promise<NpfOffDispatchListRow[]>;
  /** Mark given dispatch IDs as sent after remote reconcile (lost write-response). */
  reconcileSent?: (dispatchIds: string[]) => Promise<number>;
  readBack?: typeof readBackNpfOffProductFields;
}): Promise<NpfOffFieldsPublicationResult> {
  const env = input.env || process.env;
  const approvedIntent = intentFromApprovedOffFields(input.approvedFields || {});
  const completeness = approvedOffPayloadIsComplete(approvedIntent);
  if (!completeness.ok) {
    return recoverable('manual_review', `npf_off_fields_intent_incomplete:${completeness.detail}`);
  }

  if (!liveFieldGatesOk(input.barcode, input.destination, env)) {
    return recoverable(
      'manual_review',
      'npf_off_fields_gates_unarmed_or_destination_blocked'
    );
  }

  const service: EvidenceAuthority | null =
    input.authority ||
    (input.dispatch && input.listDispatchRows
      ? null
      : createEvidenceAuthorityForPool(input.pool, env));

  const listRows =
    input.listDispatchRows ||
    (async () => {
      const snapshot = await service!.snapshot(input.barcode);
      return (snapshot.offDispatch || []).map((row) => ({
        dispatchId: row.dispatchId,
        submissionKey: row.submissionKey,
        status: row.status,
        fields: row.fields || {},
        versionId: row.versionId,
        lineage: row.lineage || [],
      }));
    });

  let rows = await listRows();
  // Submission scope is mandatory: rows without submissionKey cannot be selected for NPF dispatch.
  let scoped = rows.filter((row) => row.submissionKey === input.submissionKey);

  // Refuse publication of superseded / withdrawn evidence before rearm or dispatch.
  if (service) {
    const snapshot = await service.snapshot(input.barcode);
    const prevailingIds = new Set(
      (snapshot.prevailing || []).map((row) => row.versionId).filter(Boolean)
    );
    for (const row of scoped) {
      if (!dispatchRowTiedToPrevailing(row, prevailingIds)) {
        return recoverable('mismatch', 'npf_off_fields_stale_or_withdrawn_evidence');
      }
    }
  }

  // Authorised rearming: promote pending_unconfigured → pending via EA, then continue.
  if (scoped.some((row) => row.status === 'pending_unconfigured')) {
    if (!service) {
      return recoverable('manual_review', 'npf_off_fields_pending_unconfigured');
    }
    const armed = await service.armPendingUnconfiguredOff(input.barcode, {
      submissionKey: input.submissionKey,
    });
    if (armed.armed === 0) {
      return recoverable('manual_review', 'npf_off_fields_pending_unconfigured');
    }
    rows = await listRows();
    scoped = rows.filter((row) => row.submissionKey === input.submissionKey);
    if (scoped.some((row) => row.status === 'pending_unconfigured')) {
      return recoverable('manual_review', 'npf_off_fields_pending_unconfigured');
    }
  }

  let alreadySent = scoped.filter((row) => row.status === 'sent');
  let pending = scoped.filter(
    (row) => row.status === 'pending' || row.status === 'failed_retryable'
  );

  // Each row is a permitted subset; combined rows must cover the approved payload (024).
  let activeRows = [...pending, ...alreadySent];
  if (activeRows.length === 0) {
    return recoverable('manual_review', 'npf_off_fields_zero_dispatch');
  }
  const coverage = queuedOffFieldsCombinedCoverApproved(
    activeRows.map((row) => row.fields || {}),
    input.approvedFields
  );
  if (!coverage.ok) {
    return recoverable(
      'mismatch',
      'npf_off_fields_queued_differs_from_approved'
    );
  }

  const readBack = input.readBack || readBackNpfOffProductFields;
  let remoteReconciled = 0;

  // Instruction 026: before retrying a lost write-response (failed_retryable),
  // reconcile any row whose fields already landed on World OFF. Fresh `pending`
  // rows still dispatch normally; only prior uncertain attempts are reconciled.
  const retryable = pending.filter((row) => row.status === 'failed_retryable');
  if (retryable.length > 0) {
    const preObserved = await readBack({ barcode: input.barcode, env });
    if (!preObserved.retrievalFailed && preObserved.available) {
      const reconcileCandidates = retryable.filter((row) =>
        queuedRowAlreadyPresentOnReadback(row.fields || {}, input.approvedFields, preObserved)
      );
      if (reconcileCandidates.length > 0) {
        const ids = reconcileCandidates
          .map((row) => row.dispatchId)
          .filter((id): id is string => Boolean(id));
        if (ids.length === reconcileCandidates.length) {
          if (input.reconcileSent) {
            remoteReconciled = await input.reconcileSent(ids);
          } else if (service) {
            const marked = await service.markOffDispatchesSent(input.barcode, {
              submissionKey: input.submissionKey,
              dispatchIds: ids,
            });
            remoteReconciled = marked.marked;
          }
        }
        if (remoteReconciled > 0) {
          rows = await listRows();
          scoped = rows.filter((row) => row.submissionKey === input.submissionKey);
          alreadySent = scoped.filter((row) => row.status === 'sent');
          pending = scoped.filter(
            (row) => row.status === 'pending' || row.status === 'failed_retryable'
          );
          activeRows = [...pending, ...alreadySent];
        }
      }
    }
  }

  let dispatched = { sent: 0, failed: 0 };
  // Instruction 025: outstanding pending/failed_retryable must still dispatch even when
  // peer rows for the same submission are already sent. Never re-send `sent` rows
  // (EA dispatcher selects only pending / failed_retryable).
  if (pending.length > 0) {
    const dispatch =
      input.dispatch ||
      ((barcode: string, opts: { submissionKey: string }) =>
        service!.dispatchPendingOff(barcode, { submissionKey: opts.submissionKey }));
    dispatched = await dispatch(input.barcode, { submissionKey: input.submissionKey });
    if (dispatched.sent === 0 && dispatched.failed === 0) {
      return recoverable('manual_review', 'npf_off_fields_zero_dispatch');
    }
    if (dispatched.failed > 0 || dispatched.sent === 0) {
      return recoverable(
        'manual_review',
        `npf_off_fields_dispatch_incomplete:sent=${dispatched.sent}:failed=${dispatched.failed}`
      );
    }
    // Re-list persisted EA state when using the real store (not listDispatchRows seams).
    if (!input.listDispatchRows && service) {
      const after = await listRows();
      const afterScoped = after.filter((row) => row.submissionKey === input.submissionKey);
      const stillOutstanding = afterScoped.filter(
        (row) => row.status === 'pending' || row.status === 'failed_retryable'
      );
      if (stillOutstanding.length > 0) {
        return recoverable(
          'manual_review',
          `npf_off_fields_dispatch_incomplete:outstanding=${stillOutstanding.length}`
        );
      }
    }
  } else if (alreadySent.length === 0) {
    return recoverable('manual_review', 'npf_off_fields_zero_dispatch');
  }

  // Verification always uses the immutable approved payload — never queued-row aggregates.
  const intent: NpfOffFieldIntent = approvedIntent;

  const observed = await readBack({ barcode: input.barcode, env });
  const match = matchNpfOffFieldsReadback(intent, observed);
  if (!match.ok) {
    if (match.reason === 'retrieval_failed') {
      return recoverable('readback_required', `npf_off_fields_${match.reason}`);
    }
    if (
      match.reason === 'ingredients_mismatch' ||
      match.reason === 'nutrition_mismatch' ||
      match.reason === 'basis_mismatch' ||
      match.reason === 'unit_mismatch' ||
      match.reason === 'required_field_missing'
    ) {
      return recoverable('mismatch', `npf_off_fields_${match.reason}:${match.detail || ''}`);
    }
    return recoverable('manual_review', `npf_off_fields_${match.reason}:${match.detail || ''}`);
  }

  const reconciledOnly =
    remoteReconciled > 0 || (pending.length === 0 && alreadySent.length > 0 && dispatched.sent === 0);
  const totalSent = Math.max(alreadySent.length, remoteReconciled) + dispatched.sent;
  return {
    status: 'confirmed',
    detail: `npf_off_fields_confirmed:sent=${totalSent}:reconciled=${reconciledOnly ? 1 : 0}`,
  };
}
