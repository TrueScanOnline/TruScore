/**
 * NPF OFF ingredients/nutrition publication track (020 F1/F2).
 * Separated from EA admission. Reuses EvidenceAuthority.dispatchPendingOff.
 */

import type { Pool } from 'pg';
import { createEvidenceAuthorityForPool } from './evidenceAuthorityLiveFactory';
import { isNpfPublicOffWriteArmed } from './npfOffIdentityTransport';
import {
  intentFromOffDispatchFields,
  matchNpfOffFieldsReadback,
  readBackNpfOffProductFields,
} from './npfOffFieldsReadback';

export type NpfOffFieldsPublicationResult =
  | { status: 'confirmed'; detail: string }
  | { status: 'blocked' | 'manual_review' | 'mismatch' | 'readback_required'; detail: string };

function liveFieldGatesOk(barcode: string, destination: string, env: NodeJS.ProcessEnv): boolean {
  if (destination !== 'public') return false;
  if (env.OFF_LIVE_WRITE_EXECUTE !== '1') return false;
  if (!isNpfPublicOffWriteArmed(env, barcode)) return false;
  return true;
}

/**
 * Dispatch only this submission's pending OFF field rows, then independently
 * read World OFF back. Zero/unconfigured/failed/mismatched → incomplete.
 */
export async function publishNpfOffFieldsWithReadback(input: {
  pool: Pool;
  barcode: string;
  submissionKey: string;
  destination: string;
  intentIngredientsText: string;
  env?: NodeJS.ProcessEnv;
  /** Test seams */
  dispatch?: (barcode: string, opts: { submissionKey: string }) => Promise<{ sent: number; failed: number }>;
  listQueuedFields?: () => Promise<Array<Record<string, string>>>;
  readBack?: typeof readBackNpfOffProductFields;
}): Promise<NpfOffFieldsPublicationResult> {
  const env = input.env || process.env;
  if (!liveFieldGatesOk(input.barcode, input.destination, env)) {
    return {
      status: 'manual_review',
      detail: 'npf_off_fields_gates_unarmed_or_destination_blocked',
    };
  }

  const service = input.dispatch ? null : createEvidenceAuthorityForPool(input.pool, env);
  if (service) {
    const snapshot = await service.snapshot(input.barcode);
    const queuedUnconfigured = (snapshot.offDispatch || []).some(
      (row) => row.status === 'pending_unconfigured'
    );
    if (queuedUnconfigured) {
      return { status: 'manual_review', detail: 'npf_off_fields_pending_unconfigured' };
    }
  }

  const dispatch =
    input.dispatch ||
    ((barcode: string, opts: { submissionKey: string }) =>
      service!.dispatchPendingOff(barcode, { submissionKey: opts.submissionKey }));

  const dispatched = await dispatch(input.barcode, { submissionKey: input.submissionKey });
  if (dispatched.sent === 0 && dispatched.failed === 0) {
    return { status: 'manual_review', detail: 'npf_off_fields_zero_dispatch' };
  }
  if (dispatched.failed > 0 || dispatched.sent === 0) {
    return {
      status: 'manual_review',
      detail: `npf_off_fields_dispatch_incomplete:sent=${dispatched.sent}:failed=${dispatched.failed}`,
    };
  }

  const fieldSets =
    (input.listQueuedFields
      ? await input.listQueuedFields()
      : service
        ? (
            await service.snapshot(input.barcode)
          ).offDispatch
            .filter((row) => row.status === 'sent' || row.status === 'pending')
            .map((row) => row.fields || {})
        : []) || [];

  const intent = intentFromOffDispatchFields(
    fieldSets.length > 0
      ? fieldSets
      : [
          {
            ingredients_text: input.intentIngredientsText,
          },
        ]
  );
  if (!intent.ingredientsText.trim()) {
    intent.ingredientsText = input.intentIngredientsText.trim();
  }

  const readBack = input.readBack || readBackNpfOffProductFields;
  const observed = await readBack({ barcode: input.barcode, env });
  const match = matchNpfOffFieldsReadback(intent, observed);
  if (!match.ok) {
    if (match.reason === 'retrieval_failed') {
      return { status: 'readback_required', detail: `npf_off_fields_${match.reason}` };
    }
    if (match.reason === 'ingredients_mismatch' || match.reason === 'nutrition_mismatch') {
      return {
        status: 'mismatch',
        detail: `npf_off_fields_${match.reason}:${match.detail || ''}`,
      };
    }
    return { status: 'manual_review', detail: `npf_off_fields_${match.reason}` };
  }

  return {
    status: 'confirmed',
    detail: `npf_off_fields_confirmed:sent=${dispatched.sent}`,
  };
}
