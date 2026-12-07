/**
 * Source contracts for History 2.0 (no React Native renderer in this test setup) plus
 * the integrations that read History: Result recording, Search, Account and Favourites.
 */
import fs from 'fs';
import path from 'path';
import en from '../../../i18n/locales/en.json';
import { MVP_RUNTIME, isMvpSubscriptionAndPaywallEnabled } from '../../../config/mvpRuntimeGates';
import { buildLocalCandidates } from '../../../search/searchCandidates';

const root = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

const screen = code('app/history.tsx');
const row = code('src/components/history/HistoryProductRow.tsx');
const view = code('src/history/historyView.ts');
const history = (en as Record<string, any>).history;

describe('History screen contract', () => {
  it('opens the existing Result route in the History stack with the exact stored barcode only', () => {
    expect(screen).toContain("navigation.navigate('Result', { barcode: entry.openBarcode })");
    expect(screen).toMatch(/if \(!entry\.openBarcode\) return;/);
    expect(row).toContain('openable ? onOpen(entry) : onMore(entry)');
    expect(code('src/navigation/AppTabs.tsx')).toMatch(
      /<HistoryStack\.Screen name="HistoryHome"[\s\S]*<HistoryStack\.Screen name="Result" component=\{ResultScreenWithBoundary\}/
    );
  });

  it('never reads or shows scores, publication or confidence, and makes no network calls', () => {
    for (const source of [screen, row, view]) {
      expect(source).not.toMatch(/trust_score|trustScore|publishedScore|publication|confidence|truscore|ecoscore|nutriscore/i);
      expect(source).not.toMatch(/fetch\(|fetchProduct|axios|productService|getCachedProduct/);
    }
  });

  it('removes only through the focused store action, after an explicit destructive confirmation', () => {
    expect(screen).toMatch(/Alert\.alert\(t\('history\.removeTitle'\)/);
    expect(screen).toMatch(/text: t\('history\.removeConfirm'\),\s*style: 'destructive',\s*onPress: async \(\) => \{\s*await removeHistoryItem\(entry\.row/);
    expect(screen).not.toMatch(/AsyncStorage|clearFavorites|removeFavorite|multiRemove/);
  });

  it('Clear history is a labelled secondary action behind a confirmation that protects favourites', () => {
    expect(history.clearAction).toBe('Clear history');
    expect(history.clearMessage).toMatch(/favourites are not affected/);
    expect(history.clearMessage).toMatch(/nothing is deleted from Rveel's servers/);
    expect(screen).toMatch(/Alert\.alert\(t\('history\.clearTitle'\), t\('history\.clearMessage'/);
    expect(screen).toMatch(/text: t\('history\.clearConfirm'\),\s*style: 'destructive',\s*onPress: async \(\) => \{\s*await clearHistory\(\);/);
    expect(screen).not.toMatch(/t\('common\.clear'\)/);
  });

  it('search is local, immediate and keyboard-friendly', () => {
    expect(screen).toContain('onChangeText={setQuery}');
    expect(screen).not.toMatch(/setTimeout\(\(\) => set(Query|Search)|debounce/i);
    expect(screen).toContain('returnKeyType="search"');
    expect(screen).toContain('keyboardShouldPersistTaps="handled"');
    expect(screen).toContain("accessibilityLabel={t('history.clearSearch')}");
  });

  it('shows distinct loading, empty, cleared, no-match and no-favourite states with a Scan action', () => {
    for (const id of ['history-loading', 'history-empty', 'history-empty-cleared', 'history-empty-search', 'history-empty-favourites']) {
      expect(screen).toContain(id);
    }
    expect(screen).toMatch(/tabNav\?\.navigate\('Scan', \{ screen: 'ScanHome' \}\)/);
    expect(history.nameUnavailable).toBe('Product name unavailable');
    expect(row).toContain("t('history.nameUnavailable')");
    expect(row).not.toMatch(/common\.loading/);
  });

  it('uses safe-area insets, a SectionList with stable keys and accessible controls', () => {
    expect(screen).toContain('paddingTop: insets.top + 8');
    expect(screen).toMatch(/<SectionList[\s\S]*keyExtractor=\{\(item\) => item\.key\}/);
    expect(screen).toContain('accessibilityRole="radiogroup"');
    expect(screen).toContain('accessibilityRole="radio"');
    expect(row).toMatch(/accessibilityLabel=\{t\('history\.moreActions'/);
    expect(row).toMatch(/maxFontSizeMultiplier/);
  });

  it('copy describes recent products on this device, never lifetime scans', () => {
    expect(history.title).toBe('History');
    expect(history.subtitle).toBe('Your recently viewed products, saved on this device.');
    expect(history.searchPlaceholder).toBe('Find a product in your history');
    expect(JSON.stringify(history)).not.toMatch(/total scans|lifetime|cloud|sync|Premium|upgrade/i);
  });

  it('keeps Premium off and adds no paywall', () => {
    expect(MVP_RUNTIME.subscriptionAndPaywall).toBe(false);
    expect(isMvpSubscriptionAndPaywallEnabled()).toBe(false);
    expect(screen).not.toMatch(/Paywall|Subscription|isPremium/);
  });
});

describe('integrations', () => {
  it('Result records History only after a successful load and never on failure', () => {
    const result = read('app/result/[barcode].tsx');
    const adds = result.split('addScan({').length - 1;
    expect(adds).toBe(2);
    const manual = result.slice(result.indexOf('const manualProduct = await getManualProduct(barcode);'));
    expect(manual.indexOf('setProduct(manualProduct)')).toBeLessThan(manual.indexOf('addScan({'));
    const fetched = result.slice(result.indexOf("console.log('[ResultScreen] Product fetched successfully');"));
    expect(fetched.indexOf('addScan({')).toBeLessThan(fetched.indexOf("lastFetchPhase === 'retrieval_error'"));
    const failure = fetched.slice(fetched.indexOf("lastFetchPhase === 'retrieval_error'"), fetched.indexOf("setLoadingPhase('not_found')"));
    expect(failure).not.toContain('addScan(');
    expect(failure.split('removeLegacyProvisionalScan(barcode)').length - 1).toBe(2);
  });

  it('Account counts recent products from the same store', () => {
    expect(code('src/screens/account/AccountHomeScreen.tsx')).toContain('useScanStore((s) => s.recentScans.length)');
  });

  it('Search builds its device context from the current History rows', () => {
    expect(code('app/search.tsx')).toContain('buildLocalCandidates(recentScans, favorites)');
    const before = buildLocalCandidates(
      [
        { barcode: '9417606000470', timestamp: 2, productName: 'Pesto' },
        { barcode: '9414997006678', timestamp: 1, productName: 'Sour Cream' },
      ],
      []
    );
    expect(before.filter((c) => c.inHistory).map((c) => c.barcode)).toEqual(['9417606000470', '9414997006678']);
    const after = buildLocalCandidates([{ barcode: '9414997006678', timestamp: 1, productName: 'Sour Cream' }], []);
    expect(after.map((c) => c.barcode)).toEqual(['9414997006678']);
    expect(buildLocalCandidates([], [])).toEqual([]);
  });

  it('Favourites are read for membership only; History never writes them', () => {
    expect(screen).toContain('useFavoritesStore((s) => s.favorites)');
    expect(screen).not.toMatch(/addFavorite|removeFavorite|clearFavorites|initializeStore/);
  });

  it('Privacy & Data keeps its existing clear-history wiring and copy', () => {
    const privacy = read('src/screens/account/PrivacyDataScreen.tsx');
    expect(privacy).toMatch(/Alert\.alert\(t\('settings\.clearHistory'\), t\('history\.clearHistoryMessage'\)/);
    expect(history.clearHistoryMessage).toBe('Are you sure you want to clear all scan history? This cannot be undone.');
  });
});
