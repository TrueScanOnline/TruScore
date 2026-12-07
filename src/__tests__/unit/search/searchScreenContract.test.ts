/**
 * Source contracts for the Search screen and filter sheet (no React Native renderer
 * in this test setup). Behaviour is covered by the controller and module tests.
 */
import fs from 'fs';
import path from 'path';
import i18n from '../../../i18n';
import { MVP_RUNTIME, isMvpSubscriptionAndPaywallEnabled } from '../../../config/mvpRuntimeGates';

const root = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const screen = read('app/search.tsx');
const sheet = read('src/components/AdvancedSearchFilters.tsx');
const card = read('src/components/search/SearchResultCard.tsx');

function sliceBetween(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  expect(from).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to === -1 ? undefined : to);
}

describe('Search screen contract', () => {
  it('opens results through the existing Result route with the exact barcode', () => {
    expect(screen).toContain("navigation.navigate('Result', { barcode })");
    expect(screen).not.toMatch(/fetchProduct|getProductByBarcode|scoreProduct|truscore/i);
  });

  it('does not query the catalogue while typing', () => {
    const onChange = sliceBetween(screen, 'const onChangeText', 'const onSubmit');
    expect(onChange).not.toMatch(/submit\(|runSearch\(/);
    expect(screen).not.toMatch(/setTimeout\(|debounce/i);
    expect(screen).toContain('returnKeyType="search"');
  });

  it('never displays internal or legacy score fields', () => {
    for (const source of [screen, card]) {
      expect(source).not.toMatch(/trust_score|ecoscore|internalScore|labels_tags/);
    }
    expect(card).toContain('candidate.publishedScore !== null');
  });

  it('keeps Premium disabled and does not activate the paywall', () => {
    expect(MVP_RUNTIME.subscriptionAndPaywall).toBe(false);
    expect(isMvpSubscriptionAndPaywallEnabled()).toBe(false);
    expect(screen).toContain('const premiumSearch = !isMvpSubscriptionAndPaywallEnabled() ||');
    expect(screen).toMatch(/isMvpSubscriptionAndPaywallEnabled\(\) \? \(\s*<SearchPaywallModal/);
  });

  it('uses safe-area insets rather than fixed top padding', () => {
    expect(screen).toContain('paddingTop: insets.top + 8');
    expect(screen).not.toMatch(/paddingTop:\s*50/);
  });
});

describe('Filter sheet contract', () => {
  it('edits a draft and commits only on Show results', () => {
    expect(sheet).toMatch(/useState<SearchFilters>\(\{ \.\.\.filters, labels: \[\.\.\.filters\.labels\] \}\)/);
    expect(sheet).toContain('onPress={() => onApply(draft)}');
    expect(sheet).toContain('onPress={onCancel}');
    expect(sheet).not.toMatch(/onApply\(\s*filters\s*\)/);
  });

  it('Reset clears the draft without applying it', () => {
    expect(sheet).toContain('onPress={() => setDraft({ ...DEFAULT_SEARCH_FILTERS, labels: [] })}');
  });

  it('does not expose allergen-free, certification, score, eco or local filters', () => {
    expect(sheet).not.toMatch(/allergenFree|matchesVerifiedCertification|PublishedScoreRange|ecoscore|greenScore|isLocal/i);
  });
});

describe('Search copy', () => {
  it('states that labels are unverified and makes no medical promise', () => {
    const note = i18n.t('search.filters.labelsNote');
    expect(note).toMatch(/hasn't verified/);
    expect(note).toMatch(/check the pack/i);
    expect(JSON.stringify(i18n.t('search', { returnObjects: true }))).not.toMatch(/safe for|allergy[- ]safe|guarantee/i);
  });

  it('separates market from origin', () => {
    expect(i18n.t('search.filters.soldInNote')).toMatch(/isn't where the product was made/);
  });

  it('never claims the catalogue count equals what Rveel can assess', () => {
    expect(i18n.t('search.catalogueCount', { count: 190 })).toBe('Open Food Facts lists 190 matches');
  });
});
