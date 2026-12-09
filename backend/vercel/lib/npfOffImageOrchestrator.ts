/**
 * NPF staging-only OFF image orchestration.
 *
 * Bytes are loaded directly from the segregated NPF evidence store. This module
 * does not call the /api/off-image-dispatch handler and never treats an
 * upload response or a constructed image URL as proof.
 */

import type { Pool } from 'pg';
import { isSyntheticIntakeBarcode } from '../truescan-src/productIntake/handoffParse';
import {
  getNpfEvidenceImages,
  verifyNpfEvidenceImage,
  type NpfEvidenceImage,
} from './npfEvidenceStore';
import type { NpfOffDestination } from './npfOffIdentityTransport';

export type NpfOffImageOutcome = {
  evidenceId: string;
  imageField: string;
  status: 'confirmed' | 'rejected' | 'uncertain' | 'blocked';
  readbackUrl: string | null;
  reason: string | null;
};

function stagingOrigin(env: NodeJS.ProcessEnv): string | null {
  const raw = env.NPF_OFF_STAGING_ORIGIN?.trim() || 'https://world.openfoodfacts.net';
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      (host !== 'openfoodfacts.net' && !host.endsWith('.openfoodfacts.net'))
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function imageFieldForKind(kind: string): string {
  if (kind === 'front_of_pack') return 'front';
  if (kind === 'ingredients') return 'ingredients';
  if (kind === 'nutrition') return 'nutrition';
  return 'other';
}

function readbackImageUrl(product: Record<string, unknown>, imageField: string): string | null {
  const selected =
    product.selected_images && typeof product.selected_images === 'object'
      ? (product.selected_images as Record<string, unknown>)[imageField]
      : null;
  if (!selected || typeof selected !== 'object') return null;
  for (const size of ['display', 'small', 'thumb']) {
    const byLocale = (selected as Record<string, unknown>)[size];
    if (!byLocale || typeof byLocale !== 'object') continue;
    for (const value of Object.values(byLocale as Record<string, unknown>)) {
      if (typeof value === 'string' && /^https:\/\//i.test(value)) return value;
    }
  }
  return null;
}

async function independentImageReadback(input: {
  origin: string;
  barcode: string;
  imageField: string;
  fetchImpl: typeof fetch;
}): Promise<string | null> {
  try {
    const response = await input.fetchImpl(
      `${input.origin}/api/v2/product/${encodeURIComponent(input.barcode)}.json?fields=selected_images`,
      { method: 'GET', headers: { 'User-Agent': 'Rveel-NPF/0 (staging image readback)' } }
    );
    if (!response.ok) return null;
    const body = (await response.json()) as Record<string, unknown>;
    const product =
      body.product && typeof body.product === 'object'
        ? (body.product as Record<string, unknown>)
        : null;
    return product ? readbackImageUrl(product, input.imageField) : null;
  } catch {
    return null;
  }
}

async function uploadOne(input: {
  image: NpfEvidenceImage;
  barcode: string;
  jobId: string;
  origin: string;
  user: string;
  password: string;
  fetchImpl: typeof fetch;
}): Promise<NpfOffImageOutcome> {
  const imageField = imageFieldForKind(input.image.kind);
  try {
    verifyNpfEvidenceImage({
      kind: input.image.kind,
      mimeType: input.image.mimeType,
      bytes: input.image.bytes,
      sha256: input.image.sha256,
    });
  } catch {
    return {
      evidenceId: input.image.evidenceId,
      imageField,
      status: 'rejected',
      readbackUrl: null,
      reason: 'npf_off_image_evidence_invalid',
    };
  }

  const form = new FormData();
  form.set('code', input.barcode);
  form.set('imagefield', imageField);
  form.set('user_id', input.user);
  form.set('password', input.password);
  form.set(
    `imgupload_${imageField}`,
    new Blob([new Uint8Array(input.image.bytes)], { type: input.image.mimeType }),
    `${input.image.evidenceId}.${input.image.mimeType === 'image/png' ? 'png' : input.image.mimeType === 'image/webp' ? 'webp' : 'jpg'}`
  );

  let response: Response;
  try {
    response = await input.fetchImpl(`${input.origin}/cgi/product_image_upload.pl`, {
      method: 'POST',
      headers: {
        'User-Agent': 'Rveel-NPF/0 (staging)',
        'X-Rveel-NPF-Job': input.jobId,
      },
      body: form,
    });
  } catch {
    return {
      evidenceId: input.image.evidenceId,
      imageField,
      status: 'uncertain',
      readbackUrl: null,
      reason: 'npf_off_image_network_uncertain',
    };
  }
  if (!response.ok) {
    return {
      evidenceId: input.image.evidenceId,
      imageField,
      status: 'rejected',
      readbackUrl: null,
      reason: `npf_off_image_http_${response.status}`,
    };
  }

  const readbackUrl = await independentImageReadback({
    origin: input.origin,
    barcode: input.barcode,
    imageField,
    fetchImpl: input.fetchImpl,
  });
  return readbackUrl
    ? {
        evidenceId: input.image.evidenceId,
        imageField,
        status: 'confirmed',
        readbackUrl,
        reason: null,
      }
    : {
        evidenceId: input.image.evidenceId,
        imageField,
        status: 'uncertain',
        readbackUrl: null,
        reason: 'npf_off_image_readback_unconfirmed',
      };
}

export async function publishNpfEvidenceImages(input: {
  pool: Pool;
  receiptId: string;
  barcode: string;
  jobId: string;
  destination?: NpfOffDestination;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffImageOutcome[]> {
  const env = input.env ?? process.env;
  const destination = input.destination ?? 'blocked';
  const origin = stagingOrigin(env);
  const user = env.NPF_OFF_STAGING_USER_ID?.trim() || '';
  const password = env.NPF_OFF_STAGING_PASSWORD?.trim() || '';
  if (
    destination !== 'staging' ||
    env.NPF_OFF_STAGING_WRITE_ENABLED !== '1' ||
    !origin ||
    !user ||
    !password ||
    isSyntheticIntakeBarcode(input.barcode)
  ) {
    return [
      {
        evidenceId: '',
        imageField: '',
        status: 'blocked',
        readbackUrl: null,
        reason: 'npf_off_image_destination_blocked',
      },
    ];
  }
  const images = await getNpfEvidenceImages(input.pool, input.receiptId);
  const fetchImpl = input.fetchImpl ?? fetch;
  const outcomes: NpfOffImageOutcome[] = [];
  for (const image of images) {
    outcomes.push(
      await uploadOne({
        image,
        barcode: input.barcode,
        jobId: input.jobId,
        origin,
        user,
        password,
        fetchImpl,
      })
    );
  }
  return outcomes;
}
