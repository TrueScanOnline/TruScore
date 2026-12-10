/**
 * Segregated NPF OFF identity transport.
 *
 * Instruction 003/004: staging/mocked only. Public World OFF writes blocked.
 * Same-job authorship is proven from Rveel durable intent confirmation +
 * read-back field match — never from a fabricated OFF custom field.
 */

import { isSyntheticIntakeBarcode } from '../truescan-src/productIntake/handoffParse';

export type NpfOffDestination = 'staging' | 'public' | 'blocked';
/** Compile-time default: public World OFF writes stay blocked until runtime gates flip. */
export const NPF_PUBLIC_OFF_WRITES_BLOCKED = true as const;

/** Narrow public-write arming: all must be true, plus exact barcode allowlist match. */
export function isNpfPublicOffWriteArmed(
  env: NodeJS.ProcessEnv = process.env,
  barcode?: string
): boolean {
  if (env.OFF_LIVE_WRITE_EXECUTE !== '1') return false;
  if (env.NPF_PUBLIC_OFF_WRITES !== '1') return false;
  if (env.NPF_PUBLIC_OFF_CONSENT !== '1') return false;
  const single = env.NPF_PUBLIC_OFF_ALLOW_BARCODE?.trim() || '';
  const list = (env.RVEEL_PRODUCT_INTAKE_OFF_LIVE_BARCODES || '')
    .split(',')
    .map(row => row.trim())
    .filter(row => /^\d{8,14}$/.test(row));
  if (/^\d{8,14}$/.test(single) && !list.includes(single)) list.push(single);
  if (list.length === 0) return false;
  if (barcode && !list.includes(barcode)) return false;
  return true;
}

function publicOffCredentials(env: NodeJS.ProcessEnv): { user: string; password: string } {
  // Reuse established EA live-write credentials; optional NPF-specific override.
  const user =
    env.NPF_OFF_PUBLIC_USER_ID?.trim() || env.OFF_LIVE_WRITE_USER_ID?.trim() || '';
  const password =
    env.NPF_OFF_PUBLIC_PASSWORD?.trim() || env.OFF_LIVE_WRITE_PASSWORD?.trim() || '';
  return { user, password };
}

export function publicOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.NPF_OFF_PUBLIC_ORIGIN?.trim() || 'https://world.openfoodfacts.org';
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      (host !== 'openfoodfacts.org' && !host.endsWith('.openfoodfacts.org'))
    ) {
      return null;
    }
    // Hard containment: never allow .net (staging) here.
    if (host.endsWith('.openfoodfacts.net') || host === 'openfoodfacts.net') return null;
    return url.origin;
  } catch {
    return null;
  }
}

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
  /** OFF last_editor / editors_tags when present — informational only. */
  attributedEditor: string | null;
  /** OFF last_modified_t when present — informational only. */
  lastModified: number | null;
  /** HTTP/technical failure distinct from authoritative not_found. */
  retrievalFailed: boolean;
};

export type NpfOffIdentityClassification = 'A' | 'B' | 'C' | 'D';

export function stagingOrigin(env: NodeJS.ProcessEnv = process.env): string | null {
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

function stagingReadHeaders(env: NodeJS.ProcessEnv): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)',
  };
  // Staging docs require HTTP basic off:off for indexing protection.
  headers.Authorization = `Basic ${Buffer.from('off:off').toString('base64')}`;
  const user = env.NPF_OFF_STAGING_USER_ID?.trim();
  if (user) headers['X-Rveel-NPF-App'] = 'Rveel-NPF';
  return headers;
}

/**
 * Class A requires Rveel-side proof that THIS job previously confirmed the write.
 * Field equality alone is never A (may be independent pre-existing data = B).
 */
export function classifyNpfOffIdentityOutcome(input: {
  intent: Pick<NpfOffIdentityIntent, 'jobId' | 'productName' | 'brands'>;
  readback: NpfOffIdentityReadback;
  /** Rveel durable confirmation that this job already reconciled successfully. */
  rveelConfirmedSameJob?: boolean;
}): NpfOffIdentityClassification {
  if (input.readback.retrievalFailed) return 'D';
  if (!input.readback.available) return 'D';
  const nameMatches = safeText(input.readback.productName) === safeText(input.intent.productName);
  const brandMatches = safeText(input.readback.brands) === safeText(input.intent.brands);
  if (!nameMatches || !brandMatches) return 'C';
  if (input.rveelConfirmedSameJob === true) return 'A';
  return 'B';
}

export async function writeNpfOffIdentity(
  input: NpfOffIdentityIntent & {
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  }
): Promise<
  | { ok: true; status: 'accepted_unverified'; httpStatus: number; responseNote: string }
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

  const form = new URLSearchParams();
  form.set('code', input.barcode);
  form.set('user_id', user);
  form.set('password', password);
  form.set('product_name', input.productName.trim());
  if (safeText(input.brands)) form.set('brands', input.brands!.trim());
  form.set('app_name', 'Rveel-NPF');
  form.set('app_version', '0.1');
  form.set('app_uuid', input.jobId);

  try {
    const response = await (input.fetchImpl ?? fetch)(`${origin}/cgi/product_jqm2.pl`, {
      method: 'POST',
      headers: {
        ...stagingReadHeaders(env),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      redirect: 'error',
    });
    const responseText = await response.text().catch(() => '');
    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) {
        return { ok: false, status: 'uncertain', reason: `npf_off_identity_http_${response.status}` };
      }
      return { ok: false, status: 'rejected', reason: `npf_off_identity_http_${response.status}` };
    }
    return {
      ok: true,
      status: 'accepted_unverified',
      httpStatus: response.status,
      responseNote: responseText.slice(0, 500),
    };
  } catch {
    return { ok: false, status: 'uncertain', reason: 'npf_off_identity_network_uncertain' };
  }
}

/**
 * Narrowly gated public World OFF identity write.
 * Requires explicit runtime arming + exact barcode allowlist.
 * Does not run unless founder confirmation env is set; default remains blocked.
 */
export async function writeNpfOffPublicIdentity(
  input: NpfOffIdentityIntent & {
    env?: NodeJS.ProcessEnv;
    fetchImpl?: typeof fetch;
  }
): Promise<
  | { ok: true; status: 'accepted_unverified'; httpStatus: number; responseNote: string }
  | { ok: false; status: 'blocked' | 'rejected' | 'uncertain'; reason: string }
> {
  const env = input.env ?? process.env;
  if (input.destination !== 'public' || !isNpfPublicOffWriteArmed(env, input.barcode)) {
    return { ok: false, status: 'blocked', reason: 'npf_off_public_destination_blocked' };
  }
  if (isSyntheticIntakeBarcode(input.barcode)) {
    return { ok: false, status: 'blocked', reason: 'npf_off_identity_synthetic_blocked' };
  }
  if (!/^\d{8,14}$/.test(input.barcode) || !input.jobId || !safeText(input.productName)) {
    return { ok: false, status: 'rejected', reason: 'npf_off_identity_invalid' };
  }
  const origin = publicOrigin(env);
  const { user, password } = publicOffCredentials(env);
  if (!origin || !user || !password) {
    return { ok: false, status: 'blocked', reason: 'npf_off_public_unconfigured' };
  }

  const form = new URLSearchParams();
  form.set('code', input.barcode);
  form.set('user_id', user);
  form.set('password', password);
  form.set('product_name', input.productName.trim());
  if (safeText(input.brands)) form.set('brands', input.brands!.trim());
  form.set('app_name', 'Rveel-NPF');
  form.set('app_version', '0.1');
  form.set('app_uuid', input.jobId);

  try {
    const response = await (input.fetchImpl ?? fetch)(`${origin}/cgi/product_jqm2.pl`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)',
      },
      body: form.toString(),
      redirect: 'error',
    });
    const responseText = await response.text().catch(() => '');
    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) {
        return { ok: false, status: 'uncertain', reason: `npf_off_public_http_${response.status}` };
      }
      return { ok: false, status: 'rejected', reason: `npf_off_public_http_${response.status}` };
    }
    return {
      ok: true,
      status: 'accepted_unverified',
      httpStatus: response.status,
      responseNote: responseText.slice(0, 500),
    };
  } catch {
    return { ok: false, status: 'uncertain', reason: 'npf_off_public_network_uncertain' };
  }
}

export async function readBackNpfOffPublicIdentity(input: {
  barcode: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffIdentityReadback> {
  const env = input.env ?? process.env;
  const origin = publicOrigin(env);
  if (!origin || !/^\d{8,14}$/.test(input.barcode)) {
    return {
      available: false,
      productName: null,
      brands: null,
      attributedEditor: null,
      lastModified: null,
      retrievalFailed: true,
    };
  }
  try {
    const requestUrl = `${origin}/api/v2/product/${encodeURIComponent(input.barcode)}.json?fields=product_name,brands,last_editor,last_modified_t,editors_tags`;
    const response = await (input.fetchImpl ?? fetch)(requestUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'Rveel-NPF/0.1 (npf@rveel.app)' },
      redirect: 'follow',
    });
    const finalUrl = typeof response.url === 'string' && response.url ? response.url : requestUrl;
    const finalHost = new URL(finalUrl).hostname.toLowerCase();
    if (!finalHost.endsWith('.openfoodfacts.org') && finalHost !== 'openfoodfacts.org') {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: true,
      };
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (response.status === 404 || body?.status === 0 || body?.status === '0') {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: false,
      };
    }
    if (!response.ok || !body) {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: true,
      };
    }
    const product =
      body.product && typeof body.product === 'object'
        ? (body.product as Record<string, unknown>)
        : null;
    if (!product) {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: false,
      };
    }
    return {
      available: true,
      productName: safeText(product.product_name),
      brands: safeText(product.brands),
      attributedEditor: safeText(product.last_editor),
      lastModified:
        typeof product.last_modified_t === 'number' ? product.last_modified_t : null,
      retrievalFailed: false,
    };
  } catch {
    return {
      available: false,
      productName: null,
      brands: null,
      attributedEditor: null,
      lastModified: null,
      retrievalFailed: true,
    };
  }
}

export async function readBackNpfOffIdentity(input: {
  barcode: string;
  destination?: NpfOffDestination;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
}): Promise<NpfOffIdentityReadback> {
  const destination = input.destination ?? 'blocked';
  const env = input.env ?? process.env;
  if (destination === 'public') {
    return readBackNpfOffPublicIdentity({
      barcode: input.barcode,
      env,
      fetchImpl: input.fetchImpl,
    });
  }
  const origin = stagingOrigin(env);
  if (destination !== 'staging' || !origin || !/^\d{8,14}$/.test(input.barcode)) {
    return {
      available: false,
      productName: null,
      brands: null,
      attributedEditor: null,
      lastModified: null,
      retrievalFailed: true,
    };
  }
  try {
    const requestUrl = `${origin}/api/v2/product/${encodeURIComponent(input.barcode)}.json?fields=product_name,brands,last_editor,last_modified_t,editors_tags`;
    const response = await (input.fetchImpl ?? fetch)(requestUrl, {
      method: 'GET',
      headers: stagingReadHeaders(env),
      redirect: 'follow',
    });
    // Destination containment: final URL must remain on allowed staging hosts.
    const finalUrl = typeof response.url === 'string' && response.url ? response.url : requestUrl;
    const finalHost = new URL(finalUrl).hostname.toLowerCase();
    if (!finalHost.endsWith('.openfoodfacts.net') && finalHost !== 'openfoodfacts.net') {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: true,
      };
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    // OFF v2 often returns HTTP 404 + status:0 for absence. That is authoritative
    // not_found, not a retrieval failure.
    if (
      response.status === 404 ||
      body?.status === 0 ||
      body?.status === '0'
    ) {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: false,
      };
    }
    if (!response.ok || !body) {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: true,
      };
    }
    const product =
      body.product && typeof body.product === 'object'
        ? (body.product as Record<string, unknown>)
        : null;
    if (!product) {
      return {
        available: false,
        productName: null,
        brands: null,
        attributedEditor: null,
        lastModified: null,
        retrievalFailed: false,
      };
    }
    return {
      available: true,
      productName: safeText(product.product_name),
      brands: safeText(product.brands),
      attributedEditor: safeText(product.last_editor),
      lastModified:
        typeof product.last_modified_t === 'number' ? product.last_modified_t : null,
      retrievalFailed: false,
    };
  } catch {
    return {
      available: false,
      productName: null,
      brands: null,
      attributedEditor: null,
      lastModified: null,
      retrievalFailed: true,
    };
  }
}
