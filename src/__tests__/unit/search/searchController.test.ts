import { createSearchController, type SearchViewState } from '../../../search/searchController';
import { canonicalBarcodeKey } from '../../../search/searchBarcode';
import { buildLocalCandidates } from '../../../search/searchCandidates';
import { DEFAULT_SEARCH_FILTERS, type SearchFilters } from '../../../utils/searchFilterUtils';
import type { BarcodeLookupOutcome, CatalogueOutcomeStatus, CatalogueSearchOutcome, SearchCandidate } from '../../../search/searchTypes';
import type { CatalogueQuery } from '../../../services/productSearchService';

function cand(barcode: string, name: string): SearchCandidate {
  return {
    key: canonicalBarcodeKey(barcode),
    barcode,
    name,
    brand: null,
    imageUrl: null,
    source: 'openfoodfacts',
    inHistory: false,
    historyTimestamp: null,
    isFavourite: false,
    catalogue: null,
    publishedScore: null,
  };
}

function outcome(status: CatalogueOutcomeStatus, candidates: SearchCandidate[], extra: Partial<CatalogueSearchOutcome> = {}): CatalogueSearchOutcome {
  return { status, candidates, providers: [], totalCount: null, page: 1, pageSize: 24, hasMore: false, retryAfterMs: null, fromCache: false, ...extra };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const filters: SearchFilters = { ...DEFAULT_SEARCH_FILTERS, labels: [] };
const locals = buildLocalCandidates([{ barcode: '9414732208565', productName: "Barker's THREE BERRY jam", timestamp: 1 }] as never, []);

function setup(overrides: { search?: jest.Mock; lookup?: jest.Mock; peek?: jest.Mock } = {}) {
  const states: SearchViewState[] = [];
  const search = overrides.search ?? jest.fn(async () => outcome('no_matches', []));
  const lookup = overrides.lookup ?? jest.fn(async (): Promise<BarcodeLookupOutcome> => ({ status: 'unknown', candidate: null, retryAfterMs: null }));
  const controller = createSearchController({
    searchCatalogue: search,
    lookupBarcode: lookup,
    peekCatalogue: overrides.peek,
    onChange: (s) => states.push(s),
    pageSize: 24,
  });
  return { controller, search, lookup, states };
}

describe('request lifecycle', () => {
  it('never lets an older response replace a newer query', async () => {
    const first = deferred<CatalogueSearchOutcome>();
    const second = deferred<CatalogueSearchOutcome>();
    const signals: AbortSignal[] = [];
    const search = jest.fn((_q: CatalogueQuery, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return signals.length === 1 ? first.promise : second.promise;
    });
    const { controller } = setup({ search });

    const p1 = controller.submit({ query: 'pesto', filters, locals });
    const p2 = controller.submit({ query: 'pasta', filters, locals });
    expect(signals[0].aborted).toBe(true);

    second.resolve(outcome('ok', [cand('9400000000001', 'Pasta')]));
    await p2;
    first.resolve(outcome('ok', [cand('9400000000002', 'Pesto')]));
    await p1;

    const state = controller.getState();
    expect(state.query).toBe('pasta');
    expect(state.results.map((c) => c.name)).toEqual(['Pasta']);
  });

  it('cancel aborts in-flight work and returns to idle', async () => {
    const pending = deferred<CatalogueSearchOutcome>();
    let seen: AbortSignal | null = null;
    const search = jest.fn((_q: CatalogueQuery, { signal }: { signal: AbortSignal }) => {
      seen = signal;
      return pending.promise;
    });
    const { controller } = setup({ search });
    const p = controller.submit({ query: 'pesto', filters, locals });
    controller.cancel();
    expect(seen!.aborted).toBe(true);
    pending.resolve(outcome('ok', [cand('9400000000002', 'Pesto')]));
    await p;
    expect(controller.getState().status).toBe('idle');
    expect(controller.getState().results).toEqual([]);
  });

  it('sends one request per submit and none for short text', async () => {
    const { controller, search } = setup();
    await controller.submit({ query: 'p', filters, locals });
    expect(search).not.toHaveBeenCalled();
    expect(controller.getState().status).toBe('too_short');
    await controller.submit({ query: 'pesto', filters, locals });
    expect(search).toHaveBeenCalledTimes(1);
  });

  it('retry repeats the last request', async () => {
    const search = jest
      .fn()
      .mockResolvedValueOnce(outcome('timeout', []))
      .mockResolvedValueOnce(outcome('ok', [cand('9400000000002', 'Pesto')]));
    const { controller } = setup({ search });
    await controller.submit({ query: 'pesto', filters, locals });
    expect(controller.getState().status).toBe('timeout');
    await controller.retry();
    expect(controller.getState().status).toBe('ok');
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('shows a cached page without a request', () => {
    const peek = jest.fn(() => outcome('ok', [cand('9400000000002', 'Pesto')], { fromCache: true }));
    const { controller, search } = setup({ peek });
    expect(controller.showCached({ query: 'pesto', filters, locals })).toBe(true);
    expect(search).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({ status: 'ok', fromCache: true, query: 'pesto' });
  });
});

describe('failures versus no matches', () => {
  it.each(['offline', 'timeout', 'rate_limited', 'unavailable'] as const)('%s is reported as a failure and keeps device matches', async (status) => {
    const { controller } = setup({ search: jest.fn(async () => outcome(status, [], { retryAfterMs: status === 'rate_limited' ? 30000 : null })) });
    await controller.submit({ query: 'barker', filters, locals });
    const state = controller.getState();
    expect(state.status).toBe(status);
    expect(state.status).not.toBe('no_matches');
    expect(state.results.map((c) => c.barcode)).toEqual(['9414732208565']);
    expect(state.hasMore).toBe(false);
  });

  it('only reports no matches when the catalogue answered with nothing and nothing local matches', async () => {
    const { controller } = setup({ search: jest.fn(async () => outcome('no_matches', [])) });
    await controller.submit({ query: 'qzxvplomb', filters, locals });
    expect(controller.getState().status).toBe('no_matches');
  });

  it('partial keeps the results that did arrive', async () => {
    const { controller } = setup({ search: jest.fn(async () => outcome('partial', [cand('9400000000002', 'Pesto')])) });
    await controller.submit({ query: 'pesto', filters, locals });
    expect(controller.getState()).toMatchObject({ status: 'partial' });
    expect(controller.getState().results).toHaveLength(1);
  });
});

describe('barcode queries', () => {
  it('rejects a bad check digit locally without any request', async () => {
    const { controller, search, lookup } = setup();
    await controller.submit({ query: '9429999999995', filters, locals });
    expect(controller.getState()).toMatchObject({ status: 'invalid_barcode', invalidReason: 'checksum' });
    expect(search).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('looks up a valid barcode exactly and reports an unknown product', async () => {
    const { controller, lookup, search } = setup();
    await controller.submit({ query: '9429999999996', filters, locals });
    expect(lookup).toHaveBeenCalledWith('9429999999996', expect.anything());
    expect(search).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({ status: 'unknown_barcode', barcode: '9429999999996' });
  });

  it('shows the found product first for its exact barcode', async () => {
    const lookup = jest.fn(async (): Promise<BarcodeLookupOutcome> => ({ status: 'found', candidate: cand('9417606000470', 'Fresh Basil Pesto'), retryAfterMs: null }));
    const { controller } = setup({ lookup });
    await controller.submit({ query: '9417606000470', filters, locals });
    expect(controller.getState().results[0]).toMatchObject({ barcode: '9417606000470', name: 'Fresh Basil Pesto' });
    expect(controller.getState().status).toBe('ok');
  });
});

describe('browse and load more', () => {
  it('browses by catalogue filters when there is no text', async () => {
    const { controller, search } = setup({ search: jest.fn(async () => outcome('ok', [cand('9400000000002', 'Oat milk')])) });
    await controller.submit({ query: '', filters: { ...filters, market: 'new-zealand' }, locals });
    expect(search.mock.calls[0][0]).toMatchObject({ mode: 'browse', tagFilters: [{ tagType: 'countries', tag: 'en:new-zealand' }] });
    expect(controller.getState()).toMatchObject({ mode: 'browse', status: 'ok' });
  });

  it('appends only new products and stops when a page adds nothing', async () => {
    const search = jest
      .fn()
      .mockResolvedValueOnce(outcome('ok', [cand('9400000000001', 'Pesto one'), cand('9400000000002', 'Pesto two')], { hasMore: true, totalCount: 100 }))
      .mockResolvedValueOnce(outcome('ok', [cand('9400000000002', 'Pesto two'), cand('9400000000003', 'Pesto three')], { page: 2, hasMore: true }))
      .mockResolvedValueOnce(outcome('ok', [cand('9400000000003', 'Pesto three')], { page: 3, hasMore: true }));
    const { controller } = setup({ search });
    await controller.submit({ query: 'pesto', filters, locals });
    await controller.loadMore();
    expect(controller.getState().results.map((c) => c.barcode)).toEqual(['9400000000001', '9400000000002', '9400000000003']);
    expect(search.mock.calls[1][0]).toMatchObject({ page: 2 });
    await controller.loadMore();
    expect(controller.getState().results).toHaveLength(3);
    expect(controller.getState().hasMore).toBe(false);
  });

  it('keeps loaded results when loading more fails', async () => {
    const search = jest
      .fn()
      .mockResolvedValueOnce(outcome('ok', [cand('9400000000001', 'Pesto one')], { hasMore: true }))
      .mockResolvedValueOnce(outcome('rate_limited', [], { retryAfterMs: 30000 }));
    const { controller } = setup({ search });
    await controller.submit({ query: 'pesto', filters, locals });
    await controller.loadMore();
    expect(controller.getState()).toMatchObject({ status: 'ok', loadMoreFailed: 'rate_limited', loadingMore: false });
    expect(controller.getState().results).toHaveLength(1);
  });
});
