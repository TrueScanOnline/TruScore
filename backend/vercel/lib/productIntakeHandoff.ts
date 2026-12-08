/**
 * Post-receipt handoff: candidate → EA admission (existing rules) → OFF fields/image.
 * Founder-authorised RED unknown-product lifecycle. Does not change admission semantics.
 */

import type { Pool } from 'pg';
import {
  EvidenceAuthority,
  OFF_LIVE_WRITE_HOSTNAME,
  liveOffNetworkWriteAllowed,
  officialOffWriteTarget,
} from '../truescan-src/evidenceAuthority/authority';
import { summarizeOffWriteResponse } from '../truescan-src/evidenceAuthority/offWriteResponse';
import type { EvidenceFactInput } from '../truescan-src/evidenceAuthority/types';
import { PostgresAuthorityStore } from './evidenceAuthorityPg';
import { dispatchOffImage } from './offImageDispatch';
import {
  ensureProductIntakeHandoffSchema,
  getIntakeHandoff,
  upsertIntakeHandoff,
  type HandoffOpStatus,
  type IntakeHandoffRecord,
} from './productIntakeHandoffPg';
import type { IntakeRecord } from './productIntakePg';
import { offLiveWriteGateFromEnv } from '../truescan-src/evidenceAuthority/offLiveWriteGate';
import {
  parseIntakeNutritionText,
  parseIntakeOriginsText,
  splitIntakeLines,
} from '../truescan-src/productIntake/handoffParse';

function createAuthority(pool: Pool, opts?: { allowOffExecute?: boolean }): EvidenceAuthority {
  const env = process.env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production' ? 'production' : 'uat';
  const configuredTarget = process.env.OFF_LIVE_WRITE_TARGET?.trim() || '';
  const liveTarget = officialOffWriteTarget(configuredTarget || undefined);
  const liveUser = process.env.OFF_LIVE_WRITE_USER_ID?.trim() || '';
  const livePassword = process.env.OFF_LIVE_WRITE_PASSWORD?.trim() || '';
  const liveCredentials = liveUser.length > 0 && livePassword.length > 0;
  const execute =
    opts?.allowOffExecute === true &&
    env === 'uat' &&
    process.env.OFF_LIVE_WRITE_EXECUTE === '1' &&
    liveCredentials &&
    liveTarget !== null &&
    liveOffNetworkWriteAllowed();
  return new EvidenceAuthority(new PostgresAuthorityStore(pool), {
    authorityEnv: env,
    founderAdminToken: process.env.RVEEL_FOUNDER_ADMIN_TOKEN,
    offTarget: env === 'uat' ? configuredTarget : '',
    offCredentialsConfigured: env === 'uat' && liveCredentials,
    offExecute: execute,
    offTransport: async ({ target: offTarget, fields }) => {
      const accepted = officialOffWriteTarget(offTarget);
      const barcode = typeof fields.code === 'string' ? fields.code : '';
      const gate = offLiveWriteGateFromEnv(barcode, process.env);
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
          JSON.stringify({ barcode: barcode || null, reason: gate.allowed ? 'transport_gate' : gate.reason })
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
      console.log('[off-live-write]', JSON.stringify({ barcode: fields.code || null, status: response.status, note }));
      return { ok: response.ok, status: response.status, note };
    },
  });
}

function allowLiveOffHandoff(barcode: string): { ok: true } | { ok: false; status: HandoffOpStatus; detail: string } {
  const gate = offLiveWriteGateFromEnv(barcode, process.env);
  if (gate.allowed) return { ok: true };
  if (gate.reason === 'synthetic') {
    return {
      ok: false,
      status: 'skipped_synthetic',
      detail: 'Synthetic test barcode — live OFF write blocked.',
    };
  }
  if (gate.reason === 'not_allowlisted') {
    return {
      ok: false,
      status: 'pending_founder_live_approval',
      detail: `Barcode ${barcode} not on RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES allowlist.`,
    };
  }
  if (gate.reason === 'production' || gate.reason === 'execute_unset') {
    return {
      ok: false,
      status: 'skipped_unconfigured',
      detail:
        gate.reason === 'production'
          ? 'Production authority disables OFF writes.'
          : 'OFF_LIVE_WRITE_EXECUTE is not enabled.',
    };
  }
  return { ok: false, status: 'skipped_unconfigured', detail: `OFF gate blocked: ${gate.reason}` };
}

async function submitOneFact(args: {
  service: EvidenceAuthority;
  contributorId: string;
  barcode: string;
  receiptId: string;
  unitSuffix: string;
  draft: Parameters<EvidenceAuthority['finalizeManualTextAsset']>[0] extends infer T
    ? Omit<Extract<T, object>, 'contributorId'>
    : never;
  fact: Omit<EvidenceFactInput, 'finalizedAssetId' | 'unitId'>;
  offProductName?: string;
  offIngredientsFallback?: string;
}): Promise<{ ok: boolean; detail: string; submissionKey: string }> {
  const sessionId = `intake:${args.receiptId}`;
  const unitId = `${sessionId}:${args.unitSuffix}`;
  const submissionKey = `product-intake:${args.receiptId}:${args.unitSuffix}`;
  const finalized = await args.service.finalizeManualTextAsset({
    ...args.draft,
    contributorId: args.contributorId,
    barcode: args.barcode,
    sessionId,
    unitId,
  });
  if (!finalized.ok) {
    return { ok: false, detail: `finalize:${finalized.reason}`, submissionKey };
  }
  const outcome = await args.service.submit(args.contributorId, {
    idempotencyKey: submissionKey,
    barcode: args.barcode,
    facts: [
      {
        ...args.fact,
        unitId,
        finalizedAssetId: finalized.assetId,
      },
    ],
    offProductName: args.offProductName,
    offIngredientsFallback: args.offIngredientsFallback,
  });
  if (outcome.status === 'admitted' && outcome.admissionSeqs.length > 0) {
    return { ok: true, detail: `admitted:${outcome.admissionSeqs.length}`, submissionKey };
  }
  return {
    ok: false,
    detail: `status=${outcome.status};admitted=${outcome.admissionSeqs.length}`,
    submissionKey,
  };
}

async function runEaHandoff(
  service: EvidenceAuthority,
  record: IntakeRecord
): Promise<{ status: HandoffOpStatus; submissionKey: string; detail: string }> {
  const rootKey = `product-intake:${record.receiptId}`;
  const credential = await service.issueCredential();
  const contributorId = credential.contributorId;
  const results: string[] = [];
  let admitted = 0;
  let attempted = 0;
  let primarySubmissionKey = rootKey;

  const ingredients = record.ingredientsText?.trim() || '';
  if (ingredients) {
    attempted += 1;
    const result = await submitOneFact({
      service,
      contributorId,
      barcode: record.barcode,
      receiptId: record.receiptId,
      unitSuffix: 'ingredients',
      draft: {
        barcode: record.barcode,
        sessionId: `intake:${record.receiptId}`,
        unitId: `intake:${record.receiptId}:ingredients`,
        domain: 'ingredients_nutrition',
        ingredientsText: ingredients,
        statement: ingredients,
      },
      fact: {
        domain: 'ingredients_nutrition',
        ingredientsText: ingredients,
      },
      offProductName: record.productName || undefined,
      offIngredientsFallback: ingredients,
    });
    primarySubmissionKey = result.submissionKey;
    results.push(`ingredients:${result.detail}`);
    if (result.ok) admitted += 1;
  }

  const nutrition = parseIntakeNutritionText(record.nutritionText);
  if (nutrition) {
    attempted += 1;
    const result = await submitOneFact({
      service,
      contributorId,
      barcode: record.barcode,
      receiptId: record.receiptId,
      unitSuffix: 'nutrition',
      draft: {
        barcode: record.barcode,
        sessionId: `intake:${record.receiptId}`,
        unitId: `intake:${record.receiptId}:nutrition`,
        domain: 'ingredients_nutrition',
        nutritionBasis: nutrition.basis,
        nutritionAmounts: nutrition.amounts,
      },
      fact: {
        domain: 'ingredients_nutrition',
        nutritionBasis: nutrition.basis,
        nutriments: nutrition.amounts,
      },
    });
    results.push(`nutrition:${result.detail}`);
    if (result.ok) admitted += 1;
  }

  for (const [index, origin] of parseIntakeOriginsText(record.originsText).entries()) {
    attempted += 1;
    const result = await submitOneFact({
      service,
      contributorId,
      barcode: record.barcode,
      receiptId: record.receiptId,
      unitSuffix: `origins:${index}`,
      draft: {
        barcode: record.barcode,
        sessionId: `intake:${record.receiptId}`,
        unitId: `intake:${record.receiptId}:origins:${index}`,
        domain: 'origins',
        originClaimType: origin.claimType,
        originCountry: origin.primaryCountry,
        ingredientSubject: origin.ingredientSubject,
        statement: origin.statement,
      },
      fact: {
        domain: 'origins',
        exactWording: origin.statement,
        claimValue: origin.primaryCountry,
        originStructured: {
          claimType: origin.claimType,
          primaryCountry: origin.primaryCountry,
          ...(origin.ingredientSubject ? { ingredientSubject: origin.ingredientSubject } : {}),
        },
      },
    });
    results.push(`origins${index}:${result.detail}`);
    if (result.ok) admitted += 1;
  }

  for (const [index, claim] of splitIntakeLines(record.claimsText).entries()) {
    attempted += 1;
    const result = await submitOneFact({
      service,
      contributorId,
      barcode: record.barcode,
      receiptId: record.receiptId,
      unitSuffix: `claims:${index}`,
      draft: {
        barcode: record.barcode,
        sessionId: `intake:${record.receiptId}`,
        unitId: `intake:${record.receiptId}:claims:${index}`,
        domain: 'packet_claims',
        statement: claim,
      },
      fact: {
        domain: 'packet_claims',
        exactWording: claim,
        claimValue: claim,
      },
    });
    results.push(`claims${index}:${result.detail}`);
    if (result.ok) admitted += 1;
  }

  for (const [index, cert] of splitIntakeLines(record.certificationsText).entries()) {
    attempted += 1;
    const result = await submitOneFact({
      service,
      contributorId,
      barcode: record.barcode,
      receiptId: record.receiptId,
      unitSuffix: `certs:${index}`,
      draft: {
        barcode: record.barcode,
        sessionId: `intake:${record.receiptId}`,
        unitId: `intake:${record.receiptId}:certs:${index}`,
        domain: 'certifications',
        statement: cert,
      },
      fact: {
        domain: 'certifications',
        claimValue: cert,
        exactWording: cert,
      },
    });
    results.push(`certs${index}:${result.detail}`);
    if (result.ok) admitted += 1;
  }

  if (attempted === 0) {
    return { status: 'skipped_no_data', submissionKey: rootKey, detail: 'No mappable EA facts on candidate.' };
  }
  if (admitted === attempted) {
    return { status: 'ok', submissionKey: primarySubmissionKey, detail: results.join('|') };
  }
  if (admitted > 0) {
    return {
      status: 'ok',
      submissionKey: primarySubmissionKey,
      detail: `partial:${admitted}/${attempted}|${results.join('|')}`,
    };
  }
  return {
    status: 'failed',
    submissionKey: primarySubmissionKey,
    detail: `none_admitted|${results.join('|')}`,
  };
}

async function runOffFieldsHandoff(
  service: EvidenceAuthority,
  record: IntakeRecord,
  eaSubmissionKey: string | null
): Promise<{ status: HandoffOpStatus; detail: string }> {
  const gate = allowLiveOffHandoff(record.barcode);
  if (!gate.ok) return { status: gate.status, detail: gate.detail };
  if (!eaSubmissionKey) return { status: 'skipped_no_data', detail: 'No EA submission key for OFF fields.' };
  const result = await service.dispatchPendingOff(record.barcode);
  if (result.sent > 0) return { status: 'ok', detail: `sent:${result.sent};failed:${result.failed}` };
  if (result.failed > 0) return { status: 'failed', detail: `sent:0;failed:${result.failed}` };
  const snapshot = await service.snapshot(record.barcode);
  const pending = snapshot.offDispatch.filter((row) => row.status === 'pending' || row.status === 'pending_unconfigured');
  if (pending.some((row) => row.status === 'pending_unconfigured')) {
    return { status: 'skipped_unconfigured', detail: 'OFF dispatch rows pending_unconfigured.' };
  }
  if (pending.length > 0) return { status: 'pending', detail: `pending_rows:${pending.length}` };
  return { status: 'skipped_no_data', detail: 'No OFF field dispatch rows for barcode.' };
}

async function runOffImageHandoff(record: IntakeRecord): Promise<{ status: HandoffOpStatus; detail: string }> {
  const gate = allowLiveOffHandoff(record.barcode);
  if (!gate.ok) return { status: gate.status, detail: gate.detail };
  const bytes = record.photoBytes;
  if (!bytes || (Buffer.isBuffer(bytes) ? bytes.length === 0 : true)) {
    return { status: 'skipped_no_data', detail: 'No durable front photo bytes on candidate.' };
  }
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes as ArrayBuffer);
  const photoMeta = Array.isArray(record.photoMeta) ? record.photoMeta : [];
  const metaFront = photoMeta.find(
    (p: { kind?: string; mimeType?: string }) => p && p.kind === 'front_of_pack'
  ) as { mimeType?: string } | undefined;
  const mime =
    metaFront?.mimeType === 'image/png' || metaFront?.mimeType === 'image/webp' || metaFront?.mimeType === 'image/jpeg'
      ? metaFront.mimeType
      : 'image/jpeg';
  const result = await dispatchOffImage({
    barcode: record.barcode,
    imageField: 'front',
    imageBase64: buf.toString('base64'),
    mimeType: mime,
  });
  if (result.ok) return { status: 'ok', detail: result.imageUrl };
  // Ambiguous OFF upload responses still leave a durable front image — confirm by read-back.
  try {
    const read = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(record.barcode)}.json?fields=image_front_url,images`
    );
    if (read.ok) {
      const body = (await read.json()) as {
        status?: number;
        product?: { image_front_url?: string; images?: Record<string, unknown> };
      };
      const front = body.product?.image_front_url?.trim();
      if (body.status === 1 && front) {
        return { status: 'ok', detail: `readback:${front}` };
      }
    }
  } catch {
    // fall through to original failure
  }
  return { status: 'failed', detail: result.reason };
}

/**
 * Idempotent handoff for one durable candidate receipt.
 * Safe to retry: EA submit key is product-intake:{receiptId}; completed ops are not re-run.
 */
export async function runProductIntakeHandoff(
  pool: Pool,
  record: IntakeRecord
): Promise<IntakeHandoffRecord> {
  await ensureProductIntakeHandoffSchema(pool);
  const existing = await getIntakeHandoff(pool, record.receiptId);
  let eaStatus: HandoffOpStatus = existing?.eaStatus || 'pending';
  let eaSubmissionKey = existing?.eaSubmissionKey || null;
  let eaDetail = existing?.eaDetail || null;
  let offFieldsStatus: HandoffOpStatus = existing?.offFieldsStatus || 'pending';
  let offFieldsDetail = existing?.offFieldsDetail || null;
  let offImageStatus: HandoffOpStatus = existing?.offImageStatus || 'pending';
  let offImageDetail = existing?.offImageDetail || null;

  const liveOffAllowed = allowLiveOffHandoff(record.barcode).ok === true;
  // Never queue OFF rows as executable for synthetic barcodes — otherwise a later
  // evidence-authority snapshot poll could send fictitious products to live OFF.
  const service = createAuthority(pool, { allowOffExecute: liveOffAllowed });

  if (eaStatus !== 'ok') {
    try {
      const ea = await runEaHandoff(service, record);
      eaStatus = ea.status;
      eaSubmissionKey = ea.submissionKey;
      eaDetail = ea.detail;
    } catch (error) {
      eaStatus = 'failed';
      eaDetail = error instanceof Error ? error.message : 'ea_handoff_error';
      console.error('[product-intake-handoff:ea]', eaDetail);
    }
  }

  if (offFieldsStatus !== 'ok' && offFieldsStatus !== 'skipped_synthetic') {
    try {
      const off = await runOffFieldsHandoff(service, record, eaSubmissionKey);
      offFieldsStatus = off.status;
      offFieldsDetail = off.detail;
    } catch (error) {
      offFieldsStatus = 'failed';
      offFieldsDetail = error instanceof Error ? error.message : 'off_fields_error';
      console.error('[product-intake-handoff:off-fields]', offFieldsDetail);
    }
  }

  if (offImageStatus !== 'ok' && offImageStatus !== 'skipped_synthetic') {
    try {
      const image = await runOffImageHandoff(record);
      offImageStatus = image.status;
      offImageDetail = image.detail;
    } catch (error) {
      offImageStatus = 'failed';
      offImageDetail = error instanceof Error ? error.message : 'off_image_error';
      console.error('[product-intake-handoff:off-image]', offImageDetail);
    }
  }

  return upsertIntakeHandoff(pool, {
    receiptId: record.receiptId,
    barcode: record.barcode,
    eaStatus,
    eaSubmissionKey,
    eaDetail,
    offFieldsStatus,
    offFieldsDetail,
    offImageStatus,
    offImageDetail,
  });
}

export function handoffPublicView(row: IntakeHandoffRecord | null) {
  if (!row) return null;
  return {
    eaStatus: row.eaStatus,
    offFieldsStatus: row.offFieldsStatus,
    offImageStatus: row.offImageStatus,
    eaDetail: row.eaDetail,
    offFieldsDetail: row.offFieldsDetail,
    offImageDetail: row.offImageDetail,
    updatedAt: row.updatedAt.toISOString(),
  };
}
