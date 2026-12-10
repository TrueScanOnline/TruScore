/**
 * NPF staging-only OFF image orchestration.
 *
 * Bytes come from the segregated NPF evidence store. Pre-existing selected
 * image URLs alone are never treated as proof that THIS evidence was published.
 */

import type { Pool } from 'pg';
import { isSyntheticIntakeBarcode } from '../truescan-src/productIntake/handoffParse';
import {
  getNpfEvidenceImages,
  verifyNpfEvidenceImage,
  type NpfEvidenceImage,
} from './npfEvidenceStore';
import {
  isNpfPublicOffWriteArmed,
  publicOrigin,
  type NpfOffDestination,
} from './npfOffIdentityTransport';

export type NpfOffImageOutcome = {
  evidenceId: string;
  sha256: string;
  imageField: string;
  status: 'confirmed' | 'rejected' | 'uncertain' | 'blocked' | 'manual_review';
  offImageId: string | null;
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

function extractOffImageId(responseText: string): string | null {
  try {
    const json = JSON.parse(responseText) as Record<string, unknown>;
    if (json.imgid != null) return String(json.imgid);
    if (json.image && typeof json.image === 'object') {
      const imgid = (json.image as Record<string, unknown>).imgid;
      if (imgid != null) return String(imgid);
    }
  } catch {
    // fall through to regex for older XML-ish responses
  }
  const match = responseText.match(/"imgid"\s*:\s*"?(\d+)"?/i) || responseText.match(/imgid[=:]\s*(\d+)/i);
  return match?.[1] || null;
}

function responseAccepted(responseText: string): boolean {
  return (
    responseText.includes('status ok') ||
    responseText.includes('"status":"status ok"') ||
    responseText.includes('"status":1') ||
    responseText.includes('status="ok"')
  );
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
      sha256: input.image.sha256,
      imageField,
      status: 'rejected',
      offImageId: null,
      reason: 'npf_off_image_evidence_invalid',
    };
  }

  const form = new FormData();
  form.set('code', input.barcode);
  form.set('imagefield', imageField);
  form.set('user_id', input.user);
  form.set('password', input.password);
  form.set('app_name', 'Rveel-NPF');
  form.set('app_version', '0.1');
  form.set('app_uuid', input.jobId);
  form.set(
    `imgupload_${imageField}`,
    new Blob([new Uint8Array(input.image.bytes)], { type: input.image.mimeType }),
    `${input.image.evidenceId}.${
      input.image.mimeType === 'image/png'
        ? 'png'
        : input.image.mimeType === 'image/webp'
          ? 'webp'
          : 'jpg'
    }`
  );

  let response: Response;
  let responseText = '';
  try {
    response = await input.fetchImpl(`${input.origin}/cgi/product_image_upload.pl`, {
      method: 'POST',
      headers: { 'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)' },
      body: form,
      redirect: 'error',
    });
    responseText = await response.text();
  } catch {
    return {
      evidenceId: input.image.evidenceId,
      sha256: input.image.sha256,
      imageField,
      status: 'uncertain',
      offImageId: null,
      reason: 'npf_off_image_network_uncertain',
    };
  }

  if (!response.ok) {
    if (response.status >= 500 || response.status === 429) {
      return {
        evidenceId: input.image.evidenceId,
        sha256: input.image.sha256,
        imageField,
        status: 'uncertain',
        offImageId: null,
        reason: `npf_off_image_http_${response.status}`,
      };
    }
    return {
      evidenceId: input.image.evidenceId,
      sha256: input.image.sha256,
      imageField,
      status: 'rejected',
      offImageId: null,
      reason: `npf_off_image_http_${response.status}`,
    };
  }

  const offImageId = extractOffImageId(responseText);
  if (!responseAccepted(responseText) || !offImageId) {
    // A selected front URL may already exist from another contributor.
    // Without imgid for THIS upload, do not confirm.
    return {
      evidenceId: input.image.evidenceId,
      sha256: input.image.sha256,
      imageField,
      status: 'manual_review',
      offImageId: null,
      reason: 'npf_off_image_imgid_unproven',
    };
  }

  return {
    evidenceId: input.image.evidenceId,
    sha256: input.image.sha256,
    imageField,
    status: 'confirmed',
    offImageId,
    reason: null,
  };
}

export async function publishNpfEvidenceImages(input: {
  pool: Pool;
  receiptId: string;
  barcode: string;
  jobId: string;
  destination?: NpfOffDestination;
  /** Only re-attempt unresolved evidence ids when provided. */
  onlyEvidenceIds?: string[];
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffImageOutcome[]> {
  const env = input.env ?? process.env;
  const destination = input.destination ?? 'blocked';
  let origin: string | null = null;
  let user = '';
  let password = '';
  if (destination === 'staging' && env.NPF_OFF_STAGING_WRITE_ENABLED === '1') {
    origin = stagingOrigin(env);
    user = env.NPF_OFF_STAGING_USER_ID?.trim() || '';
    password = env.NPF_OFF_STAGING_PASSWORD?.trim() || '';
  } else if (destination === 'public' && isNpfPublicOffWriteArmed(env, input.barcode)) {
    origin = publicOrigin(env);
    user = env.NPF_OFF_PUBLIC_USER_ID?.trim() || env.OFF_LIVE_WRITE_USER_ID?.trim() || '';
    password =
      env.NPF_OFF_PUBLIC_PASSWORD?.trim() || env.OFF_LIVE_WRITE_PASSWORD?.trim() || '';
  }
  if (!origin || !user || !password || isSyntheticIntakeBarcode(input.barcode)) {
    return [
      {
        evidenceId: '',
        sha256: '',
        imageField: '',
        status: 'blocked',
        offImageId: null,
        reason: 'npf_off_image_destination_blocked',
      },
    ];
  }
  const images = await getNpfEvidenceImages(input.pool, input.receiptId);
  const selected = input.onlyEvidenceIds?.length
    ? images.filter(image => input.onlyEvidenceIds!.includes(image.evidenceId))
    : images;
  const fetchImpl = input.fetchImpl ?? fetch;
  const outcomes: NpfOffImageOutcome[] = [];
  for (const image of selected) {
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
