/**
 * Result-screen recovery states when no standard Result can be shown.
 *
 * Presentation only: classifies the load outcome the Result screen already holds. It never
 * creates a product, score, Confidence, provenance or publication state.
 *
 * - invalid:   the route barcode is missing or malformed; nothing was looked up.
 * - technical: the lookup could not finish (offline, provider/retrieval error, unexpected failure).
 *              Never described as the product being absent.
 * - absent:    the lookup completed and the provider path reported not_found.
 * - limited:   a record exists but carries too little information for a Result page.
 */
export type ProductRecoveryKind = 'invalid' | 'technical' | 'absent' | 'limited';

export type ProductRecoveryInput = {
  loadingPhase: string;
  error: string | null;
  hasProduct: boolean;
  /** Existing Result predicate for placeholder-only records (unchanged). */
  limitedData: boolean;
};

export const VALID_LOOKUP_BARCODE = /^\d{8,14}$/;

export function isValidLookupBarcode(barcode: unknown): barcode is string {
  return typeof barcode === 'string' && VALID_LOOKUP_BARCODE.test(barcode);
}

export function classifyProductRecovery(input: ProductRecoveryInput): ProductRecoveryKind | null {
  if (input.loadingPhase === 'invalid_input') return 'invalid';
  if (input.hasProduct && !input.limitedData && !input.error) return null;
  if (input.loadingPhase === 'not_found' && !input.hasProduct) return 'absent';
  if (input.hasProduct && input.limitedData && !input.error) return 'limited';
  return 'technical';
}

export type ProductRecoveryAction = 'scan_again' | 'go_back' | 'try_again' | 'scan_another' | 'search' | 'open_food_facts';

export type ProductRecoveryCopy = {
  icon: 'alert-circle-outline' | 'cloud-offline-outline' | 'search-outline' | 'document-text-outline';
  title: string;
  body: string;
  showBarcode: boolean;
  primary: ProductRecoveryAction;
  secondary: ProductRecoveryAction[];
  /** External Open Food Facts link: only for a valid barcode and only on explicit tap. */
  offerOpenFoodFacts: boolean;
};

export const PRODUCT_RECOVERY_ACTION_LABELS: Record<ProductRecoveryAction, string> = {
  scan_again: 'Scan again',
  go_back: 'Go back',
  try_again: 'Try again',
  scan_another: 'Scan another product',
  search: 'Search Rveel',
  open_food_facts: 'Add it on Open Food Facts',
};

export const OPEN_FOOD_FACTS_EXTERNAL_NOTE =
  'External website. Opens in your browser. Open Food Facts is a separate, public product database.';

export function productRecoveryCopy(
  kind: ProductRecoveryKind,
  options: { barcode: unknown; offline: boolean }
): ProductRecoveryCopy {
  const validBarcode = isValidLookupBarcode(options.barcode);
  switch (kind) {
    case 'invalid':
      return {
        icon: 'alert-circle-outline',
        title: "This barcode isn't valid",
        body: 'The barcode or link is missing or malformed, so no product was looked up.',
        showBarcode: true,
        primary: 'scan_again',
        secondary: ['go_back'],
        offerOpenFoodFacts: false,
      };
    case 'technical':
      return {
        icon: 'cloud-offline-outline',
        title: "We couldn't check this product",
        body: options.offline
          ? "You appear to be offline, so this barcode couldn't be checked. Reconnect and try again."
          : "Something went wrong while checking this barcode. This doesn't mean the product isn't in Rveel.",
        showBarcode: validBarcode,
        primary: 'try_again',
        secondary: ['scan_another'],
        offerOpenFoodFacts: false,
      };
    case 'absent':
      return {
        icon: 'search-outline',
        title: "We don't have this product yet",
        body: "Rveel doesn't have information for this barcode yet. You can scan another product or search for a similar one.",
        showBarcode: validBarcode,
        primary: 'scan_another',
        secondary: ['search'],
        offerOpenFoodFacts: validBarcode,
      };
    case 'limited':
      return {
        icon: 'document-text-outline',
        title: 'Not enough information yet',
        body: "We found this barcode, but there isn't enough product information to show a result yet.",
        showBarcode: validBarcode,
        primary: 'scan_another',
        secondary: ['search'],
        offerOpenFoodFacts: validBarcode,
      };
  }
}
