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
 *
 * No Product Found 2.0: consumer recovery must not name or deep-link an external
 * public product database, ManualProductEntryModal, saveManualProduct,
 * /api/manual-products, or legacy local scoring.
 * Native Rveel product-intake is founder-gated (EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE)
 * and only offered when the intake destination reports enabled.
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

export type ProductRecoveryAction = 'scan_again' | 'go_back' | 'try_again' | 'scan_another' | 'search';

export type ProductRecoveryCopy = {
  icon: 'alert-circle-outline' | 'cloud-offline-outline' | 'extension-puzzle-outline' | 'document-text-outline';
  title: string;
  body: string;
  showBarcode: boolean;
  primary: ProductRecoveryAction;
  secondary: ProductRecoveryAction[];
  /** Absent / limited contribution + explore cards. Never for invalid barcodes. */
  showContributionExplore: boolean;
};

export const PRODUCT_RECOVERY_ACTION_LABELS: Record<ProductRecoveryAction, string> = {
  scan_again: 'Scan again',
  go_back: 'Go back',
  try_again: 'Try again',
  scan_another: 'Scan another product',
  search: 'Search for a product',
};

/** Exact absent-product hero requested for No Product Found (three full stops, one space). */
export const ABSENT_HERO_TITLE = 'Oops... this is a little embarrassing.';
export const ABSENT_HERO_BODY = "We couldn't find any information about this product just yet.";

export const LIMITED_HERO_TITLE = "We found this product, but we're missing some important details.";
export const LIMITED_HERO_BODY =
  'A record matched this barcode, but there is not enough information yet to show a full Result.';

export const TECHNICAL_HERO_TITLE = "We couldn't check this product right now.";

export const CONTRIBUTION_CARD_TITLE = 'Help us fill the gap';
export const CONTRIBUTION_CARD_BODY =
  'Got the packaging handy? Even a little information can help us identify this product.';
export const CONTRIBUTION_DETAILS_HINT =
  'Useful details can include the product name, brand, barcode, a front-of-pack photo, and ingredients or nutrition information from the packaging. These stay suggestions from you — they are not treated as verified product facts just because you share them.';

export const CONTRIBUTION_SEND_LABEL = 'Send us product details';
export const CONTRIBUTION_ADD_PRODUCT_LABEL = 'Add this product';
export const CONTRIBUTION_EMAIL_HINT =
  'This opens your email app with the barcode ready. You choose whether to send the message.';
export const CONTRIBUTION_CHANNEL_PREPARING =
  'A Rveel contribution channel for new products is being prepared. Your packaging details are still welcome once that path is ready.';

export const EXPLORE_CARD_TITLE = 'Keep exploring';
export const EXPLORE_CARD_BODY = 'Plenty more products to discover. Shall we try another?';

/** Integration seam for founder-gated native new-product intake (activated only when destination is available). */
export const FUTURE_NATIVE_PRODUCT_INTAKE_POINT = 'rveel.nativeNewProductIntake.v1';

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
        showContributionExplore: false,
      };
    case 'technical':
      return {
        icon: 'cloud-offline-outline',
        title: TECHNICAL_HERO_TITLE,
        body: options.offline
          ? "You appear to be offline, so this barcode couldn't be checked. Reconnect and try again."
          : "Something went wrong while checking this barcode. This doesn't mean the product isn't in Rveel.",
        showBarcode: validBarcode,
        primary: 'try_again',
        secondary: ['scan_another'],
        showContributionExplore: false,
      };
    case 'absent':
      return {
        icon: 'extension-puzzle-outline',
        title: ABSENT_HERO_TITLE,
        body: ABSENT_HERO_BODY,
        showBarcode: validBarcode,
        primary: 'scan_another',
        secondary: ['search'],
        showContributionExplore: true,
      };
    case 'limited':
      return {
        icon: 'document-text-outline',
        title: LIMITED_HERO_TITLE,
        body: LIMITED_HERO_BODY,
        showBarcode: validBarcode,
        primary: 'scan_another',
        secondary: ['search'],
        showContributionExplore: true,
      };
  }
}
