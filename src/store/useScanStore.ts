import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ScanHistoryItem {
  barcode: string;
  timestamp: number;
  productName: string | null;
}

interface ScanStore {
  recentScans: ScanHistoryItem[];
  currentBarcode: string | null;
  /** True once stored history has been read (or the read has failed). */
  historyLoaded: boolean;
  addScan: (scan: ScanHistoryItem) => Promise<void>;
  removeLegacyProvisionalScan: (barcode: string) => Promise<void>;
  /** Removes one row: a barcode removes every row with that exact barcode; a row object removes only that row. */
  removeHistoryItem: (target: string | ScanHistoryItem) => Promise<void>;
  clearHistory: () => Promise<void>;
  initializeStore: () => Promise<void>;
}

const STORAGE_KEY = '@truescan_history';
const MAX_HISTORY_ITEMS = 100;

/**
 * Every history operation runs in order and computes from the state left by the one before,
 * so a slow write can never put back a row that a later remove or clear took out.
 */
let queue: Promise<void> = Promise.resolve();
let hydrated = false;

function enqueue(op: () => Promise<void>): Promise<void> {
  const run = queue.then(op);
  queue = run.catch(() => undefined);
  return run;
}

/** Stored rows that are objects. Anything else cannot be shown or opened. */
function readStoredRows(stored: string | null): ScanHistoryItem[] | null {
  if (!stored) return null;
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      console.warn('Stored scan history is not a list; leaving it unread');
      return null;
    }
    return parsed.filter((row): row is ScanHistoryItem => typeof row === 'object' && row !== null);
  } catch (error) {
    console.error('Failed to parse scan history:', error);
    return null;
  }
}

export const useScanStore = create<ScanStore>((set, get) => {
  /**
   * Reads stored history before the first change, so a change made before app start-up
   * finishes loading cannot overwrite what is stored. Rows already in memory stay first.
   */
  const hydrate = async (force: boolean) => {
    if (hydrated && !force) return;
    let stored: ScanHistoryItem[] | null = null;
    try {
      stored = readStoredRows(await AsyncStorage.getItem(STORAGE_KEY));
    } catch (error) {
      console.error('Failed to load scan history:', error);
    }
    hydrated = true;
    if (stored) {
      const memory = get().recentScans;
      const inMemory = new Set(memory.map((s) => s.barcode));
      set({ recentScans: [...memory, ...stored.filter((s) => !inMemory.has(s.barcode))] });
    }
    set({ historyLoaded: true });
  };

  const persist = async (rows: ScanHistoryItem[], failure: string) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch (error) {
      console.error(failure, error);
    }
  };

  return {
    recentScans: [],
    currentBarcode: null,
    historyLoaded: false,

    addScan: (scan) =>
      enqueue(async () => {
        await hydrate(false);
        const current = get().recentScans;
        // Remove duplicate if exists
        const filtered = current.filter((s) => s.barcode !== scan.barcode);
        // Add new scan at the beginning
        const updated = [scan, ...filtered].slice(0, MAX_HISTORY_ITEMS);
        set({ recentScans: updated });
        await persist(updated, 'Failed to save scan history:');
      }),

    removeLegacyProvisionalScan: (barcode) =>
      enqueue(async () => {
        await hydrate(false);
        const current = get().recentScans;
        const updated = current.filter((s) => !(s.barcode === barcode && s.productName === null));
        if (updated.length === current.length) {
          return;
        }
        set({ recentScans: updated });
        await persist(updated, 'Failed to remove legacy provisional scan from history:');
      }),

    removeHistoryItem: (target) =>
      enqueue(async () => {
        await hydrate(false);
        const current = get().recentScans;
        const updated =
          typeof target === 'string' ? current.filter((s) => s.barcode !== target) : current.filter((s) => s !== target);
        if (updated.length === current.length) {
          return;
        }
        set({ recentScans: updated });
        await persist(updated, 'Failed to remove item from scan history:');
      }),

    clearHistory: () =>
      enqueue(async () => {
        await hydrate(false);
        set({ recentScans: [] });
        try {
          await AsyncStorage.removeItem(STORAGE_KEY);
        } catch (error) {
          console.error('Failed to clear scan history:', error);
        }
      }),

    initializeStore: () => enqueue(() => hydrate(true)),
  };
});
