/**
 * HISTORY-01 / HISTORY-02 presentation rules: search, favourites filter, sorting,
 * local-calendar grouping, timestamp handling and truthful legacy rows.
 */
import {
  arrangeHistory,
  buildHistoryEntries,
  filterHistoryEntries,
  formatViewedLabel,
  historyDateGroup,
  usableViewedAt,
  type StoredHistoryRow,
} from '../../../history/historyView';

/** Local wall-clock time; independent of the machine's time zone. */
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
// Thursday 10 December 2026, 19:00 local.
const NOW = at(2026, 12, 10, 19, 0);
const WORDS = { today: 'Today', yesterday: 'Yesterday', unavailable: 'Date unavailable' };

const rows: StoredHistoryRow[] = [
  { barcode: '9414732208565', timestamp: at(2026, 12, 10, 18, 30), productName: 'Barker’s THREE BERRY jam' },
  { barcode: '9417606000470', timestamp: at(2026, 12, 10, 0, 5), productName: 'Fresh Basil Pesto' },
  { barcode: '9414997006678', timestamp: at(2026, 12, 9, 23, 55), productName: 'SOUR CREAM' },
  { barcode: '9300617064879', timestamp: at(2026, 12, 7, 0, 1), productName: null },
  { barcode: '9400000000017', timestamp: at(2026, 12, 6, 23, 59), productName: 'Crème fraîche' },
  { barcode: '93-ABC', timestamp: at(2026, 11, 2), productName: 'Imported legacy entry' },
  { barcode: '9400000000024', timestamp: at(2026, 12, 14), productName: 'Clock-skewed entry' },
  { barcode: '9400000000031', timestamp: Number.NaN, productName: 'No valid date' },
];
const favourites = [
  { barcode: '9414732208565', product: { image_front_small_url: 'https://images.example/jam.jpg' } },
  { barcode: '9300652817232', product: { image_url: 'https://images.example/not-in-history.jpg' } },
];

const entries = buildHistoryEntries(rows, favourites, NOW);
const byBarcode = (code: string) => entries.find((e) => e.barcodeText === code)!;

describe('entries are truthful to stored rows', () => {
  it('keeps every stored row, in stored order', () => {
    expect(entries.map((e) => e.barcodeText)).toEqual(rows.map((r) => String(r.barcode)));
  });

  it('a missing name is shown as unavailable, never as loading', () => {
    expect(byBarcode('9300617064879').name).toBeNull();
    expect(byBarcode('9300617064879').openBarcode).toBe('9300617064879');
  });

  it('a malformed barcode stays visible but cannot be opened', () => {
    const bad = byBarcode('93-ABC');
    expect(bad.openBarcode).toBeNull();
    expect(bad.name).toBe('Imported legacy entry');
    const numeric = buildHistoryEntries([{ barcode: 9414732208565, timestamp: 1, productName: 'x' }], [], NOW)[0];
    expect(numeric.openBarcode).toBeNull();
    expect(numeric.barcodeText).toBe('9414732208565');
  });

  it('opens with the exact stored barcode (leading zeros kept)', () => {
    const e = buildHistoryEntries([{ barcode: '00012345678905', timestamp: 1, productName: 'x' }], [], NOW)[0];
    expect(e.openBarcode).toBe('00012345678905');
  });

  it('list keys are unique even for duplicate legacy rows', () => {
    const dup = buildHistoryEntries([rows[0], rows[0], rows[0]], [], NOW);
    expect(new Set(dup.map((e) => e.key)).size).toBe(3);
  });

  it('favourite status and image come only from a favourite with the same barcode', () => {
    expect(byBarcode('9414732208565').isFavourite).toBe(true);
    expect(byBarcode('9414732208565').imageUrl).toBe('https://images.example/jam.jpg');
    expect(entries.filter((e) => e.isFavourite)).toHaveLength(1);
    expect(entries.every((e) => e.imageUrl === null || e.isFavourite)).toBe(true);
    const insecure = buildHistoryEntries([rows[0]], [{ barcode: rows[0].barcode as string, product: { image_url: 'http://x/y.jpg' } }], NOW);
    expect(insecure[0].imageUrl).toBeNull();
  });

  it('carries no score, confidence or publication field', () => {
    for (const e of entries) {
      expect(Object.keys(e).sort()).toEqual(
        ['barcodeText', 'imageUrl', 'isFavourite', 'key', 'name', 'openBarcode', 'row', 'storedIndex', 'viewedAt'].sort()
      );
    }
  });
});

describe('timestamps', () => {
  it('invalid times are unavailable', () => {
    for (const bad of [Number.NaN, Infinity, -1, 0, null, undefined, '1700000000000']) {
      expect(usableViewedAt(bad, NOW)).toBeNull();
    }
  });

  it('a time later today is kept; a later day is treated as unavailable without changing storage', () => {
    expect(usableViewedAt(at(2026, 12, 10, 23, 59), NOW)).toBe(at(2026, 12, 10, 23, 59));
    expect(usableViewedAt(at(2026, 12, 11, 0, 0), NOW)).toBeNull();
    expect(rows[6].timestamp).toBe(at(2026, 12, 14));
  });

  it('groups by local calendar day, not 24-hour periods; weeks start Monday', () => {
    expect(historyDateGroup(at(2026, 12, 10, 0, 5), NOW)).toBe('today');
    expect(historyDateGroup(at(2026, 12, 9, 23, 55), NOW)).toBe('yesterday');
    expect(historyDateGroup(at(2026, 12, 9, 0, 1), NOW)).toBe('yesterday');
    expect(historyDateGroup(at(2026, 12, 8, 23, 0), NOW)).toBe('thisWeek');
    expect(historyDateGroup(at(2026, 12, 7, 0, 1), NOW)).toBe('thisWeek');
    expect(historyDateGroup(at(2026, 12, 6, 23, 59), NOW)).toBe('older');
    expect(historyDateGroup(null, NOW)).toBe('undated');
  });

  it('on a Monday there is no "earlier this week"', () => {
    const monday = at(2026, 12, 7, 9, 0);
    expect(historyDateGroup(at(2026, 12, 6, 20, 0), monday)).toBe('yesterday');
    expect(historyDateGroup(at(2026, 12, 5, 20, 0), monday)).toBe('older');
  });

  it('a 23-hour gap across midnight is Yesterday, a 25-hour gap within two days is Yesterday too', () => {
    const lateNight = at(2026, 12, 10, 0, 30);
    expect(historyDateGroup(at(2026, 12, 9, 1, 30), lateNight)).toBe('yesterday');
    expect(historyDateGroup(at(2026, 12, 9, 0, 1), at(2026, 12, 10, 23, 0))).toBe('yesterday');
  });

  it('formats readable labels', () => {
    expect(formatViewedLabel(at(2026, 12, 10, 18, 30), NOW, WORDS, true)).toBe('6:30 pm');
    expect(formatViewedLabel(at(2026, 12, 10, 0, 5), NOW, WORDS, false)).toBe('Today, 12:05 am');
    expect(formatViewedLabel(at(2026, 12, 9, 12, 0), NOW, WORDS, false)).toBe('Yesterday, 12:00 pm');
    expect(formatViewedLabel(at(2026, 12, 8, 9, 7), NOW, WORDS, true)).toBe('Tuesday, 9:07 am');
    expect(formatViewedLabel(at(2026, 11, 2), NOW, WORDS, true)).toBe('2 Nov');
    expect(formatViewedLabel(at(2025, 3, 14), NOW, WORDS, true)).toBe('14 Mar 2025');
    expect(formatViewedLabel(null, NOW, WORDS, true)).toBe('Date unavailable');
  });
});

describe('search', () => {
  const names = (query: string) => filterHistoryEntries(entries, query, 'all').map((e) => e.barcodeText);

  it('matches product names case-insensitively, trimmed, ignoring accents and apostrophes', () => {
    expect(names('sour')).toEqual(['9414997006678']);
    expect(names('  PESTO  ')).toEqual(['9417606000470']);
    expect(names('creme')).toEqual(['9400000000017']);
    expect(names('barkers')).toEqual(['9414732208565']);
  });

  it('matches barcodes, including partial digits and spaced input', () => {
    expect(names('9417606')).toEqual(['9417606000470']);
    expect(names('9414 9970')).toEqual(['9414997006678']);
    expect(names('93-abc')).toEqual(['93-ABC']);
  });

  it('an empty or whitespace query shows everything; a miss shows nothing', () => {
    expect(names('   ')).toHaveLength(rows.length);
    expect(names('qzxv')).toEqual([]);
  });

  it('a row without a name can still be found by barcode, not by placeholder text', () => {
    expect(names('9300617')).toEqual(['9300617064879']);
    expect(names('unavailable')).toEqual([]);
  });
});

describe('favourites filter', () => {
  it('shows only products that are both in History and favourited', () => {
    const fav = filterHistoryEntries(entries, '', 'favourites');
    expect(fav.map((e) => e.barcodeText)).toEqual(['9414732208565']);
    expect(fav.some((e) => e.barcodeText === '9300652817232')).toBe(false);
  });

  it('combines with search', () => {
    expect(filterHistoryEntries(entries, 'jam', 'favourites')).toHaveLength(1);
    expect(filterHistoryEntries(entries, 'pesto', 'favourites')).toHaveLength(0);
  });

  it('is empty when no History product is a favourite', () => {
    expect(filterHistoryEntries(buildHistoryEntries(rows.slice(1), favourites, NOW), '', 'favourites')).toEqual([]);
  });
});

describe('sorting and grouping', () => {
  it('recent: newest first under Today, Yesterday, Earlier this week, Older, Date unavailable', () => {
    const sections = arrangeHistory(entries, 'recent', NOW);
    expect(sections.map((s) => s.group)).toEqual(['today', 'yesterday', 'thisWeek', 'older', 'undated']);
    expect(sections.map((s) => s.data.map((e) => e.barcodeText))).toEqual([
      ['9414732208565', '9417606000470'],
      ['9414997006678'],
      ['9300617064879'],
      ['9400000000017', '93-ABC'],
      ['9400000000024', '9400000000031'],
    ]);
  });

  it('recent: equal times keep stored order (stable)', () => {
    const same = buildHistoryEntries(
      [
        { barcode: '9417606000470', timestamp: at(2026, 12, 10, 9), productName: 'B' },
        { barcode: '9414997006678', timestamp: at(2026, 12, 10, 9), productName: 'A' },
      ],
      [],
      NOW
    );
    expect(arrangeHistory(same, 'recent', NOW)[0].data.map((e) => e.name)).toEqual(['B', 'A']);
  });

  it('name: A–Z without date headings; unnamed rows last; ties by barcode', () => {
    const sections = arrangeHistory(entries, 'name', NOW);
    expect(sections).toHaveLength(1);
    expect(sections[0].group).toBe('all');
    expect(sections[0].data.map((e) => e.name)).toEqual([
      'Barker’s THREE BERRY jam',
      'Clock-skewed entry',
      'Crème fraîche',
      'Fresh Basil Pesto',
      'Imported legacy entry',
      'No valid date',
      'SOUR CREAM',
      null,
    ]);
    const twins = buildHistoryEntries(
      [
        { barcode: '9417606000470', timestamp: 1, productName: 'Milk' },
        { barcode: '9414997006678', timestamp: 2, productName: 'milk' },
      ],
      [],
      NOW
    );
    expect(arrangeHistory(twins, 'name', NOW)[0].data.map((e) => e.barcodeText)).toEqual(['9414997006678', '9417606000470']);
  });

  it('an empty filtered list yields no sections', () => {
    expect(arrangeHistory([], 'recent', NOW)).toEqual([]);
    expect(arrangeHistory([], 'name', NOW)).toEqual([]);
  });

  it('handles 100 rows', () => {
    const many = Array.from({ length: 100 }, (_, i) => ({
      barcode: `94100000${10000 + i}`,
      timestamp: NOW - i * 3_600_000 * 7,
      productName: `Item ${String(i).padStart(3, '0')}`,
    }));
    const list = buildHistoryEntries(many, [], NOW);
    const recent = arrangeHistory(list, 'recent', NOW).flatMap((s) => s.data);
    expect(recent).toHaveLength(100);
    expect(new Set(recent.map((e) => e.key)).size).toBe(100);
    expect(arrangeHistory(list, 'name', NOW)[0].data[0].name).toBe('Item 000');
  });
});
