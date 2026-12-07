/**
 * Search request lifecycle, independent of React.
 *
 * - Device matches are computed synchronously by the screen while typing.
 * - Catalogue requests happen only on a deliberate submit, filter apply, retry or load more.
 * - Each submit gets a request id and aborts the previous request; a response is applied
 *   only when its id is still current, so an older query can never replace a newer one.
 * - A provider failure keeps device matches visible and is never reported as "no matches".
 */

import { classifyBarcodeQuery } from './searchBarcode';
import { matchLocalCandidates, mergeWithLocal } from './searchCandidates';
import { rankedCandidates } from './searchRanking';
import { sanitizeSearchQuery } from './searchText';
import type {
  BarcodeLookupOutcome,
  CatalogueOutcomeStatus,
  CatalogueSearchOutcome,
  CatalogueTagFilter,
  SearchCandidate,
} from './searchTypes';
import type { CatalogueQuery } from '../services/productSearchService';
import { catalogueTagFilters, type SearchFilters } from '../utils/searchFilterUtils';

export type SearchStatus =
  | 'idle'
  | 'too_short'
  | 'loading'
  | 'ok'
  | 'partial'
  | 'no_matches'
  | 'offline'
  | 'timeout'
  | 'rate_limited'
  | 'unavailable'
  | 'invalid_barcode'
  | 'unknown_barcode';

export type SearchMode = 'text' | 'barcode' | 'browse';

export interface SearchViewState {
  requestId: number;
  /** Sanitised query these results belong to ('' when browsing by filters). */
  query: string;
  mode: SearchMode | null;
  /** Catalogue tag filters these results were requested with. */
  tagKey: string;
  status: SearchStatus;
  results: SearchCandidate[];
  totalCount: number | null;
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreFailed: CatalogueOutcomeStatus | null;
  retryAfterMs: number | null;
  invalidReason: 'length' | 'checksum' | null;
  barcode: string | null;
  fromCache: boolean;
}

export interface SearchRequest {
  query: string;
  filters: SearchFilters;
  locals: SearchCandidate[];
}

export interface SearchControllerDeps {
  searchCatalogue: (q: CatalogueQuery, opts: { signal: AbortSignal }) => Promise<CatalogueSearchOutcome>;
  lookupBarcode: (barcode: string, opts: { signal: AbortSignal }) => Promise<BarcodeLookupOutcome>;
  peekCatalogue?: (q: CatalogueQuery) => CatalogueSearchOutcome | null;
  onChange: (state: SearchViewState) => void;
  pageSize: number;
}

export const MIN_REMOTE_QUERY_LENGTH = 2;

export function tagFilterKey(tags: CatalogueTagFilter[]): string {
  return tags
    .map((t) => `${t.tagType}=${t.tag}`)
    .sort()
    .join('&');
}

export const IDLE_SEARCH_STATE: SearchViewState = {
  requestId: 0,
  query: '',
  mode: null,
  tagKey: '',
  status: 'idle',
  results: [],
  totalCount: null,
  page: 0,
  hasMore: false,
  loadingMore: false,
  loadMoreFailed: null,
  retryAfterMs: null,
  invalidReason: null,
  barcode: null,
  fromCache: false,
};

const FAILURE_STATUSES: CatalogueOutcomeStatus[] = ['offline', 'timeout', 'rate_limited', 'unavailable'];

export function createSearchController(deps: SearchControllerDeps) {
  let state: SearchViewState = IDLE_SEARCH_STATE;
  let seq = 0;
  let abort: AbortController | null = null;
  let lastRequest: SearchRequest | null = null;
  let lastQuery: CatalogueQuery | null = null;

  const set = (next: SearchViewState) => {
    state = next;
    deps.onChange(state);
  };

  const begin = () => {
    abort?.abort();
    abort = new AbortController();
    seq += 1;
    return { id: seq, signal: abort.signal };
  };

  function applyCatalogueOutcome(id: number, query: string, mode: SearchMode, tagKey: string, outcome: CatalogueSearchOutcome, locals: SearchCandidate[]) {
    const localMatches = mode === 'text' ? matchLocalCandidates(query, locals) : [];
    const merged = mergeWithLocal(outcome.candidates, localMatches, locals);
    const results = mode === 'text' ? rankedCandidates(query, merged) : merged;
    let status: SearchStatus;
    if (FAILURE_STATUSES.includes(outcome.status)) status = outcome.status as SearchStatus;
    else if (outcome.status === 'partial') status = 'partial';
    else status = results.length ? 'ok' : 'no_matches';
    set({
      ...IDLE_SEARCH_STATE,
      requestId: id,
      query,
      mode,
      tagKey,
      status,
      results,
      totalCount: outcome.totalCount,
      page: outcome.page,
      hasMore: outcome.hasMore && !FAILURE_STATUSES.includes(outcome.status),
      retryAfterMs: outcome.retryAfterMs,
      fromCache: outcome.fromCache,
    });
  }

  async function submit(request: SearchRequest): Promise<void> {
    lastRequest = request;
    const query = sanitizeSearchQuery(request.query);
    const tags = catalogueTagFilters(request.filters);
    const tagKey = tagFilterKey(tags);
    const { id, signal } = begin();

    if (!query) {
      if (!tags.length) {
        lastQuery = null;
        set({ ...IDLE_SEARCH_STATE, requestId: id });
        return;
      }
      const q: CatalogueQuery = { mode: 'browse', query: '', tagFilters: tags, page: 1, pageSize: deps.pageSize };
      lastQuery = q;
      set({ ...IDLE_SEARCH_STATE, requestId: id, mode: 'browse', tagKey, status: 'loading' });
      const outcome = await deps.searchCatalogue(q, { signal });
      if (id !== seq || outcome.status === 'cancelled') return;
      applyCatalogueOutcome(id, '', 'browse', tagKey, outcome, request.locals);
      return;
    }

    const barcode = classifyBarcodeQuery(query, true);
    if (barcode.kind === 'invalid') {
      lastQuery = null;
      set({
        ...IDLE_SEARCH_STATE,
        requestId: id,
        query,
        mode: 'barcode',
        tagKey,
        status: 'invalid_barcode',
        invalidReason: barcode.reason,
        barcode: barcode.digits,
        results: matchLocalCandidates(query, request.locals),
      });
      return;
    }

    if (barcode.kind === 'valid') {
      lastQuery = null;
      const localMatches = matchLocalCandidates(query, request.locals);
      set({ ...IDLE_SEARCH_STATE, requestId: id, query, mode: 'barcode', tagKey, status: 'loading', barcode: barcode.digits, results: localMatches });
      const outcome = await deps.lookupBarcode(barcode.digits, { signal });
      if (id !== seq || outcome.status === 'cancelled') return;
      const results = outcome.candidate
        ? rankedCandidates(query, mergeWithLocal([outcome.candidate], localMatches, request.locals))
        : localMatches;
      const status: SearchStatus =
        outcome.status === 'found' ? 'ok' : outcome.status === 'unknown' ? 'unknown_barcode' : outcome.status;
      set({
        ...IDLE_SEARCH_STATE,
        requestId: id,
        query,
        mode: 'barcode',
        tagKey,
        status,
        barcode: barcode.digits,
        results,
        retryAfterMs: outcome.retryAfterMs,
      });
      return;
    }

    if (query.length < MIN_REMOTE_QUERY_LENGTH) {
      lastQuery = null;
      set({ ...IDLE_SEARCH_STATE, requestId: id, query, mode: 'text', tagKey, status: 'too_short', results: matchLocalCandidates(query, request.locals) });
      return;
    }

    const q: CatalogueQuery = { mode: 'text', query, tagFilters: tags, page: 1, pageSize: deps.pageSize };
    lastQuery = q;
    set({
      ...IDLE_SEARCH_STATE,
      requestId: id,
      query,
      mode: 'text',
      tagKey,
      status: 'loading',
      results: matchLocalCandidates(query, request.locals),
    });
    const outcome = await deps.searchCatalogue(q, { signal });
    if (id !== seq || outcome.status === 'cancelled') return;
    applyCatalogueOutcome(id, query, 'text', tagKey, outcome, request.locals);
  }

  /** Show a cached first page for this query without any request. Returns true when shown. */
  function showCached(request: SearchRequest): boolean {
    if (!deps.peekCatalogue) return false;
    const query = sanitizeSearchQuery(request.query);
    if (query.length < MIN_REMOTE_QUERY_LENGTH || classifyBarcodeQuery(query, false).kind !== 'text') return false;
    const tags = catalogueTagFilters(request.filters);
    const q: CatalogueQuery = { mode: 'text', query, tagFilters: tags, page: 1, pageSize: deps.pageSize };
    const cached = deps.peekCatalogue(q);
    if (!cached) return false;
    const { id } = begin();
    lastRequest = request;
    lastQuery = q;
    applyCatalogueOutcome(id, query, 'text', tagFilterKey(tags), cached, request.locals);
    return true;
  }

  async function loadMore(): Promise<void> {
    if (!lastQuery || !state.hasMore || state.loadingMore) return;
    const id = seq;
    const signal = abort?.signal ?? new AbortController().signal;
    const q: CatalogueQuery = { ...lastQuery, page: state.page + 1 };
    set({ ...state, loadingMore: true, loadMoreFailed: null });
    const outcome = await deps.searchCatalogue(q, { signal });
    if (id !== seq || outcome.status === 'cancelled') return;
    if (outcome.status !== 'ok' && outcome.status !== 'no_matches' && outcome.status !== 'partial') {
      set({ ...state, loadingMore: false, loadMoreFailed: outcome.status, retryAfterMs: outcome.retryAfterMs });
      return;
    }
    const known = new Set(state.results.map((c) => c.key));
    const fresh = outcome.candidates.filter((c) => !known.has(c.key));
    const ordered = state.mode === 'text' ? rankedCandidates(state.query, mergeWithLocal(fresh, [], lastRequest?.locals ?? [])) : mergeWithLocal(fresh, [], lastRequest?.locals ?? []);
    lastQuery = q;
    set({
      ...state,
      results: [...state.results, ...ordered],
      page: outcome.page,
      hasMore: outcome.hasMore && fresh.length > 0,
      loadingMore: false,
      loadMoreFailed: null,
    });
  }

  function retry(): Promise<void> {
    return lastRequest ? submit(lastRequest) : Promise.resolve();
  }

  function cancel(): void {
    abort?.abort();
    abort = null;
    seq += 1;
    lastRequest = null;
    lastQuery = null;
    set({ ...IDLE_SEARCH_STATE, requestId: seq });
  }

  return {
    submit,
    showCached,
    loadMore,
    retry,
    cancel,
    getState: () => state,
  };
}

export type SearchController = ReturnType<typeof createSearchController>;
