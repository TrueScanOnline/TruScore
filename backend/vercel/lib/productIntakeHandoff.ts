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
import {
  isSyntheticIntakeBarcode,
  parseIntakeNutritionText,
  parseIntakeOriginsText,
  splitIntakeLines,
} from '../truescan-src/productIntake/handoffParse';

function createAuthority(pool: Pool): EvidenceAuthority {
  const env = process.env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production' ? 'production' : 'uat';
  const configuredTarget = process.env.OFF_LIVE_WRITE_TARGET?.trim() || '';
  const liveTarget = officialOffWriteTarget(configuredTarget || undefined);
  const liveUser = process.env.OFF_LIVE_WRITE_USER_ID?.trim() || '';
  const livePassword = process.env.OFF_LIVE_WRITE_PASSWORD?.trim() || '';
  const liveCredentials = liveUser.length > 0 && livePassword.length > 0;
  const execute =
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
      if (
        !execute ||
        !liveCredentials ||
        !accepted ||
        new URL(accepted).hostname !== OFF_LIVE_WRITE_HOSTNAME ||
        !liveOffNetworkWriteAllowed()
      ) {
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
  if (isSyntheticIntakeBarcode(barcode)) {
    return {
      ok: false,
      status: 'skipped_synthetic',
      detail: 'Synthetic test barcode — live OFF write blocked.',
    };
  }
  // Explicit founder gate for live OFF create from intake handoff (in addition to OFF_LIVE_WRITE_*).
  const execute = process.env.RVEEL_PRODUCT_INTAKE_OFF_HANDOFF_EXECUTE === '1';
  const allowlist = (process.env.RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES || '')
    .split(',')
    .map((row) => row.trim())
    .filter(Boolean);
  if (!execute && allowlist.length === 0) {
    return {
      ok: false,
      status: 'pending_founder_live_approval',
      detail:
        'OFF handoff prepared; set RVEEL_PRODUCT_INTAKE_OFF_HANDOFF_EXECUTE=1 or allowlist barcode for live write.',
    };
  }
  if (!execute && allowlist.length > 0 && !allowlist.includes(barcode)) {
    return {
      ok: false,
      status: 'pending_founder_live_approval',
      detail: `Barcode ${barcode} not on RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES allowlist.`,
    };
  }
  if (process.env.RVEEL_EVIDENCE_AUTHORITY_ENV === 'production') {
    return { ok: false, status: 'skipped_unconfigured', detail: 'Production authority disables OFF writes.' };
  }
  if (process.env.OFF_LIVE_WRITE_EXECUTE !== '1') {
    return { ok: false, status: 'skipped_unconfigured', detail: 'OFF_LIVE_WRITE_EXECUTE is not enabled.' };
  }
  return { ok: true };
}

async function runEaHandoff(
  service: EvidenceAuthority,
  record: IntakeRecord
): Promise<{ status: HandoffOpStatus; submissionKey: string; detail: string }> {
  const submissionKey = `product-intake:${record.receiptId}`;
  const sessionId = `intake:${record.receiptId}`;
  const credential = await service.issueCredential();
  const contributorId = credential.contributorId;
  const facts: EvidenceFactInput[] = [];

  const ingredients = record.ingredientsText?.trim() || '';
  if (ingredients) {
    const unitId = `${sessionId}:ingredients`;
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      barcode: record.barcode,
      sessionId,
      unitId,
      domain: 'ingredients_nutrition',
      ingredientsText: ingredients,
      statement: ingredients,
    });
    if (!finalized.ok) {
      return { status: 'failed', submissionKey, detail: `finalize_ingredients:${finalized.reason}` };
    }
    facts.push({
      domain: 'ingredients_nutrition',
      unitId,
      finalizedAssetId: finalized.assetId,
      ingredientsText: ingredients,
    });
  }

  const nutrition = parseIntakeNutritionText(record.nutritionText);
  if (nutrition) {
    const unitId = `${sessionId}:nutrition`;
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      barcode: record.barcode,
      sessionId,
      unitId,
      domain: 'ingredients_nutrition',
      nutritionBasis: nutrition.basis,
      nutritionAmounts: nutrition.amounts,
      statement: nutrition.amounts.map((row) => `${row.attribute}=${row.value} ${row.unit}`).join(';'),
    });
    if (!finalized.ok) {
      return { status: 'failed', submissionKey, detail: `finalize_nutrition:${finalized.reason}` };
    }
    facts.push({
      domain: 'ingredients_nutrition',
      unitId,
      finalizedAssetId: finalized.assetId,
      nutritionBasis: nutrition.basis,
      nutriments: nutrition.amounts,
    });
  }

  for (const [index, origin] of parseIntakeOriginsText(record.originsText).entries()) {
    const unitId = `${sessionId}:origins:${index}`;
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      barcode: record.barcode,
      sessionId,
      unitId,
      domain: 'origins',
      originClaimType: origin.claimType,
      originCountry: origin.primaryCountry,
      ingredientSubject: origin.ingredientSubject,
      statement: origin.statement,
    });
    if (!finalized.ok) {
      return { status: 'failed', submissionKey, detail: `finalize_origins:${finalized.reason}` };
    }
    facts.push({
      domain: 'origins',
      unitId,
      finalizedAssetId: finalized.assetId,
      claimValue: origin.primaryCountry,
      originStructured: {
        claimType: origin.claimType,
        primaryCountry: origin.primaryCountry,
        ...(origin.ingredientSubject ? { ingredientSubject: origin.ingredientSubject } : {}),
      },
    });
  }

  for (const [index, claim] of splitIntakeLines(record.claimsText).entries()) {
    const unitId = `${sessionId}:claims:${index}`;
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      barcode: record.barcode,
      sessionId,
      unitId,
      domain: 'packet_claims',
      statement: claim,
    });
    if (!finalized.ok) {
      return { status: 'failed', submissionKey, detail: `finalize_claims:${finalized.reason}` };
    }
    facts.push({
      domain: 'packet_claims',
      unitId,
      finalizedAssetId: finalized.assetId,
      exactWording: claim,
      claimValue: claim,
    });
  }

  for (const [index, cert] of splitIntakeLines(record.certificationsText).entries()) {
    const unitId = `${sessionId}:certs:${index}`;
    const finalized = await service.finalizeManualTextAsset({
      contributorId,
      barcode: record.barcode,
      sessionId,
      unitId,
      domain: 'certifications',
      statement: cert,
    });
    if (!finalized.ok) {
      return { status: 'failed', submissionKey, detail: `finalize_certs:${finalized.reason}` };
    }
    facts.push({
      domain: 'certifications',
      unitId,
      finalizedAssetId: finalized.assetId,
      claimValue: cert,
      exactWording: cert,
    });
  }

  if (facts.length === 0) {
    return { status: 'skipped_no_data', submissionKey, detail: 'No mappable EA facts on candidate.' };
  }

  const outcome = await service.submit(contributorId, {
    idempotencyKey: submissionKey,
    barcode: record.barcode,
    facts,
    offProductName: record.productName || undefined,
    offIngredientsFallback: ingredients || undefined,
  });

  if (outcome.status === 'admitted' && outcome.admissionSeqs.length > 0) {
    return {
      status: 'ok',
      submissionKey,
      detail: `admitted:${outcome.admissionSeqs.length};units:${outcome.admittedUnitIds.length}`,
    };
  }
  return {
    status: 'failed',
    submissionKey,
    detail: `EA submit status=${outcome.status}; admitted=${outcome.admissionSeqs.length}`,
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

  const service = createAuthority(pool);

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
