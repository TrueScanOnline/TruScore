/**
 * HISTORY-02 / HISTORY-03: stored History contract, focused removal, clearing,
 * persistence across restart and ordering of overlapping writes.
 */
import fs from 'fs';
import path from 'path';

type Store = typeof import('../../../store/useScanStore');
type Storage = {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
  clear: jest.Mock;
  multiRemove: jest.Mock;
};

const KEY = '@truescan_history';
const disk = new Map<string, string>();
/** Each write can be held back so later operations overlap with it. */
let writeDelays: number[] = [];

function wireStorage(storage: Storage) {
  storage.getItem.mockImplementation(async (k: string) => (disk.has(k) ? disk.get(k)! : null));
  storage.setItem.mockImplementation(async (k: string, v: string) => {
    const delay = writeDelays.shift() ?? 0;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    disk.set(k, v);
  });
  storage.removeItem.mockImplementation(async (k: string) => {
    disk.delete(k);
  });
}

/** A fresh app launch: new module state, same device storage. */
function launch(): { store: Store['useScanStore']; storage: Storage } {
  let loaded!: { store: Store['useScanStore']; storage: Storage };
  jest.isolateModules(() => {
    const storage = require('@react-native-async-storage/async-storage') as Storage;
    wireStorage(storage);
    loaded = { store: (require('../../../store/useScanStore') as Store).useScanStore, storage };
  });
  return loaded;
}

const stored = () => (disk.has(KEY) ? JSON.parse(disk.get(KEY)!) : null);
const row = (barcode: string, timestamp: number, productName: string | null = `Product ${barcode}`) => ({
  barcode,
  timestamp,
  productName,
});

const PROTECTED = {
  '@truescan_favorites': JSON.stringify([{ barcode: '9414732208565', productName: 'Jam', trustScore: 60, addedAt: 1 }]),
  '@rveel_evidence_contributor_credential_v1': 'credential-v1',
  '@rveel_evidence_contributor_credential_v2:production:https://truscoreapi.vercel.app': 'credential-v2',
  '@rveel_evidence_outbox_v1': JSON.stringify([{ id: 'outbox-1' }]),
  '@rveel_share_representation_records_v1': JSON.stringify([{ id: 'share-1' }]),
  '@truescan_product_cache': JSON.stringify({ '9414732208565': {} }),
};

beforeEach(() => {
  disk.clear();
  writeDelays = [];
  for (const [k, v] of Object.entries(PROTECTED)) disk.set(k, v);
});

describe('History storage contract (unchanged)', () => {
  it('reads and writes the original key and { barcode, timestamp, productName } rows', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 5, 'Pesto'), row('9300617064879', 4, null)]));
    const { store } = launch();
    await store.getState().initializeStore();
    expect(store.getState().recentScans).toEqual([row('9417606000470', 5, 'Pesto'), row('9300617064879', 4, null)]);
    expect(store.getState().historyLoaded).toBe(true);

    await store.getState().addScan(row('9414997006678', 9, 'Sour Cream'));
    expect(stored()).toEqual([row('9414997006678', 9, 'Sour Cream'), row('9417606000470', 5, 'Pesto'), row('9300617064879', 4, null)]);
    expect(Object.keys(stored()[0]).sort()).toEqual(['barcode', 'productName', 'timestamp']);
  });

  it('keeps at most 100 products, dropping the oldest', async () => {
    const { store } = launch();
    for (let i = 0; i < 105; i++) await store.getState().addScan(row(`94100000${String(10000 + i)}`, i));
    const rows = store.getState().recentScans;
    expect(rows).toHaveLength(100);
    expect(rows[0].barcode).toBe('9410000010104');
    expect(rows[99].barcode).toBe('9410000010005');
    expect(stored()).toHaveLength(100);
    const source = fs.readFileSync(path.join(process.cwd(), 'src/store/useScanStore.ts'), 'utf8');
    expect(source).toMatch(/MAX_HISTORY_ITEMS = 100/);
  });

  it('a revisit replaces the earlier row and moves it to the front', async () => {
    const { store } = launch();
    await store.getState().addScan(row('9417606000470', 1, 'Pesto'));
    await store.getState().addScan(row('9414997006678', 2, 'Sour Cream'));
    await store.getState().addScan(row('9417606000470', 3, 'Pesto'));
    expect(store.getState().recentScans).toEqual([row('9417606000470', 3, 'Pesto'), row('9414997006678', 2, 'Sour Cream')]);
  });

  it('a failed or not-found load never creates a row', async () => {
    const { store, storage } = launch();
    await store.getState().removeLegacyProvisionalScan('9429999999996');
    expect(store.getState().recentScans).toEqual([]);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(disk.has(KEY)).toBe(false);
  });

  it('keeps legacy rows with a null name or malformed barcode', async () => {
    disk.set(KEY, JSON.stringify([row('93-ABC', 2, 'Imported'), row('9300617064879', 1, null), { barcode: 9414732208565, timestamp: 0 }]));
    const { store } = launch();
    await store.getState().initializeStore();
    expect(store.getState().recentScans).toHaveLength(3);
  });

  it('does not overwrite stored data that is not a list', async () => {
    disk.set(KEY, '{"unexpected":true}');
    const { store, storage } = launch();
    await store.getState().initializeStore();
    expect(store.getState().recentScans).toEqual([]);
    expect(store.getState().historyLoaded).toBe(true);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(disk.get(KEY)).toBe('{"unexpected":true}');
  });
});

describe('removeHistoryItem', () => {
  it('removes only the selected product by barcode', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 3), row('9414997006678', 2), row('9300617064879', 1)]));
    const { store } = launch();
    await store.getState().initializeStore();
    await store.getState().removeHistoryItem('9414997006678');
    expect(store.getState().recentScans.map((r) => r.barcode)).toEqual(['9417606000470', '9300617064879']);
    expect(stored().map((r: { barcode: string }) => r.barcode)).toEqual(['9417606000470', '9300617064879']);
  });

  it('removes exactly the given row object, including a malformed one', async () => {
    disk.set(KEY, JSON.stringify([row('93-ABC', 3, 'A'), row('93-ABC', 2, 'B'), row('9417606000470', 1)]));
    const { store } = launch();
    await store.getState().initializeStore();
    const target = store.getState().recentScans[1];
    await store.getState().removeHistoryItem(target);
    expect(stored()).toEqual([row('93-ABC', 3, 'A'), row('9417606000470', 1)]);
  });

  it('is a no-op (no write) when the product is not in History', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 1)]));
    const { store, storage } = launch();
    await store.getState().initializeStore();
    await store.getState().removeHistoryItem('9414997006678');
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('never touches favourites, evidence credentials, outbox, share records or product cache', async () => {
    disk.set(KEY, JSON.stringify([row('9414732208565', 2), row('9417606000470', 1)]));
    const { store, storage } = launch();
    await store.getState().initializeStore();
    await store.getState().removeHistoryItem('9414732208565');
    await store.getState().clearHistory();
    for (const [k, v] of Object.entries(PROTECTED)) expect(disk.get(k)).toBe(v);
    expect(storage.clear).not.toHaveBeenCalled();
    expect(storage.multiRemove).not.toHaveBeenCalled();
    const keysWritten = [...storage.setItem.mock.calls, ...storage.removeItem.mock.calls].map((c) => c[0]);
    expect(new Set(keysWritten)).toEqual(new Set([KEY]));
  });
});

describe('clearHistory', () => {
  it('removes the History key only, and a later successful view is still recorded', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 1)]));
    const { store } = launch();
    await store.getState().initializeStore();
    await store.getState().clearHistory();
    expect(store.getState().recentScans).toEqual([]);
    expect(disk.has(KEY)).toBe(false);
    await store.getState().addScan(row('9414997006678', 5, 'Sour Cream'));
    expect(stored()).toEqual([row('9414997006678', 5, 'Sour Cream')]);
  });
});

describe('persistence across restart', () => {
  it('a removal and a clear survive relaunch', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 2), row('9414997006678', 1)]));
    let app = launch();
    await app.store.getState().initializeStore();
    await app.store.getState().removeHistoryItem('9417606000470');

    app = launch();
    await app.store.getState().initializeStore();
    expect(app.store.getState().recentScans).toEqual([row('9414997006678', 1)]);

    await app.store.getState().clearHistory();
    app = launch();
    await app.store.getState().initializeStore();
    expect(app.store.getState().recentScans).toEqual([]);
  });

  it('a product viewed before start-up loading finishes does not overwrite stored History', async () => {
    disk.set(KEY, JSON.stringify([row('9417606000470', 2), row('9414997006678', 1)]));
    const { store } = launch();
    const viewed = store.getState().addScan(row('9414732208565', 9, 'Jam'));
    const init = store.getState().initializeStore();
    await Promise.all([viewed, init]);
    const expected = [row('9414732208565', 9, 'Jam'), row('9417606000470', 2), row('9414997006678', 1)];
    expect(store.getState().recentScans).toEqual(expected);
    expect(stored()).toEqual(expected);
  });
});

describe('overlapping operations', () => {
  it('a slow earlier write cannot restore a row removed afterwards', async () => {
    const { store } = launch();
    await store.getState().initializeStore();
    writeDelays = [50, 0];
    const add = store.getState().addScan(row('9417606000470', 1));
    const remove = store.getState().removeHistoryItem('9417606000470');
    await Promise.all([add, remove]);
    expect(store.getState().recentScans).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it('add, remove and clear issued together leave storage equal to memory', async () => {
    disk.set(KEY, JSON.stringify([row('9300617064879', 1)]));
    const { store } = launch();
    await store.getState().initializeStore();
    writeDelays = [40, 10, 30];
    const ops = [
      store.getState().addScan(row('9417606000470', 2)),
      store.getState().addScan(row('9414997006678', 3)),
      store.getState().removeHistoryItem('9417606000470'),
      store.getState().clearHistory(),
      store.getState().addScan(row('9414732208565', 4, 'Jam')),
    ];
    await Promise.all(ops);
    expect(store.getState().recentScans).toEqual([row('9414732208565', 4, 'Jam')]);
    expect(stored()).toEqual([row('9414732208565', 4, 'Jam')]);
  });

  it('a storage failure does not block later operations', async () => {
    const { store, storage } = launch();
    await store.getState().initializeStore();
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    storage.setItem.mockImplementationOnce(async () => {
      throw new Error('disk full');
    });
    await store.getState().addScan(row('9417606000470', 1));
    await store.getState().addScan(row('9414997006678', 2));
    expect(stored()).toEqual([row('9414997006678', 2), row('9417606000470', 1)]);
    spy.mockRestore();
  });
});
