/**
 * Product catalogue retrieval for Search (AMBER: external-source interaction).
 *
 * Read-only. Returns lightweight catalogue previews; it never scores, publishes or
 * writes evidence. Opening a result goes through the existing Result route.
 *
 * Food journey providers:
 *   - Open Food Facts (enabled). Free text: /cgi/search.pl (accepts tag filters).
 *     Structured browsing: /api/v2/search (tags only, no free text).
 *     Exact barcode: /api/v2/product/{code}.json (404 + status 0 = unknown product).
 *   - USDA FoodData Central branded foods (disabled). Its key would have to ship in the
 *     client bundle as EXPO_PUBLIC_*, so Search does not call it until a protected
 *     server-side proxy exists.
 * Open Beauty / Pet Food / Products Facts and UPCitemdb are non-food catalogues and are
 * never queried for the food journey.
 *
 * Open Food Facts asks clients to stay under 10 search requests per minute; the client
 * throttle keeps Search below that and reports `rate_limited` instead of sending more.
 */

import { offProductReadHost } from './offReadTarget';
import { toWorldOffLookupBarcode } from '../utils/barcodeNormalization';
import { canonicalBarcodeKey, isOpenableBarcode } from '../search/searchBarcode';
import { cleanText, dedupeCandidates, safeImageUrl } from '../search/searchCandidates';
import type {
  BarcodeLookupOutcome,
  CatalogueAttributes,
  CatalogueOutcomeStatus,
  CatalogueSearchOutcome,
  CatalogueTagFilter,
  ProviderReport,
  ProviderStatus,
  SearchCandidate,
} from '../search/searchTypes';

export const SEARCH_PAGE_SIZE = 24;
export const SEARCH_MAX_PAGES = 10;
export const SEARCH_TIMEOUT_MS = 12000;
export const SEARCH_RETRY_DELAY_MS = 900;
export const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const SEARCH_CACHE_MAX_ENTRIES = 40;
const USER_AGENT = 'Rveel/1.0 (Search; +https://rveel.app)';

const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_en',
  'generic_name',
  'brands',
  'image_front_small_url',
  'image_small_url',
  'image_front_url',
  'countries_tags',
  'labels_tags',
  'allergens_tags',
  'nova_group',
  'nutriscore_grade',
  'product_type',
].join(',');

// ---------------------------------------------------------------------------
// Transport, throttle and cache
// ---------------------------------------------------------------------------

export interface SearchTransport {
  fetch: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{
    ok: boolean;
    status: number;
    headers?: { get(name: string): string | null };
    json(): Promise<unknown>;
  }>;
  now: () => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  isOffline: () => Promise<boolean>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

export const defaultSearchTransport: SearchTransport = {
  fetch: (url, init) => fetch(url, init) as ReturnType<SearchTransport['fetch']>,
  now: () => Date.now(),
  sleep: defaultSleep,
  isOffline: async () => false,
};

/** Sliding-window request budget with an optional cool-down after a provider 429. */
export class RequestThrottle {
  private stamps: number[] = [];
  private coolDownUntil = 0;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  /** Milliseconds until a request may be sent, or 0 when allowed now. */
  waitMs(now: number): number {
    this.stamps = this.stamps.filter((t) => now - t < this.windowMs);
    if (now < this.coolDownUntil) return this.coolDownUntil - now;
    if (this.stamps.length < this.maxRequests) return 0;
    return this.windowMs - (now - this.stamps[0]);
  }

  record(now: number): void {
    this.stamps.push(now);
  }

  coolDown(now: number, ms: number): void {
    this.coolDownUntil = Math.max(this.coolDownUntil, now + ms);
  }

  reset(): void {
    this.stamps = [];
    this.coolDownUntil = 0;
  }
}

export const offSearchThrottle = new RequestThrottle(8, 60_000);
export const offProductThrottle = new RequestThrottle(40, 60_000);

class TtlCache<T> {
  private entries = new Map<string, { at: number; value: T }>();

  get(key: string, now: number): T | null {
    const hit = this.entries.get(key);
    if (!hit) return null;
    if (now - hit.at > SEARCH_CACHE_TTL_MS) {
      this.entries.delete(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit.value;
  }

  set(key: string, value: T, now: number): void {
    this.entries.delete(key);
    this.entries.set(key, { at: now, value });
    while (this.entries.size > SEARCH_CACHE_MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

const searchCache = new TtlCache<CatalogueSearchOutcome>();
const lookupCache = new TtlCache<BarcodeLookupOutcome>();

/** Test hook: clears caches and throttles. */
export function resetProductSearchState(): void {
  searchCache.clear();
  lookupCache.clear();
  offSearchThrottle.reset();
  offProductThrottle.reset();
}

type HttpResult =
  | { kind: 'ok'; json: unknown }
  | { kind: 'not_found'; json: unknown }
  | { kind: 'failed'; status: Exclude<ProviderStatus, 'ok' | 'no_matches' | 'disabled'>; retryAfterMs: number | null };

function retryAfterFrom(headers: { get(name: string): string | null } | undefined): number | null {
  const raw = headers?.get?.('retry-after');
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, 120_000) : null;
}

/**
 * GET JSON with a bounded timeout, one retry for transient failures (5xx, dropped
 * connection) and no retry for 429 or timeouts. Cancellation is reported as such.
 */
export async function requestCatalogueJson(
  url: string,
  options: { signal?: AbortSignal; transport: SearchTransport; throttle: RequestThrottle; retries?: number; timeoutMs?: number }
): Promise<HttpResult> {
  const { signal, transport, throttle } = options;
  const retries = options.retries ?? 1;
  const timeoutMs = options.timeoutMs ?? SEARCH_TIMEOUT_MS;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) return { kind: 'failed', status: 'cancelled', retryAfterMs: null };
    const wait = throttle.waitMs(transport.now());
    if (wait > 0) return { kind: 'failed', status: 'rate_limited', retryAfterMs: wait };
    throttle.record(transport.now());

    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    signal?.addEventListener?.('abort', onAbort);
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const res = await transport.fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });
      if (res.status === 429) {
        const retryAfterMs = retryAfterFrom(res.headers) ?? 30_000;
        throttle.coolDown(transport.now(), retryAfterMs);
        return { kind: 'failed', status: 'rate_limited', retryAfterMs };
      }
      if (res.status === 404) {
        let json: unknown = null;
        try {
          json = await res.json();
        } catch {
          json = null;
        }
        return { kind: 'not_found', json };
      }
      if (res.status >= 500) {
        if (attempt < retries) {
          await transport.sleep(SEARCH_RETRY_DELAY_MS * (attempt + 1), signal);
          continue;
        }
        return { kind: 'failed', status: 'unavailable', retryAfterMs: null };
      }
      if (!res.ok) return { kind: 'failed', status: 'unavailable', retryAfterMs: null };
      try {
        return { kind: 'ok', json: await res.json() };
      } catch {
        return { kind: 'failed', status: 'unavailable', retryAfterMs: null };
      }
    } catch {
      if (signal?.aborted) return { kind: 'failed', status: 'cancelled', retryAfterMs: null };
      if (timedOut) return { kind: 'failed', status: 'timeout', retryAfterMs: null };
      if (await transport.isOffline()) return { kind: 'failed', status: 'offline', retryAfterMs: null };
      if (attempt < retries) {
        await transport.sleep(SEARCH_RETRY_DELAY_MS * (attempt + 1), signal);
        continue;
      }
      return { kind: 'failed', status: 'unavailable', retryAfterMs: null };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    }
  }
  return { kind: 'failed', status: 'unavailable', retryAfterMs: null };
}

// ---------------------------------------------------------------------------
// Open Food Facts mapping
// ---------------------------------------------------------------------------

function tagList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.length > 0).map((v) => v.toLowerCase());
}

function firstBrand(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  return cleanText(text.split(',')[0]);
}

function novaGroup(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 4 ? n : null;
}

function nutriscoreGrade(value: unknown): string | null {
  return typeof value === 'string' && /^[a-e]$/i.test(value.trim()) ? value.trim().toLowerCase() : null;
}

/** Map one Open Food Facts product to a candidate, or null when it cannot be opened or is not food. */
export function offProductToCandidate(raw: unknown): SearchCandidate | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const code = typeof p.code === 'number' ? String(p.code) : typeof p.code === 'string' ? p.code.trim() : '';
  if (!isOpenableBarcode(code)) return null;
  const productType = typeof p.product_type === 'string' ? p.product_type.toLowerCase() : null;
  if (productType && productType !== 'food') return null;

  const catalogue: CatalogueAttributes = {
    countriesTags: tagList(p.countries_tags),
    labelsTags: tagList(p.labels_tags),
    allergensTags: Array.isArray(p.allergens_tags) ? tagList(p.allergens_tags) : null,
    novaGroup: novaGroup(p.nova_group),
    nutriscoreGrade: nutriscoreGrade(p.nutriscore_grade),
    productType,
  };

  return {
    key: canonicalBarcodeKey(code),
    barcode: code,
    name: cleanText(p.product_name) ?? cleanText(p.product_name_en) ?? cleanText(p.generic_name),
    brand: firstBrand(p.brands),
    imageUrl: safeImageUrl(p.image_front_small_url) ?? safeImageUrl(p.image_small_url) ?? safeImageUrl(p.image_front_url),
    source: 'openfoodfacts',
    inHistory: false,
    historyTimestamp: null,
    isFavourite: false,
    catalogue,
    publishedScore: null,
  };
}

function parseSearchPage(json: unknown): { products: SearchCandidate[]; count: number | null } | null {
  if (!json || typeof json !== 'object') return null;
  const body = json as Record<string, unknown>;
  if (!Array.isArray(body.products)) return null;
  const countNum = typeof body.count === 'string' ? Number(body.count) : body.count;
  const count = typeof countNum === 'number' && Number.isFinite(countNum) && countNum >= 0 ? countNum : null;
  const products = body.products.map(offProductToCandidate).filter((c): c is SearchCandidate => c !== null);
  return { products, count };
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

export interface CatalogueQuery {
  /** `text` = free-text query; `browse` = structured tag filters only. */
  mode: 'text' | 'browse';
  query: string;
  tagFilters: CatalogueTagFilter[];
  page: number;
  pageSize: number;
}

export interface ProviderResult {
  status: ProviderStatus;
  candidates: SearchCandidate[];
  totalCount: number | null;
  retryAfterMs: number | null;
}

export interface CatalogueProvider {
  id: string;
  journey: 'food' | 'non_food';
  availability(): { available: true } | { available: false; reason: string };
  search(query: CatalogueQuery, ctx: { signal?: AbortSignal; transport: SearchTransport }): Promise<ProviderResult>;
}

export function buildOffSearchUrl(q: CatalogueQuery, host = offProductReadHost(process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV)): string {
  const params = new URLSearchParams();
  if (q.mode === 'text') {
    params.set('action', 'process');
    params.set('search_terms', q.query);
    params.set('search_simple', '1');
    params.set('json', '1');
    q.tagFilters.forEach((f, i) => {
      params.set(`tagtype_${i}`, f.tagType);
      params.set(`tag_contains_${i}`, 'contains');
      params.set(`tag_${i}`, f.tag);
    });
  } else {
    const byType = new Map<string, string[]>();
    q.tagFilters.forEach((f) => byType.set(f.tagType, [...(byType.get(f.tagType) ?? []), f.tag]));
    if (byType.has('countries')) params.set('countries_tags', byType.get('countries')!.join(','));
    if (byType.has('labels')) params.set('labels_tags', byType.get('labels')!.join(','));
    if (byType.has('nutrition_grades')) params.set('nutrition_grades_tags', byType.get('nutrition_grades')!.join(','));
    params.set('sort_by', 'unique_scans_n');
  }
  params.set('page', String(q.page));
  params.set('page_size', String(q.pageSize));
  params.set('fields', OFF_FIELDS);
  const path = q.mode === 'text' ? '/cgi/search.pl' : '/api/v2/search';
  return `https://${host}${path}?${params.toString()}`;
}

export const openFoodFactsProvider: CatalogueProvider = {
  id: 'openfoodfacts',
  journey: 'food',
  availability: () => ({ available: true }),
  async search(q, ctx) {
    const res = await requestCatalogueJson(buildOffSearchUrl(q), {
      signal: ctx.signal,
      transport: ctx.transport,
      throttle: offSearchThrottle,
    });
    if (res.kind === 'failed') return { status: res.status, candidates: [], totalCount: null, retryAfterMs: res.retryAfterMs };
    if (res.kind === 'not_found') return { status: 'unavailable', candidates: [], totalCount: null, retryAfterMs: null };
    const page = parseSearchPage(res.json);
    if (!page) return { status: 'unavailable', candidates: [], totalCount: null, retryAfterMs: null };
    return {
      status: page.products.length ? 'ok' : 'no_matches',
      candidates: page.products,
      totalCount: page.count,
      retryAfterMs: null,
    };
  },
};

/** USDA branded foods: disabled until a protected proxy holds the key (no EXPO_PUBLIC key in Search). */
export const usdaBrandedProvider: CatalogueProvider = {
  id: 'usda_branded',
  journey: 'food',
  availability: () => ({ available: false, reason: 'requires_server_side_key' }),
  async search() {
    return { status: 'disabled', candidates: [], totalCount: null, retryAfterMs: null };
  },
};

function nonFoodProvider(id: string): CatalogueProvider {
  return {
    id,
    journey: 'non_food',
    availability: () => ({ available: false, reason: 'not_food_catalogue' }),
    async search() {
      return { status: 'disabled', candidates: [], totalCount: null, retryAfterMs: null };
    },
  };
}

/** Registry. Only `journey: 'food'` providers that are available run for Search. */
export const CATALOGUE_PROVIDERS: CatalogueProvider[] = [
  openFoodFactsProvider,
  usdaBrandedProvider,
  nonFoodProvider('openbeautyfacts'),
  nonFoodProvider('openpetfoodfacts'),
  nonFoodProvider('openproductsfacts'),
  nonFoodProvider('upcitemdb'),
];

// ---------------------------------------------------------------------------
// Aggregated food catalogue search
// ---------------------------------------------------------------------------

const FAILURE_PRIORITY: CatalogueOutcomeStatus[] = ['offline', 'rate_limited', 'timeout', 'unavailable'];

function searchCacheKey(q: CatalogueQuery): string {
  const tags = q.tagFilters
    .map((f) => `${f.tagType}=${f.tag}`)
    .sort()
    .join('&');
  return `${q.mode}|${q.query.toLowerCase()}|${tags}|${q.page}|${q.pageSize}`;
}

/** Cached page-1 outcome for a query, without any network request. */
export function peekCachedCatalogueSearch(q: CatalogueQuery, transport: SearchTransport = defaultSearchTransport): CatalogueSearchOutcome | null {
  const hit = searchCache.get(searchCacheKey(q), transport.now());
  return hit ? { ...hit, fromCache: true } : null;
}

export async function searchFoodCatalogue(
  q: CatalogueQuery,
  options: { signal?: AbortSignal; transport?: SearchTransport; providers?: CatalogueProvider[] } = {}
): Promise<CatalogueSearchOutcome> {
  const transport = options.transport ?? defaultSearchTransport;
  const registry = options.providers ?? CATALOGUE_PROVIDERS;
  const base = { page: q.page, pageSize: q.pageSize, fromCache: false };

  const cached = searchCache.get(searchCacheKey(q), transport.now());
  if (cached) return { ...cached, fromCache: true };

  const food = registry.filter((p) => p.journey === 'food');
  const active = food.filter((p) => p.availability().available);
  const disabledReports: ProviderReport[] = food
    .filter((p) => !p.availability().available)
    .map((p) => ({ id: p.id, status: 'disabled', count: 0, totalCount: null }));

  if (!active.length) {
    return { ...base, status: 'unavailable', candidates: [], providers: disabledReports, totalCount: null, hasMore: false, retryAfterMs: null };
  }

  if (await transport.isOffline()) {
    return {
      ...base,
      status: 'offline',
      candidates: [],
      providers: [...active.map((p) => ({ id: p.id, status: 'offline' as const, count: 0, totalCount: null })), ...disabledReports],
      totalCount: null,
      hasMore: false,
      retryAfterMs: null,
    };
  }

  const results = await Promise.all(
    active.map(async (p) => {
      try {
        return { provider: p, result: await p.search(q, { signal: options.signal, transport }) };
      } catch {
        return { provider: p, result: { status: 'unavailable', candidates: [], totalCount: null, retryAfterMs: null } as ProviderResult };
      }
    })
  );

  const reports: ProviderReport[] = results.map(({ provider, result }) => ({
    id: provider.id,
    status: result.status,
    count: result.candidates.length,
    totalCount: result.totalCount,
  }));

  if (options.signal?.aborted || results.some((r) => r.result.status === 'cancelled')) {
    return { ...base, status: 'cancelled', candidates: [], providers: reports, totalCount: null, hasMore: false, retryAfterMs: null };
  }

  const succeeded = results.filter((r) => r.result.status === 'ok' || r.result.status === 'no_matches');
  const failed = results.filter((r) => !(r.result.status === 'ok' || r.result.status === 'no_matches'));
  const candidates = dedupeCandidates(succeeded.flatMap((r) => r.result.candidates));
  const retryAfterMs = failed.reduce<number | null>((max, r) => {
    const v = r.result.retryAfterMs;
    return v === null ? max : Math.max(max ?? 0, v);
  }, null);

  let status: CatalogueOutcomeStatus;
  if (!succeeded.length) {
    status = FAILURE_PRIORITY.find((s) => failed.some((r) => r.result.status === s)) ?? 'unavailable';
  } else if (failed.length) {
    status = 'partial';
  } else {
    status = candidates.length ? 'ok' : 'no_matches';
  }

  const contributing = succeeded.filter((r) => r.result.status === 'ok');
  const totalCount = succeeded.length === 1 && !failed.length ? succeeded[0].result.totalCount : null;
  const hasMore =
    q.page < SEARCH_MAX_PAGES &&
    contributing.some((r) => r.result.totalCount !== null && q.page * q.pageSize < r.result.totalCount);

  const outcome: CatalogueSearchOutcome = {
    ...base,
    status,
    candidates,
    providers: [...reports, ...disabledReports],
    totalCount,
    hasMore,
    retryAfterMs,
  };
  if (status === 'ok' || status === 'no_matches') searchCache.set(searchCacheKey(q), outcome, transport.now());
  return outcome;
}

// ---------------------------------------------------------------------------
// Exact barcode lookup (catalogue preview only; the Result route does the assessment)
// ---------------------------------------------------------------------------

export async function lookupCatalogueBarcode(
  barcode: string,
  options: { signal?: AbortSignal; transport?: SearchTransport } = {}
): Promise<BarcodeLookupOutcome> {
  const transport = options.transport ?? defaultSearchTransport;
  const exact = toWorldOffLookupBarcode(barcode);
  const cached = lookupCache.get(exact, transport.now());
  if (cached) return cached;

  if (await transport.isOffline()) return { status: 'offline', candidate: null, retryAfterMs: null };

  const host = offProductReadHost(process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV);
  const url = `https://${host}/api/v2/product/${encodeURIComponent(exact)}.json?fields=${OFF_FIELDS}`;
  const res = await requestCatalogueJson(url, { signal: options.signal, transport, throttle: offProductThrottle });

  if (res.kind === 'failed') {
    return { status: res.status, candidate: null, retryAfterMs: res.retryAfterMs };
  }
  const body = (res.json && typeof res.json === 'object' ? res.json : {}) as Record<string, unknown>;
  const found = res.kind === 'ok' && (body.status === 1 || body.status === '1') && !!body.product && typeof body.product === 'object';
  const candidate = found ? offProductToCandidate({ ...(body.product as object), code: exact }) : null;
  const outcome: BarcodeLookupOutcome = candidate
    ? { status: 'found', candidate, retryAfterMs: null }
    : { status: 'unknown', candidate: null, retryAfterMs: null };
  lookupCache.set(exact, outcome, transport.now());
  return outcome;
}
