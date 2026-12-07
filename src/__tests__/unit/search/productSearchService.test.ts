import fs from 'fs';
import path from 'path';
import {
  CATALOGUE_PROVIDERS,
  SEARCH_MAX_PAGES,
  SEARCH_PAGE_SIZE,
  buildOffSearchUrl,
  lookupCatalogueBarcode,
  peekCachedCatalogueSearch,
  requestCatalogueJson,
  resetProductSearchState,
  searchFoodCatalogue,
  offSearchThrottle,
  usdaBrandedProvider,
  type CatalogueProvider,
  type CatalogueQuery,
  type SearchTransport,
} from '../../../services/productSearchService';

type Reply = { status: number; body?: unknown; headers?: Record<string, string>; throwJson?: boolean };

function reply({ status, body, headers = {}, throwJson }: Reply) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    json: async () => {
      if (throwJson) throw new SyntaxError('bad json');
      return body;
    },
  };
}

let clock = 1_000_000;

function makeTransport(handler: (url: string, signal: AbortSignal) => Promise<ReturnType<typeof reply>>, offline = false) {
  const transport: SearchTransport & { fetch: jest.Mock; sleep: jest.Mock } = {
    fetch: jest.fn((url: string, init: { signal: AbortSignal }) => handler(url, init.signal)),
    now: () => clock,
    sleep: jest.fn(async () => undefined),
    isOffline: jest.fn(async () => offline),
  };
  return transport;
}

function offProduct(code: string, name: string, extra: Record<string, unknown> = {}) {
  return { code, product_name: name, brands: 'Brand', product_type: 'food', countries_tags: ['en:new-zealand'], ...extra };
}

const textQuery = (query: string, page = 1): CatalogueQuery => ({ mode: 'text', query, tagFilters: [], page, pageSize: SEARCH_PAGE_SIZE });

beforeEach(() => {
  resetProductSearchState();
  clock += 10 * 60 * 1000 + 1;
});

describe('provider registry', () => {
  it('runs Open Food Facts only; USDA and non-food catalogues are not queried', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { count: 1, products: [offProduct('9414732208565', 'Jam')] } }));
    const out = await searchFoodCatalogue(textQuery('jam'), { transport });
    expect(transport.fetch).toHaveBeenCalledTimes(1);
    expect(transport.fetch.mock.calls[0][0]).toContain('/cgi/search.pl');
    expect(out.providers.find((p) => p.id === 'usda_branded')?.status).toBe('disabled');
    expect(out.providers.map((p) => p.id)).not.toEqual(expect.arrayContaining(['openbeautyfacts']));
    const nonFood = CATALOGUE_PROVIDERS.filter((p) => p.journey === 'non_food').map((p) => p.id);
    expect(nonFood).toEqual(expect.arrayContaining(['openbeautyfacts', 'openpetfoodfacts', 'openproductsfacts', 'upcitemdb']));
    expect(nonFood.every((id) => !CATALOGUE_PROVIDERS.find((p) => p.id === id)!.availability().available)).toBe(true);
  });

  it('keeps USDA disabled and never reads a client-bundled key', () => {
    expect(usdaBrandedProvider.availability()).toEqual({ available: false, reason: 'requires_server_side_key' });
    const source = fs.readFileSync(path.join(__dirname, '../../../services/productSearchService.ts'), 'utf8');
    expect(source).not.toMatch(/EXPO_PUBLIC_USDA/);
    expect(source).not.toMatch(/usdaFoodDataService/);
  });

  it('requests the full page size from Open Food Facts rather than dividing it across providers', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { count: 0, products: [] } }));
    await searchFoodCatalogue(textQuery('pesto'), { transport });
    const url = new URL(transport.fetch.mock.calls[0][0]);
    expect(url.searchParams.get('page_size')).toBe(String(SEARCH_PAGE_SIZE));
  });
});

describe('request URLs', () => {
  it('sends free text with source-side tag filters to the text endpoint', () => {
    const url = new URL(
      buildOffSearchUrl(
        { mode: 'text', query: 'sour cream', tagFilters: [{ tagType: 'countries', tag: 'en:new-zealand' }, { tagType: 'labels', tag: 'en:no-milk' }], page: 2, pageSize: 24 },
        'world.openfoodfacts.org'
      )
    );
    expect(url.pathname).toBe('/cgi/search.pl');
    expect(url.searchParams.get('search_terms')).toBe('sour cream');
    expect(url.searchParams.get('tagtype_0')).toBe('countries');
    expect(url.searchParams.get('tag_0')).toBe('en:new-zealand');
    expect(url.searchParams.get('tagtype_1')).toBe('labels');
    expect(url.searchParams.get('tag_1')).toBe('en:no-milk');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('fields')).toContain('product_type');
  });

  it('browses structured tags without free text on the v2 endpoint', () => {
    const url = new URL(
      buildOffSearchUrl({ mode: 'browse', query: '', tagFilters: [{ tagType: 'nutrition_grades', tag: 'a' }], page: 1, pageSize: 24 }, 'world.openfoodfacts.org')
    );
    expect(url.pathname).toBe('/api/v2/search');
    expect(url.searchParams.get('nutrition_grades_tags')).toBe('a');
    expect(url.searchParams.has('search_terms')).toBe(false);
  });
});

describe('structured outcomes', () => {
  it('distinguishes no matches from a failed provider', async () => {
    const empty = makeTransport(async () => reply({ status: 200, body: { count: 0, products: [] } }));
    expect((await searchFoodCatalogue(textQuery('qzxv'), { transport: empty })).status).toBe('no_matches');

    const down = makeTransport(async () => reply({ status: 503 }));
    const failed = await searchFoodCatalogue(textQuery('pesto'), { transport: down });
    expect(failed.status).toBe('unavailable');
    expect(failed.status).not.toBe('no_matches');
  });

  it('reports offline without sending a request', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { products: [] } }), true);
    const out = await searchFoodCatalogue(textQuery('pesto'), { transport });
    expect(out.status).toBe('offline');
    expect(transport.fetch).not.toHaveBeenCalled();
  });

  it('reports partial when one food provider fails and another succeeds', async () => {
    const ok: CatalogueProvider = {
      id: 'a',
      journey: 'food',
      availability: () => ({ available: true }),
      search: async () => ({ status: 'ok', candidates: [], totalCount: 3, retryAfterMs: null }),
    };
    const broken: CatalogueProvider = { ...ok, id: 'b', search: async () => ({ status: 'timeout', candidates: [], totalCount: null, retryAfterMs: null }) };
    const out = await searchFoodCatalogue(textQuery('x'), { transport: makeTransport(async () => reply({ status: 200 })), providers: [ok, broken] });
    expect(out.status).toBe('partial');
    expect(out.totalCount).toBeNull();
  });

  it('treats malformed JSON and unexpected shapes as unavailable, not as no matches', async () => {
    const badJson = makeTransport(async () => reply({ status: 200, throwJson: true }));
    expect((await searchFoodCatalogue(textQuery('a1'), { transport: badJson })).status).toBe('unavailable');
    resetProductSearchState();
    const badShape = makeTransport(async () => reply({ status: 200, body: { products: 'nope' } }));
    expect((await searchFoodCatalogue(textQuery('a2'), { transport: badShape })).status).toBe('unavailable');
  });

  it('drops malformed and non-food rows but keeps valid food rows', async () => {
    const transport = makeTransport(async () =>
      reply({
        status: 200,
        body: {
          count: '3',
          products: [null, { code: 'x' }, offProduct('9414732208565', 'Jam'), offProduct('9414732209517', 'Shampoo', { product_type: 'beauty' })],
        },
      })
    );
    const out = await searchFoodCatalogue(textQuery('jam'), { transport });
    expect(out.candidates.map((c) => c.barcode)).toEqual(['9414732208565']);
    expect(out.totalCount).toBe(3);
  });
});

describe('rate limits, retry and timeout', () => {
  it('honours a 429 with Retry-After and then refuses further requests during the cool-down', async () => {
    const transport = makeTransport(async () => reply({ status: 429, headers: { 'retry-after': '20' } }));
    const first = await searchFoodCatalogue(textQuery('pesto'), { transport });
    expect(first.status).toBe('rate_limited');
    expect(first.retryAfterMs).toBe(20_000);
    const second = await searchFoodCatalogue(textQuery('hummus'), { transport });
    expect(second.status).toBe('rate_limited');
    expect(transport.fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps within the Open Food Facts search budget without sending the extra request', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { count: 0, products: [] } }));
    for (let i = 0; i < 8; i++) {
      await searchFoodCatalogue(textQuery(`query ${i}`), { transport });
    }
    const blocked = await searchFoodCatalogue(textQuery('query 9'), { transport });
    expect(blocked.status).toBe('rate_limited');
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(transport.fetch).toHaveBeenCalledTimes(8);
    clock += 61_000;
    expect(offSearchThrottle.waitMs(clock)).toBe(0);
  });

  it('retries a 503 once with backoff and succeeds', async () => {
    let calls = 0;
    const transport = makeTransport(async () => {
      calls += 1;
      return calls === 1 ? reply({ status: 503 }) : reply({ status: 200, body: { count: 1, products: [offProduct('9414732208565', 'Jam')] } });
    });
    const out = await searchFoodCatalogue(textQuery('jam'), { transport });
    expect(out.status).toBe('ok');
    expect(transport.fetch).toHaveBeenCalledTimes(2);
    expect(transport.sleep).toHaveBeenCalledTimes(1);
  });

  it('stops after a bounded number of attempts', async () => {
    const transport = makeTransport(async () => reply({ status: 502 }));
    const out = await searchFoodCatalogue(textQuery('jam'), { transport });
    expect(out.status).toBe('unavailable');
    expect(transport.fetch).toHaveBeenCalledTimes(2);
  });

  it('times out a slow provider', async () => {
    const transport = makeTransport(
      (_url, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    const res = await requestCatalogueJson('https://example.test/x', { transport, throttle: offSearchThrottle, timeoutMs: 20 });
    expect(res).toEqual({ kind: 'failed', status: 'timeout', retryAfterMs: null });
  });

  it('reports cancellation when the caller aborts', async () => {
    const controller = new AbortController();
    const transport = makeTransport(
      (_url, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    const pending = searchFoodCatalogue(textQuery('pesto'), { transport, signal: controller.signal });
    controller.abort();
    expect((await pending).status).toBe('cancelled');
  });
});

describe('pagination and cache', () => {
  it('reports more pages from the source count and stops at the page cap', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { count: 1000, products: [offProduct('9414732208565', 'Jam')] } }));
    expect((await searchFoodCatalogue(textQuery('jam', 1), { transport })).hasMore).toBe(true);
    expect((await searchFoodCatalogue(textQuery('jam', SEARCH_MAX_PAGES), { transport })).hasMore).toBe(false);
  });

  it('serves a repeated query from memory and exposes it for instant display', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { count: 1, products: [offProduct('9414732208565', 'Jam')] } }));
    await searchFoodCatalogue(textQuery('jam'), { transport });
    const again = await searchFoodCatalogue(textQuery('jam'), { transport });
    expect(again.fromCache).toBe(true);
    expect(transport.fetch).toHaveBeenCalledTimes(1);
    expect(peekCachedCatalogueSearch(textQuery('jam'), transport)?.candidates).toHaveLength(1);
    expect(peekCachedCatalogueSearch(textQuery('other'), transport)).toBeNull();
  });

  it('does not cache failures', async () => {
    let calls = 0;
    const transport = makeTransport(async () => {
      calls += 1;
      return calls <= 2 ? reply({ status: 503 }) : reply({ status: 200, body: { count: 0, products: [] } });
    });
    expect((await searchFoodCatalogue(textQuery('jam'), { transport })).status).toBe('unavailable');
    expect((await searchFoodCatalogue(textQuery('jam'), { transport })).status).toBe('no_matches');
  });
});

describe('exact barcode lookup', () => {
  it('looks up the exact digits, preserving leading zeros', async () => {
    const transport = makeTransport(async () => reply({ status: 200, body: { status: 1, product: { product_name: 'Cola', product_type: 'food' } } }));
    const out = await lookupCatalogueBarcode('0049000028911', { transport });
    expect(transport.fetch.mock.calls[0][0]).toContain('/api/v2/product/0049000028911.json');
    expect(out.status).toBe('found');
    expect(out.candidate?.barcode).toBe('0049000028911');
  });

  it('reports an unknown product separately from a failure', async () => {
    const unknown = makeTransport(async () => reply({ status: 404, body: { status: 0, status_verbose: 'product not found' } }));
    expect((await lookupCatalogueBarcode('9429999999996', { transport: unknown })).status).toBe('unknown');
    const down = makeTransport(async () => reply({ status: 500 }));
    expect((await lookupCatalogueBarcode('9414732208565', { transport: down })).status).toBe('unavailable');
  });

  it('reports offline without a request', async () => {
    const transport = makeTransport(async () => reply({ status: 200 }), true);
    expect((await lookupCatalogueBarcode('9414732208565', { transport })).status).toBe('offline');
    expect(transport.fetch).not.toHaveBeenCalled();
  });
});
