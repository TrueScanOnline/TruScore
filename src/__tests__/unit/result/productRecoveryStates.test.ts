import * as fs from 'fs';
import * as path from 'path';
import {
  OPEN_FOOD_FACTS_EXTERNAL_NOTE,
  PRODUCT_RECOVERY_ACTION_LABELS,
  classifyProductRecovery,
  isValidLookupBarcode,
  productRecoveryCopy,
} from '../../../components/productRecovery/productRecoveryCopy';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const result = read('app/result/[barcode].tsx');

const base = { loadingPhase: 'complete', error: null, hasProduct: true, limitedData: false };

describe('classifyProductRecovery', () => {
  it('shows the standard Result when a usable product is loaded', () => {
    expect(classifyProductRecovery(base)).toBeNull();
  });

  it('treats malformed or missing input as invalid, never as a lookup outcome', () => {
    expect(classifyProductRecovery({ ...base, loadingPhase: 'invalid_input', hasProduct: false, error: 'Invalid barcode format' })).toBe('invalid');
  });

  it('only reports absence for a completed not_found lookup', () => {
    expect(
      classifyProductRecovery({ loadingPhase: 'not_found', error: 'Product not found', hasProduct: false, limitedData: false })
    ).toBe('absent');
  });

  it('never reports absence for retrieval errors, offline misses or unexpected failures', () => {
    expect(classifyProductRecovery({ loadingPhase: 'retrieval_error', error: null, hasProduct: false, limitedData: false })).toBe('technical');
    expect(
      classifyProductRecovery({ loadingPhase: 'initializing', error: 'Failed to load product data', hasProduct: false, limitedData: false })
    ).toBe('technical');
    expect(classifyProductRecovery({ loadingPhase: 'product_found', error: 'Failed to load product data', hasProduct: true, limitedData: false })).toBe(
      'technical'
    );
    expect(classifyProductRecovery({ loadingPhase: 'initializing', error: null, hasProduct: false, limitedData: false })).toBe('technical');
  });

  it('keeps placeholder-only records distinct from absence', () => {
    expect(classifyProductRecovery({ ...base, limitedData: true })).toBe('limited');
  });
});

describe('productRecoveryCopy', () => {
  it('uses the required absent-product wording, barcode and next actions', () => {
    const copy = productRecoveryCopy('absent', { barcode: '9414742000016', offline: false });
    expect(copy.title).toBe("We don't have this product yet");
    expect(copy.showBarcode).toBe(true);
    expect(copy.primary).toBe('scan_another');
    expect(copy.secondary).toContain('search');
    expect(copy.offerOpenFoodFacts).toBe(true);
  });

  it('says a technical failure could not be checked, offers a real retry, and never claims absence', () => {
    for (const offline of [true, false]) {
      const copy = productRecoveryCopy('technical', { barcode: '9414742000016', offline });
      expect(copy.title).toBe("We couldn't check this product");
      expect(copy.primary).toBe('try_again');
      expect(copy.offerOpenFoodFacts).toBe(false);
      expect(`${copy.title} ${copy.body}`).not.toMatch(/don't have this product|not found|isn't in our/i);
    }
    expect(productRecoveryCopy('technical', { barcode: '1', offline: true }).body).toMatch(/offline/);
  });

  it('gives invalid input Scan again and a return path, and never an external link', () => {
    const copy = productRecoveryCopy('invalid', { barcode: 'abc', offline: false });
    expect(copy.primary).toBe('scan_again');
    expect(copy.secondary).toContain('go_back');
    expect(copy.offerOpenFoodFacts).toBe(false);
  });

  it('offers the Open Food Facts link only for a valid barcode, labelled as external', () => {
    expect(productRecoveryCopy('absent', { barcode: '12', offline: false }).offerOpenFoodFacts).toBe(false);
    expect(productRecoveryCopy('limited', { barcode: '', offline: false }).offerOpenFoodFacts).toBe(false);
    expect(isValidLookupBarcode('12345678')).toBe(true);
    expect(isValidLookupBarcode('123456789012345')).toBe(false);
    expect(OPEN_FOOD_FACTS_EXTERNAL_NOTE).toMatch(/External website/);
    expect(PRODUCT_RECOVERY_ACTION_LABELS.open_food_facts).toMatch(/Open Food Facts/);
  });

  it('never shows a score, Confidence or provenance in any recovery state', () => {
    for (const kind of ['invalid', 'technical', 'absent', 'limited'] as const) {
      const copy = productRecoveryCopy(kind, { barcode: '9414742000016', offline: false });
      expect(`${copy.title} ${copy.body}`).not.toMatch(/score|confidence|rated|\/100/i);
    }
  });
});

describe('Result wiring for recovery states', () => {
  it('routes every non-Result outcome through the classified recovery state', () => {
    expect(result).toContain('const recoveryKind = classifyProductRecovery({');
    expect(result).toContain('limitedData: shouldShowUnknownProductPage,');
    expect(result).toContain('if (recoveryKind || !product) {');
    expect(result).toContain("kind={recoveryKind ?? 'technical'}");
  });

  it('wires Try again to the guarded loader and Search to the Search tab', () => {
    expect(result).toMatch(/case 'try_again':\s*void loadProduct\(\);/);
    expect(result).toMatch(/case 'search':\s*navigateToSearchHome\(navigation\);/);
    expect(result).toContain("tabNav?.navigate('Search', { screen: 'SearchHome' });");
    expect(result).toMatch(/case 'open_food_facts':\s*handleContribute\(\);/);
  });

  it('classifies a thrown primary lookup with no fallback as a retrieval error', () => {
    const fallbackFail = result.indexOf("console.error('[ResultScreen] Fallback also failed:', fallbackError);");
    const mark = result.indexOf("lastFetchPhase = 'retrieval_error';", fallbackFail);
    expect(fallbackFail).toBeGreaterThan(-1);
    expect(mark).toBeGreaterThan(fallbackFail);
  });

  it('keeps settled-publication preservation and load-generation guards', () => {
    expect(result).toContain("'[ResultScreen] Ignoring load miss after settled publication (network rerun)'");
    expect(result).toContain('isActiveProductLoadGeneration(productLoadGenerationRef.current, loadGen)');
  });
});

describe('Legacy manual product entry (INV-EA-4)', () => {
  it('no longer offers the unknown-product CTA into manual product entry', () => {
    expect(result).not.toContain('setManualProductModalVisible(true)');
    expect(result).not.toContain("t('manualProduct.addProductInformation')");
    expect(result).not.toContain('Add Product Information');
  });

  it('still reads historical manual products so saved records stay visible', () => {
    expect(result).toContain('const manualProduct = await getManualProduct(barcode);');
  });
});
