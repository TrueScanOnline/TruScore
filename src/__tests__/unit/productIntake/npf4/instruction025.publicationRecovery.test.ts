/**
 * NPF4 Instruction 025 — close publication recovery (split OFF rows).
 * @jest-environment node
 *
 * Uses existing EA dispatcher + actual persisted dispatch records.
 * Simulates only the external OFF network transport.
 * Does not substitute dispatch statuses, DB results, lineage, or success counters.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createHash, randomBytes } from 'crypto';
import { registerIngredientsNutritionBodyReceiver } from '../../../../ingredientsNutrition/bodyReceiver';
import {
  EvidenceAuthority,
  officialOffWriteTarget,
} from '../../../../evidenceAuthority/authority';
import {
  ensureNpfDurableEaAuthSchema,
  issueNpfDurableEaAuthorization,
} from '../../../../../backend/vercel/lib/npfDurableEaAuthorization';
import { performNpfGovernedEaAdmission } from '../../../../../backend/vercel/lib/npfEaGovernedAdmission';
import { PostgresAuthorityStore } from '../../../../../backend/vercel/lib/evidenceAuthorityPg';
import {
  buildNpfApprovedOffFieldsFromCandidate,
  publishNpfOffFieldsWithReadback,
} from '../../../../../backend/vercel/lib/npfOffFieldsPublication';
import { intentFromApprovedOffFields } from '../../../../../backend/vercel/lib/npfOffFieldsReadback';
import type { Pool } from 'pg';

const ROOT = path.join(__dirname, '../../../../../');
const EVIDENCE_DIR = path.join(
  ROOT,
  'docs/uat/native-product-intake/evidence/npf4-025-publication-recovery'
);

function loadRuntimeEnv(): Record<string, string> {
  const candidates = [
    path.join(ROOT, '.env.npf4.runtime5'),
    path.join(ROOT, '.env.npf4.runtime'),
  ];
  const out: Record<string, string> = {};
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (!m) continue;
      let value = m[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(m[1] in out)) out[m[1]] = value;
    }
    break;
  }
  return out;
}

const runtimeEnv = loadRuntimeEnv();
const connectionString =
  process.env.DATABASE_URL_NPF4_TEST?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  runtimeEnv.DATABASE_URL?.trim() ||
  '';
const backendOrigin = (
  process.env.NPF_BACKEND_ORIGIN ||
  runtimeEnv.NPF_BACKEND_ORIGIN ||
  'https://truscoreapi-npf4-uat.vercel.app'
).replace(/\/$/, '');

const COMPLETE_NUTRITION = [
  'Basis: per_100g',
  'energy-kj: 1500 kJ',
  'fat: 3.2 g',
  'saturated-fat: 1.1 g',
  'carbohydrates: 72.1 g',
  'sugars: 1.1 g',
  'proteins: 7.5 g',
  'sodium: 225 mg',
].join('\n');
const INGREDIENTS =
  'Wheat flour, wheat Cornflour, emulsifier (322), colour (120), colour (160c), raising agent (500), salt, sugar';

const FOUNDER_ADMIN = 'npf025-founder-admin';
const OFF_TARGET = officialOffWriteTarget(null) as string;

const integratedDescribe = connectionString ? describe : describe.skip;

type TransportCall = { fields: Record<string, string>; ok: boolean };
type Transition = Record<string, unknown>;

function armedEnv(barcode: string): NodeJS.ProcessEnv {
  return {
    OFF_LIVE_WRITE_EXECUTE: '1',
    NPF_PUBLIC_OFF_WRITES: '1',
    NPF_PUBLIC_OFF_CONSENT: '1',
    NPF_PUBLIC_OFF_ALLOW_BARCODE: barcode,
    RVEEL_EVIDENCE_AUTHORITY_ENV: 'uat',
  } as NodeJS.ProcessEnv;
}

function isIngredientsRow(fields: Record<string, string> | undefined): boolean {
  return Boolean(fields?.ingredients_text && !Object.keys(fields).some((k) => k.startsWith('nutriment_')));
}

function isNutritionRow(fields: Record<string, string> | undefined): boolean {
  return Boolean(fields && Object.keys(fields).some((k) => k.startsWith('nutriment_')));
}

integratedDescribe('025 — close publication recovery (persisted EA dispatcher)', () => {
  const { Pool } = require('../../../../../backend/vercel/node_modules/pg') as typeof import('pg');
  let pool: Pool;
  const transitions: Transition[] = [];

  beforeAll(async () => {
    process.env.OFF_LIVE_WRITE_EXECUTE = '0';
    process.env.NPF_PUBLIC_OFF_WRITES = '0';
    process.env.RVEEL_EVIDENCE_AUTHORITY_ENV = 'uat';
    registerIngredientsNutritionBodyReceiver();
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes('sslmode=require')
        ? { rejectUnauthorized: false }
        : undefined,
      max: 4,
    });
    await ensureNpfDurableEaAuthSchema(pool);
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  afterAll(async () => {
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'state-transitions.json'),
      JSON.stringify({ at: new Date().toISOString(), transitions }, null, 2),
      'utf8'
    );
    await pool.end();
  });

  async function admitFresh(label: string): Promise<{
    barcode: string;
    admissionKey: string;
    approved: Record<string, string>;
    contributorId: string;
  }> {
    const contributorId = `npf025_${label}_${randomBytes(4).toString('hex')}`;
    // Unique 13-digit GTIN-like key; must match /^\d{8,14}$/ for durable auth.
    const barcode = `94${String(Date.now()).slice(-11)}`;
    await new Promise((r) => setTimeout(r, 2));
    const receiptId = `pir_${randomBytes(12).toString('hex')}`;
    const fingerprint = createHash('sha256').update(`${receiptId}:${label}`).digest('hex');
    const admissionKey = `npf-ea:${receiptId}:auth:${label}`;
    const issued = await issueNpfDurableEaAuthorization(pool, {
      contributorAuthenticated: true,
      contributorId,
      receiptId,
      canonicalGtin: barcode,
      evidenceFingerprint: fingerprint,
      permittedDomains: ['ingredients_nutrition'],
      permittedOperation: 'submit_reviewed_units',
      authorityEnv: 'uat',
      backendOrigin,
    });
    const { rows } = await pool.query(
      `SELECT * FROM rveel_npf_durable_ea_authorizations WHERE authorization_id = $1`,
      [issued.authorizationId]
    );
    const auth = {
      authorizationId: rows[0].authorization_id,
      tokenHash: rows[0].token_hash,
      contributorIdHash: rows[0].contributor_id_hash,
      contributorId: rows[0].contributor_id,
      receiptId: rows[0].receipt_id,
      canonicalGtin: rows[0].canonical_gtin,
      evidenceFingerprint: rows[0].evidence_fingerprint,
      permittedDomains: rows[0].permitted_domains,
      permittedOperation: rows[0].permitted_operation,
      authorityEnv: rows[0].authority_env,
      backendOrigin: rows[0].backend_origin,
      expiresAt: new Date(rows[0].expires_at),
      revokedAt: null,
      consumedAt: null,
      lastAdmissionKey: null,
    };
    const admitted = await performNpfGovernedEaAdmission({
      pool,
      contributorId,
      auth,
      candidate: {
        receiptId,
        barcode,
        payloadFingerprint: fingerprint,
        ingredientsText: INGREDIENTS,
        nutritionText: COMPLETE_NUTRITION,
      },
      admissionKey,
    });
    expect(admitted.ok).toBe(true);
    const approved = buildNpfApprovedOffFieldsFromCandidate({
      barcode,
      ingredientsText: INGREDIENTS,
      nutritionText: COMPLETE_NUTRITION,
    })!;
    return { barcode, admissionKey, approved, contributorId };
  }

  function createTransport(policy: (fields: Record<string, string>) => boolean) {
    const calls: TransportCall[] = [];
    const transport = async ({ fields }: { target: string; fields: Record<string, string> }) => {
      const ok = policy(fields);
      calls.push({ fields: { ...fields }, ok });
      return { ok, status: ok ? 200 : 500, note: ok ? 'simulated_ok' : 'simulated_fail' };
    };
    return { transport, calls };
  }

  function createArmedAuthority(
    transport: (input: {
      target: string;
      fields: Record<string, string>;
    }) => Promise<{ ok: boolean; status: number; note?: string }>
  ) {
    return new EvidenceAuthority(new PostgresAuthorityStore(pool), {
      authorityEnv: 'uat',
      founderAdminToken: FOUNDER_ADMIN,
      offTarget: OFF_TARGET,
      offCredentialsConfigured: true,
      offExecute: true,
      offTransport: transport,
    });
  }

  async function persistedStatuses(barcode: string, admissionKey: string) {
    const store = new PostgresAuthorityStore(pool);
    const rows = await store.transaction(async (tx) => tx.dispatchesForBarcode(barcode));
    return rows
      .filter((row) => row.submissionKey === admissionKey)
      .map((row) => ({
        dispatchId: row.dispatchId,
        status: row.status,
        versionId: row.versionId,
        ingredients: isIngredientsRow(row.fields),
        nutrition: isNutritionRow(row.fields),
        fieldKeys: Object.keys(row.fields || {}).sort(),
        lineageVersionIds: (row.lineage || []).map((l) => l.versionId),
      }));
  }

  it('covers all recovery state transitions with real persisted EA dispatch rows', async () => {
    const intentFor = (approved: Record<string, string>) => intentFromApprovedOffFields(approved);
    const readOk = (approved: Record<string, string>) => {
      const intent = intentFor(approved);
      return {
        available: true,
        retrievalFailed: false,
        ingredientsText: intent.ingredientsText,
        nutriments: { ...intent.nutriments },
        nutritionDataPer: intent.nutritionDataPer || '100g',
        nutrientUnits: { ...intent.units },
      };
    };

    // --- A: both records successfully sent ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('both');
      const before = await persistedStatuses(barcode, admissionKey);
      expect(before.length).toBeGreaterThanOrEqual(2);
      expect(before.every((r) => r.status === 'pending_unconfigured')).toBe(true);

      const { transport, calls } = createTransport(() => true);
      const authority = createArmedAuthority(transport);
      const result = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: async () => readOk(approved),
      });
      const after = await persistedStatuses(barcode, admissionKey);
      expect(result.status).toBe('confirmed');
      expect(calls.length).toBe(after.length);
      expect(after.every((r) => r.status === 'sent')).toBe(true);
      transitions.push({
        case: 'A_both_sent',
        barcode,
        admissionKey,
        before,
        transportCalls: calls.length,
        after,
        result,
      });
    }

    // --- B: ingredients sent, nutrition failed, then recovered ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('ing_ok');
      let failNutrition = true;
      const remoteAccepted: Record<string, string> = {};
      const calls: TransportCall[] = [];
      const transport = async ({ fields }: { target: string; fields: Record<string, string> }) => {
        const ok = !(isNutritionRow(fields) && failNutrition);
        if (ok) Object.assign(remoteAccepted, fields);
        calls.push({ fields: { ...fields }, ok });
        return { ok, status: ok ? 200 : 500, note: ok ? 'simulated_ok' : 'simulated_fail' };
      };
      const authority = createArmedAuthority(transport);
      const readFromRemote = async () => {
        // World OFF only holds fields that transport actually accepted.
        if (
          String(remoteAccepted.ingredients_text || '').trim() ===
            String(approved.ingredients_text || '').trim() &&
          Object.keys(remoteAccepted).some((k) => k.startsWith('nutriment_') && !k.endsWith('_unit'))
        ) {
          return readOk(approved);
        }
        if (
          String(remoteAccepted.ingredients_text || '').trim() ===
          String(approved.ingredients_text || '').trim()
        ) {
          const intent = intentFor(approved);
          return {
            available: true,
            retrievalFailed: false,
            ingredientsText: intent.ingredientsText,
            nutriments: {},
            nutritionDataPer: intent.nutritionDataPer || '100g',
            nutrientUnits: {},
          };
        }
        return {
          available: true,
          retrievalFailed: false,
          ingredientsText: null,
          nutriments: {},
          nutritionDataPer: null,
          nutrientUnits: {},
        };
      };
      const first = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const mid = await persistedStatuses(barcode, admissionKey);
      expect(first.status).toBe('manual_review');
      expect(first.detail).toMatch(/dispatch_incomplete/);
      expect(mid.some((r) => r.ingredients && r.status === 'sent')).toBe(true);
      expect(mid.some((r) => r.nutrition && r.status === 'failed_retryable')).toBe(true);

      failNutrition = false;
      const callsBeforeRecover = calls.length;
      const second = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const after = await persistedStatuses(barcode, admissionKey);
      expect(second.status).toBe('confirmed');
      // Only outstanding nutrition retried — no duplicate ingredients write.
      expect(calls.length - callsBeforeRecover).toBe(1);
      expect(isNutritionRow(calls[calls.length - 1].fields)).toBe(true);
      expect(after.every((r) => r.status === 'sent')).toBe(true);
      transitions.push({
        case: 'B_ingredients_sent_nutrition_failed_recovered',
        barcode,
        admissionKey,
        mid,
        transportCallsTotal: calls.length,
        recoveryNewCalls: calls.length - callsBeforeRecover,
        after,
        first,
        second,
      });
    }

    // --- C: nutrition sent, ingredients failed, then recovered ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('nut_ok');
      let failIngredients = true;
      const remoteAccepted: Record<string, string> = {};
      const calls: TransportCall[] = [];
      const transport = async ({ fields }: { target: string; fields: Record<string, string> }) => {
        const ok = !(isIngredientsRow(fields) && failIngredients);
        if (ok) Object.assign(remoteAccepted, fields);
        calls.push({ fields: { ...fields }, ok });
        return { ok, status: ok ? 200 : 500, note: ok ? 'simulated_ok' : 'simulated_fail' };
      };
      const authority = createArmedAuthority(transport);
      const readFromRemote = async () => {
        const hasIngredients =
          String(remoteAccepted.ingredients_text || '').trim() ===
          String(approved.ingredients_text || '').trim();
        const hasNutrition = Object.keys(remoteAccepted).some(
          (k) => k.startsWith('nutriment_') && !k.endsWith('_unit')
        );
        if (hasIngredients && hasNutrition) return readOk(approved);
        if (hasNutrition) {
          const intent = intentFor(approved);
          return {
            available: true,
            retrievalFailed: false,
            ingredientsText: null,
            nutriments: { ...intent.nutriments },
            nutritionDataPer: intent.nutritionDataPer || '100g',
            nutrientUnits: { ...intent.units },
          };
        }
        return {
          available: true,
          retrievalFailed: false,
          ingredientsText: null,
          nutriments: {},
          nutritionDataPer: null,
          nutrientUnits: {},
        };
      };
      const first = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const mid = await persistedStatuses(barcode, admissionKey);
      expect(first.detail).toMatch(/dispatch_incomplete/);
      expect(mid.some((r) => r.nutrition && r.status === 'sent')).toBe(true);
      expect(mid.some((r) => r.ingredients && r.status === 'failed_retryable')).toBe(true);

      failIngredients = false;
      const callsBeforeRecover = calls.length;
      const second = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const after = await persistedStatuses(barcode, admissionKey);
      expect(second.status).toBe('confirmed');
      expect(calls.length - callsBeforeRecover).toBe(1);
      expect(isIngredientsRow(calls[calls.length - 1].fields)).toBe(true);
      expect(after.every((r) => r.status === 'sent')).toBe(true);
      transitions.push({
        case: 'C_nutrition_sent_ingredients_failed_recovered',
        barcode,
        admissionKey,
        mid,
        recoveryNewCalls: calls.length - callsBeforeRecover,
        after,
        first,
        second,
      });
    }

    // --- D: write accepted remotely but transport response lost (reconcile before retry) ---
    // Distinct from interrupted read-back after acknowledged sent (case E): local rows stay
    // failed_retryable / pending while World OFF already holds the approved fields.
    {
      const { barcode, admissionKey, approved } = await admitFresh('lost');
      const remoteAccepted: Record<string, string> = {};
      const calls: TransportCall[] = [];
      const transport = async ({ fields }: { target: string; fields: Record<string, string> }) => {
        Object.assign(remoteAccepted, fields);
        calls.push({ fields: { ...fields }, ok: true });
        // Remote accepted; response never returned to the dispatcher.
        throw new Error('response_lost');
      };
      const authority = createArmedAuthority(transport);
      const readFromRemote = async () => {
        // Mirror World OFF only after a remote-accepted write (lost response still lands data).
        if (
          String(remoteAccepted.ingredients_text || '').trim() ===
          String(approved.ingredients_text || '').trim()
        ) {
          return readOk(approved);
        }
        return {
          available: true,
          retrievalFailed: false,
          ingredientsText: null,
          nutriments: {},
          nutritionDataPer: null,
          nutrientUnits: {},
        };
      };
      const first = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const mid = await persistedStatuses(barcode, admissionKey);
      expect(first.status).toBe('manual_review');
      expect(first.detail).toMatch(/dispatch_incomplete/);
      expect(mid.every((r) => r.status === 'failed_retryable')).toBe(true);
      expect(Object.keys(remoteAccepted).length).toBeGreaterThan(0);
      const callsAfterLostResponse = calls.length;
      expect(callsAfterLostResponse).toBeGreaterThanOrEqual(2);

      const second = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: readFromRemote,
      });
      const after = await persistedStatuses(barcode, admissionKey);
      expect(second.status).toBe('confirmed');
      expect(second.detail).toMatch(/reconciled=1/);
      // No re-dispatch: remote already held the write; only reconcile local status.
      expect(calls.length).toBe(callsAfterLostResponse);
      expect(after.every((r) => r.status === 'sent')).toBe(true);
      transitions.push({
        case: 'D_successful_write_lost_response_reconciled',
        barcode,
        admissionKey,
        mid,
        after,
        transportCalls: calls.length,
        noDuplicateOnRecover: calls.length === callsAfterLostResponse,
        first,
        second,
      });
    }

    // --- E: both sent, interrupted read-back, then recovered ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('rb');
      const { transport, calls } = createTransport(() => true);
      const authority = createArmedAuthority(transport);
      const first = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: async () => ({
          available: false,
          retrievalFailed: true,
          ingredientsText: null,
          nutriments: {},
          nutritionDataPer: null,
          nutrientUnits: {},
        }),
      });
      expect(first.status).toBe('readback_required');
      const afterSend = await persistedStatuses(barcode, admissionKey);
      expect(afterSend.every((r) => r.status === 'sent')).toBe(true);
      const sentCalls = calls.length;

      const second = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: async () => readOk(approved),
      });
      expect(second.status).toBe('confirmed');
      expect(calls.length).toBe(sentCalls);
      transitions.push({
        case: 'E_both_sent_interrupted_readback_recovered',
        barcode,
        admissionKey,
        afterSend,
        transportCalls: calls.length,
        first,
        second,
      });
    }

    // --- F: unarmed admission followed by authorised rearming ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('rearm');
      const unarmed = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: { OFF_LIVE_WRITE_EXECUTE: '0' } as NodeJS.ProcessEnv,
      });
      expect(unarmed.detail).toMatch(/gates_unarmed|destination_blocked/);
      const stillUnconfigured = await persistedStatuses(barcode, admissionKey);
      expect(stillUnconfigured.every((r) => r.status === 'pending_unconfigured')).toBe(true);

      const { transport, calls } = createTransport(() => true);
      const authority = createArmedAuthority(transport);
      const armed = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: async () => readOk(approved),
      });
      const after = await persistedStatuses(barcode, admissionKey);
      expect(armed.status).toBe('confirmed');
      expect(calls.length).toBe(after.length);
      expect(after.every((r) => r.status === 'sent')).toBe(true);
      transitions.push({
        case: 'F_unarmed_then_authorised_rearm',
        barcode,
        admissionKey,
        stillUnconfigured,
        transportCalls: calls.length,
        after,
        unarmed,
        armed,
      });
    }

    // --- G: superseded / withdrawn evidence — ordinary arm/dispatch must not expose ---
    {
      const { barcode, admissionKey, approved } = await admitFresh('withdraw');
      const { transport, calls } = createTransport(() => true);
      const authority = createArmedAuthority(transport);
      const snap = await authority.snapshot(barcode);
      const versionIds = snap.prevailing
        .filter((row) => row.evidence.domain === 'ingredients_nutrition')
        .map((row) => row.versionId);
      expect(versionIds.length).toBeGreaterThan(0);
      for (const versionId of versionIds) {
        const withdrawn = await authority.govern(FOUNDER_ADMIN, versionId, 'withdraw');
        expect(withdrawn.ok).toBe(true);
      }
      const afterWithdraw = await authority.snapshot(barcode);
      expect(
        afterWithdraw.prevailing.some((row) => row.evidence.domain === 'ingredients_nutrition')
      ).toBe(false);

      // Ordinary dispatcher paths (also used by GET scheduleOffDispatch) must no-op.
      const armed = await authority.armPendingUnconfiguredOff(barcode, {
        submissionKey: admissionKey,
      });
      expect(armed.armed).toBe(0);
      const dispatched = await authority.dispatchPendingOff(barcode, {
        submissionKey: admissionKey,
      });
      expect(dispatched.sent).toBe(0);
      expect(dispatched.failed).toBe(0);
      expect(calls.length).toBe(0);

      const refused = await publishNpfOffFieldsWithReadback({
        pool,
        barcode,
        submissionKey: admissionKey,
        destination: 'public',
        approvedFields: approved,
        env: armedEnv(barcode),
        authority,
        readBack: async () => readOk(approved),
      });
      expect(refused.status).toBe('mismatch');
      expect(refused.detail).toMatch(/stale_or_withdrawn/);
      expect(calls.length).toBe(0);
      const statuses = await persistedStatuses(barcode, admissionKey);
      expect(statuses.every((r) => r.status !== 'sent')).toBe(true);
      transitions.push({
        case: 'G_withdrawn_no_stale_publication',
        barcode,
        admissionKey,
        withdrawnVersionIds: versionIds,
        ordinaryArm: armed,
        ordinaryDispatch: dispatched,
        refused,
        transportCalls: calls.length,
        statuses,
      });
    }

    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'state-transitions.json'),
      JSON.stringify(
        {
          instruction: '025',
          protected_baseline_sha: '636505bb9ac251a74f25456f8867513c6d6c108f',
          at: new Date().toISOString(),
          transitions,
        },
        null,
        2
      ),
      'utf8'
    );
    expect(transitions.map((t) => t.case)).toEqual([
      'A_both_sent',
      'B_ingredients_sent_nutrition_failed_recovered',
      'C_nutrition_sent_ingredients_failed_recovered',
      'D_successful_write_lost_response_reconciled',
      'E_both_sent_interrupted_readback_recovered',
      'F_unarmed_then_authorised_rearm',
      'G_withdrawn_no_stale_publication',
    ]);
  }, 300000);
});
