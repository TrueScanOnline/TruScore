/**
 * Shared EvidenceAuthority construction for ordinary EA API and NPF admission.
 * Reuses the same OFF live-write gates; does not invent a second writer.
 */

import type { Pool } from 'pg';
import {
  EvidenceAuthority,
  OFF_LIVE_WRITE_HOSTNAME,
  liveOffNetworkWriteAllowed,
  officialOffWriteTarget,
  type AuthorityRuntimeConfig,
} from '../truescan-src/evidenceAuthority/authority';
import { summarizeOffWriteResponse } from '../truescan-src/evidenceAuthority/offWriteResponse';
import { PostgresAuthorityStore } from './evidenceAuthorityPg';

export function buildLiveEvidenceAuthorityConfig(
  env: NodeJS.ProcessEnv = process.env
): AuthorityRuntimeConfig {
  const authorityEnv = env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production' ? 'production' : 'uat';
  const configuredTarget = env.OFF_LIVE_WRITE_TARGET?.trim() || '';
  const liveTarget = officialOffWriteTarget(configuredTarget || undefined);
  const liveUser = env.OFF_LIVE_WRITE_USER_ID?.trim() || '';
  const livePassword = env.OFF_LIVE_WRITE_PASSWORD?.trim() || '';
  const liveCredentials = liveUser.length > 0 && livePassword.length > 0;
  const execute =
    authorityEnv === 'uat' &&
    env.OFF_LIVE_WRITE_EXECUTE === '1' &&
    liveCredentials &&
    liveTarget !== null &&
    liveOffNetworkWriteAllowed();

  return {
    authorityEnv,
    founderAdminToken: env.RVEEL_FOUNDER_ADMIN_TOKEN,
    offTarget: authorityEnv === 'uat' ? configuredTarget : '',
    offCredentialsConfigured: authorityEnv === 'uat' && liveCredentials,
    offExecute: execute,
    offTransport: async ({ target: offTarget, fields }) => {
      const accepted = officialOffWriteTarget(offTarget);
      const barcode = typeof fields.code === 'string' ? fields.code : '';
      const { offLiveWriteGateFromEnv } = await import(
        '../truescan-src/evidenceAuthority/offLiveWriteGate'
      );
      const gate = offLiveWriteGateFromEnv(barcode, env);
      if (
        !execute ||
        !liveCredentials ||
        !accepted ||
        new URL(accepted).hostname !== OFF_LIVE_WRITE_HOSTNAME ||
        !liveOffNetworkWriteAllowed() ||
        !gate.allowed
      ) {
        console.log(
          '[off-live-write-blocked]',
          JSON.stringify({
            barcode: barcode || null,
            reason: gate.allowed ? 'transport_gate' : gate.reason,
          })
        );
        return { ok: false, status: 0 };
      }
      const form = new URLSearchParams(fields);
      form.set('user_id', liveUser);
      form.set('password', livePassword);
      const response = await fetch(accepted, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
      });
      const body = await response.text();
      const note = summarizeOffWriteResponse(response.status, body);
      console.log(
        '[off-live-write]',
        JSON.stringify({
          barcode: fields.code || null,
          status: response.status,
          note,
        })
      );
      return { ok: response.ok, status: response.status, note };
    },
  };
}

export function createEvidenceAuthorityForPool(
  pool: Pool,
  env: NodeJS.ProcessEnv = process.env
): EvidenceAuthority {
  return new EvidenceAuthority(new PostgresAuthorityStore(pool), buildLiveEvidenceAuthorityConfig(env));
}

/** Keys that may appear on governed ingredients/nutrition OFF forms. */
export const NPF_OFF_ALLOWED_FIELD_KEYS = new Set([
  'code',
  'ingredients_text',
  'nutrition_data_per',
]);

export function assertIngredientsNutritionOffFieldsOnly(
  fields: Record<string, string>
): { ok: true } | { ok: false; reason: string; keys: string[] } {
  const keys = Object.keys(fields);
  const forbidden = keys.filter(
    (key) =>
      !NPF_OFF_ALLOWED_FIELD_KEYS.has(key) &&
      !key.startsWith('nutriment_')
  );
  if (forbidden.length > 0) {
    return { ok: false, reason: 'rveel_exclusive_field_in_off_payload', keys: forbidden };
  }
  return { ok: true };
}
