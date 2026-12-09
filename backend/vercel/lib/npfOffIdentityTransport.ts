/**
 * Segregated NPF OFF identity transport.
 *
 * Instruction 003 permits staging/mocked transport only. Public World OFF
 * writes are unconditionally blocked in this implementation.
 */

import { isSyntheticIntakeBarcode } from '../truescan-src/productIntake/handoffParse';

export type NpfOffDestination = 'staging' | 'blocked';
export const NPF_PUBLIC_OFF_WRITES_BLOCKED = true as const;

export type NpfOffIdentityIntent = {
  jobId: string;
  barcode: string;
  productName: string;
  brands: string | null;
  destination?: NpfOffDestination;
};

export type NpfOffIdentityReadback = {
  available: boolean;
  productName: string | null;
  brands: string | null;
  observedLineageJobId: string | null;
};

export type NpfOffIdentityClassification = 'A' | 'B' | 'C' | 'D';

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

function safeText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function classifyNpfOffIdentityOutcome(input: {
  intent: Pick<NpfOffIdentityIntent, 'jobId' | 'productName' | 'brands'>;
  readback: NpfOffIdentityReadback;
}): NpfOffIdentityClassification {
  if (!input.readback.available) return 'D';
  const nameMatches = safeText(input.readback.productName) === safeText(input.intent.productName);
  const brandMatches = safeText(input.readback.brands) === safeText(input.intent.brands);
  if (!nameMatches || !brandMatches) return 'C';
  // Equality without matching lineage may be pre-existing data. It is never A.
  return input.readback.observedLineageJobId === input.intent.jobId ? 'A' : 'B';
}

export async function writeNpfOffIdentity(
  input: NpfOffIdentityIntent & {
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  }
): Promise<
  | { ok: true; status: 'accepted_unverified'; httpStatus: number }
  | { ok: false; status: 'blocked' | 'rejected' | 'uncertain'; reason: string }
> {
  const destination = input.destination ?? 'blocked';
  const env = input.env ?? process.env;
  if (
    destination !== 'staging' ||
    env.NPF_OFF_STAGING_WRITE_ENABLED !== '1' ||
    NPF_PUBLIC_OFF_WRITES_BLOCKED !== true
  ) {
    return { ok: false, status: 'blocked', reason: 'npf_off_identity_destination_blocked' };
  }
  if (isSyntheticIntakeBarcode(input.barcode)) {
    return { ok: false, status: 'blocked', reason: 'npf_off_identity_synthetic_blocked' };
  }
  if (!/^\d{8,14}$/.test(input.barcode) || !input.jobId || !safeText(input.productName)) {
    return { ok: false, status: 'rejected', reason: 'npf_off_identity_invalid' };
  }
  const origin = stagingOrigin(env);
  const user = env.NPF_OFF_STAGING_USER_ID?.trim() || '';
  const password = env.NPF_OFF_STAGING_PASSWORD?.trim() || '';
  if (!origin || !user || !password) {
    return { ok: false, status: 'blocked', reason: 'npf_off_identity_staging_unconfigured' };
  }

  // Product data is intentionally restricted to product_name and brands.
  const form = new URLSearchParams();
  form.set('code', input.barcode);
  form.set('user_id', user);
  form.set('password', password);
  form.set('product_name', input.productName.trim());
  if (safeText(input.brands)) form.set('brands', input.brands!.trim());

  try {
    const response = await (input.fetchImpl ?? fetch)(`${origin}/cgi/product_jqm2.pl`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Rveel-NPF/0 (staging)',
        'X-Rveel-NPF-Job': input.jobId,
      },
      body: form.toString(),
    });
    if (!response.ok) {
      return { ok: false, status: 'rejected', reason: `npf_off_identity_http_${response.status}` };
    }
    // Transport acceptance is never publication proof; caller must GET read-back.
    return { ok: true, status: 'accepted_unverified', httpStatus: response.status };
  } catch {
    return { ok: false, status: 'uncertain', reason: 'npf_off_identity_network_uncertain' };
  }
}

export async function readBackNpfOffIdentity(input: {
  barcode: string;
  destination?: NpfOffDestination;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffIdentityReadback> {
  const destination = input.destination ?? 'blocked';
  const origin = stagingOrigin(input.env ?? process.env);
  if (destination !== 'staging' || !origin || !/^\d{8,14}$/.test(input.barcode)) {
    return { available: false, productName: null, brands: null, observedLineageJobId: null };
  }
  try {
    const response = await (input.fetchImpl ?? fetch)(
      `${origin}/api/v2/product/${encodeURIComponent(input.barcode)}.json?fields=product_name,brands,rveel_npf_lineage_job_id`,
      { method: 'GET', headers: { 'User-Agent': 'Rveel-NPF/0 (staging readback)' } }
    );
    if (!response.ok) {
      return { available: false, productName: null, brands: null, observedLineageJobId: null };
    }
    const body = (await response.json()) as Record<string, unknown>;
    const product =
      body.product && typeof body.product === 'object'
        ? (body.product as Record<string, unknown>)
        : null;
    if (!product) {
      return { available: false, productName: null, brands: null, observedLineageJobId: null };
    }
    return {
      available: true,
      productName: safeText(product.product_name),
      brands: safeText(product.brands),
      observedLineageJobId: safeText(product.rveel_npf_lineage_job_id),
    };
  } catch {
    return { available: false, productName: null, brands: null, observedLineageJobId: null };
  }
}
