import { useCallback, useEffect, useRef, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import {
  defaultSearchTransport,
  lookupCatalogueBarcode,
  peekCachedCatalogueSearch,
  searchFoodCatalogue,
  SEARCH_PAGE_SIZE,
  SEARCH_TIMEOUT_MS,
  type SearchTransport,
} from '../services/productSearchService';
import { createSearchController, IDLE_SEARCH_STATE, type SearchRequest, type SearchViewState } from './searchController';

async function isDeviceOffline(): Promise<boolean> {
  try {
    const net = await NetInfo.fetch();
    return net.isConnected === false || net.isInternetReachable === false;
  } catch {
    return false;
  }
}

/**
 * Development-only provider fixture for UAT of failure states (`slow`, `fail`, `ratelimit`).
 * Read only in __DEV__ builds; release builds always use the real transport.
 */
function providerFixture(): string | null {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return null;
  const value = process.env.EXPO_PUBLIC_SEARCH_PROVIDER_FIXTURE;
  return value === 'slow' || value === 'fail' || value === 'ratelimit' ? value : null;
}

function appTransport(): SearchTransport {
  const fixture = providerFixture();
  const base: SearchTransport = { ...defaultSearchTransport, isOffline: isDeviceOffline };
  if (!fixture) return base;
  return {
    ...base,
    fetch: async (url, init) => {
      if (fixture === 'slow') {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, SEARCH_TIMEOUT_MS + 3000);
          init.signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('aborted'));
          });
        });
        return base.fetch(url, init);
      }
      const status = fixture === 'ratelimit' ? 429 : 503;
      return { ok: false, status, headers: { get: () => (status === 429 ? '20' : null) }, json: async () => ({}) };
    },
  };
}

export function useProductSearch() {
  const [state, setState] = useState<SearchViewState>(IDLE_SEARCH_STATE);
  const controllerRef = useRef<ReturnType<typeof createSearchController> | null>(null);

  if (!controllerRef.current) {
    const transport = appTransport();
    controllerRef.current = createSearchController({
      searchCatalogue: (q, opts) => searchFoodCatalogue(q, { signal: opts.signal, transport }),
      lookupBarcode: (barcode, opts) => lookupCatalogueBarcode(barcode, { signal: opts.signal, transport }),
      peekCatalogue: (q) => peekCachedCatalogueSearch(q, transport),
      onChange: setState,
      pageSize: SEARCH_PAGE_SIZE,
    });
  }

  useEffect(() => () => controllerRef.current?.cancel(), []);

  const submit = useCallback((request: SearchRequest) => controllerRef.current!.submit(request), []);
  const showCached = useCallback((request: SearchRequest) => controllerRef.current!.showCached(request), []);
  const loadMore = useCallback(() => controllerRef.current!.loadMore(), []);
  const retry = useCallback(() => controllerRef.current!.retry(), []);
  const cancel = useCallback(() => controllerRef.current!.cancel(), []);

  return { state, submit, showCached, loadMore, retry, cancel };
}
