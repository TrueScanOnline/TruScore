import * as fs from 'fs';
import * as path from 'path';
import {
  ABSENT_HERO_BODY,
  ABSENT_HERO_TITLE,
  CONTRIBUTION_ADD_PRODUCT_LABEL,
  CONTRIBUTION_CARD_TITLE,
  CONTRIBUTION_CHANNEL_PREPARING,
  CONTRIBUTION_SEND_LABEL,
  EXPLORE_CARD_TITLE,
  FUTURE_NATIVE_PRODUCT_INTAKE_POINT,
  LIMITED_HERO_TITLE,
  PRODUCT_RECOVERY_ACTION_LABELS,
  TECHNICAL_HERO_TITLE,
  classifyProductRecovery,
  isValidLookupBarcode,
  productRecoveryCopy,
} from '../../../components/productRecovery/productRecoveryCopy';
import {
  PRODUCT_DETAILS_EMAIL_SUBJECT,
  buildProductDetailsMailto,
  openProductDetailsEmail,
} from '../../../components/productRecovery/productRecoveryContact';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const result = read('app/result/[barcode].tsx');
const recoveryUi = read('src/components/productRecovery/ProductRecoveryState.tsx');
const recoveryCopy = read('src/components/productRecovery/productRecoveryCopy.ts');

const base = { loadingPhase: 'complete', error: null, hasProduct: true, limitedData: false };

describe('classifyProductRecovery', () => {
  it('shows the standard Result when a usable product is loaded', () => {
    expect(classifyProductRecovery(base)).toBeNull();
  });

  it('treats malformed or missing input as invalid, never as a lookup outcome', () => {
    expect(
      classifyProductRecovery({
        ...base,
        loadingPhase: 'invalid_input',
        hasProduct: false,
        error: 'Invalid barcode format',
      })
    ).toBe('invalid');
  });

  it('only reports absence for a completed not_found lookup', () => {
    expect(
      classifyProductRecovery({
        loadingPhase: 'not_found',
        error: 'Product not found',
        hasProduct: false,
        limitedData: false,
      })
    ).toBe('absent');
  });

  it('never reports absence for retrieval errors, offline misses or unexpected failures', () => {
    expect(classifyProductRecovery({ loadingPhase: 'retrieval_error', error: null, hasProduct: false, limitedData: false })).toBe(
      'technical'
    );
    expect(
      classifyProductRecovery({
        loadingPhase: 'initializing',
        error: 'Failed to load product data',
        hasProduct: false,
        limitedData: false,
      })
    ).toBe('technical');
    expect(
      classifyProductRecovery({
        loadingPhase: 'product_found',
        error: 'Failed to load product data',
        hasProduct: true,
        limitedData: false,
      })
    ).toBe('technical');
    expect(classifyProductRecovery({ loadingPhase: 'initializing', error: null, hasProduct: false, limitedData: false })).toBe(
      'technical'
    );
  });

  it('keeps placeholder-only records distinct from absence', () => {
    expect(classifyProductRecovery({ ...base, limitedData: true })).toBe('limited');
  });
});

describe('productRecoveryCopy No Product Found 2.0', () => {
  it('uses the exact absent-product hero copy, barcode and explore actions', () => {
    const copy = productRecoveryCopy('absent', { barcode: '9414742000016', offline: false });
    expect(copy.title).toBe(ABSENT_HERO_TITLE);
    expect(copy.body).toBe(ABSENT_HERO_BODY);
    expect(copy.title).toBe('Oops... this is a little embarrassing.');
    expect(copy.body).toBe("We couldn't find any information about this product just yet.");
    expect(copy.showBarcode).toBe(true);
    expect(copy.primary).toBe('scan_another');
    expect(copy.secondary).toContain('search');
    expect(copy.showContributionExplore).toBe(true);
  });

  it('distinguishes limited data from absence', () => {
    const copy = productRecoveryCopy('limited', { barcode: '9414742000016', offline: false });
    expect(copy.title).toBe(LIMITED_HERO_TITLE);
    expect(copy.title).toMatch(/missing some important details/i);
    expect(copy.showContributionExplore).toBe(true);
    expect(`${copy.title} ${copy.body}`).not.toMatch(/embarrassing|couldn't find any information/i);
  });

  it('says a technical failure could not be checked right now, offers retry, and never claims absence', () => {
    for (const offline of [true, false]) {
      const copy = productRecoveryCopy('technical', { barcode: '9414742000016', offline });
      expect(copy.title).toBe(TECHNICAL_HERO_TITLE);
      expect(copy.title).toBe("We couldn't check this product right now.");
      expect(copy.primary).toBe('try_again');
      expect(copy.showContributionExplore).toBe(false);
      expect(`${copy.title} ${copy.body}`).not.toMatch(/embarrassing|don't have this product|not found|isn't in our/i);
    }
    expect(productRecoveryCopy('technical', { barcode: '1', offline: true }).body).toMatch(/offline/);
  });

  it('gives invalid input Scan again and Back, and never invites contribution', () => {
    const copy = productRecoveryCopy('invalid', { barcode: 'abc', offline: false });
    expect(copy.primary).toBe('scan_again');
    expect(copy.secondary).toContain('go_back');
    expect(copy.showContributionExplore).toBe(false);
  });

  it('never names Open Food Facts or exposes an external catalogue CTA', () => {
    for (const kind of ['invalid', 'technical', 'absent', 'limited'] as const) {
      const copy = productRecoveryCopy(kind, { barcode: '9414742000016', offline: false });
      expect(`${copy.title} ${copy.body}`).not.toMatch(/open food facts|openfoodfacts/i);
    }
    expect(recoveryCopy).not.toMatch(/open_food_facts|Open Food Facts|openfoodfacts/i);
    expect(recoveryUi).not.toMatch(/open_food_facts|Open Food Facts|openfoodfacts|world\.openfoodfacts/i);
    expect(PRODUCT_RECOVERY_ACTION_LABELS).not.toHaveProperty('open_food_facts');
  });

  it('never shows a score, Confidence or provenance in any recovery state', () => {
    for (const kind of ['invalid', 'technical', 'absent', 'limited'] as const) {
      const copy = productRecoveryCopy(kind, { barcode: '9414742000016', offline: false });
      expect(`${copy.title} ${copy.body}`).not.toMatch(/score|confidence|rated|\/100/i);
    }
  });

  it('keeps barcode validity checks for display and contact', () => {
    expect(isValidLookupBarcode('12345678')).toBe(true);
    expect(isValidLookupBarcode('123456789012345')).toBe(false);
  });
});

describe('product recovery contribution contact', () => {
  it('builds a mailto with barcode and never claims verified facts', () => {
    const url = buildProductDetailsMailto('help@rveel.example', { barcode: '9414742000016', note: 'Jam jar' });
    expect(url.startsWith('mailto:help@rveel.example?subject=')).toBe(true);
    expect(decodeURIComponent(url)).toContain(PRODUCT_DETAILS_EMAIL_SUBJECT);
    expect(decodeURIComponent(url)).toContain('9414742000016');
    expect(decodeURIComponent(url)).toContain('Jam jar');
    expect(decodeURIComponent(url)).toMatch(/not verified product facts/i);
  });

  it('opens the composer only when configured and never invents success beyond opened', async () => {
    const openURL = jest.fn().mockResolvedValue(undefined);
    await expect(
      openProductDetailsEmail('help@rveel.example', { openURL }, { barcode: '9414742000016' })
    ).resolves.toBe('opened');
    expect(openURL).toHaveBeenCalledTimes(1);

    const fail = jest.fn().mockRejectedValue(new Error('No Activity found'));
    await expect(openProductDetailsEmail('help@rveel.example', { openURL: fail }, { barcode: '9414742000016' })).resolves.toBe(
      'no-mail-app'
    );

    const noop = jest.fn();
    await expect(openProductDetailsEmail('', { openURL: noop }, { barcode: '9414742000016' })).resolves.toBe('not-configured');
    expect(noop).not.toHaveBeenCalled();
  });

  it('UI exposes send CTA only when configured, otherwise preparing copy', () => {
    expect(recoveryUi).toContain('product-recovery-send_details');
    expect(recoveryUi).toContain('product-recovery-contribution-preparing');
    expect(recoveryUi).toContain('product-recovery-add_this_product');
    expect(recoveryUi).toContain('CONTRIBUTION_SEND_LABEL');
    expect(recoveryUi).toContain('CONTRIBUTION_ADD_PRODUCT_LABEL');
    expect(recoveryUi).toContain('CONTRIBUTION_CHANNEL_PREPARING');
    expect(recoveryUi).toContain('isValidSupportEmail(productIdentity.supportEmail)');
    expect(recoveryUi).toContain('isGuidedContributionSubmitEnabled');
    expect(recoveryUi).toContain('onAddThisProduct');
    expect(recoveryUi).not.toContain('NativeProductIntakeModal');
    expect(recoveryUi).not.toMatch(/submitted successfully|submission complete|thank you for submitting/i);
    expect(CONTRIBUTION_SEND_LABEL).toBe('Send us product details');
    expect(CONTRIBUTION_CHANNEL_PREPARING).toMatch(/being prepared/i);
    expect(FUTURE_NATIVE_PRODUCT_INTAKE_POINT).toBe('rveel.nativeNewProductIntake.v1');
  });

  it('Result recovery opens PacketContributionModal, not the native-intake card', () => {
    expect(result).toContain('onAddThisProduct');
    expect(result).toContain("openContribution('ingredients', 'add', true, 'unknown_product')");
    expect(result).toContain('Existing USER CONTRIBUTION modal in unknown-product mode — not NativeProductIntakeModal');
    const recoveryReturn = result.slice(result.indexOf('if (recoveryKind || !product)'));
    const recoveryBlock = recoveryReturn.slice(0, recoveryReturn.indexOf('const originsCard'));
    expect(recoveryBlock).toContain('PacketContributionModal');
    expect(recoveryBlock).toContain('onUnknownProductCandidateReceived');
    expect(recoveryBlock).toContain('ProductIntakeSubmissionPreview');
    expect(recoveryBlock).not.toContain('<NativeProductIntakeModal');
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
    expect(result).toMatch(/case 'try_again':[\s\S]*?void loadProduct\(\);/);
    expect(result).toMatch(/case 'search':\s*navigateToSearchHome\(navigation\);/);
    expect(result).toContain("tabNav?.navigate('Search', { screen: 'SearchHome' });");
  });

  it('does not open an external product database from the recovery action switch', () => {
    expect(result).not.toMatch(/case 'open_food_facts':\s*handleContribute\(\);/);
    expect(recoveryUi).toContain('product-recovery-scan_another');
    expect(recoveryUi).toContain('product-recovery-search');
    expect(recoveryUi).toContain('CONTRIBUTION_CARD_TITLE');
    expect(recoveryUi).toContain('EXPLORE_CARD_TITLE');
    expect(recoveryUi).toContain('CONTRIBUTION_CHANNEL_PREPARING');
    expect(CONTRIBUTION_CARD_TITLE).toBe('Help us fill the gap');
    expect(EXPLORE_CARD_TITLE).toBe('Keep exploring');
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
    expect(recoveryUi).not.toMatch(/ManualProductEntryModal|saveManualProduct|\/api\/manual-products/);
  });

  it('still reads historical manual products so saved records stay visible', () => {
    expect(result).toContain('const manualProduct = await getManualProduct(barcode);');
  });
});
