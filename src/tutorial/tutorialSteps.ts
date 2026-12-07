/**
 * Declarative registry for the in-app tour. Steps describe where to go, what real component to
 * highlight and what to say. They never compute scores, publication states or contribution
 * opportunities; anything shown about a real product comes from anchors the screens register.
 */
import { isMvpSubscriptionAndPaywallEnabled } from '../config/mvpRuntimeGates';
import { isGuidedContributionSubmitEnabled } from '../config/mvpFeatureGates';

export type TutorialStepId =
  | 'welcome'
  | 'scan'
  | 'result'
  | 'share'
  | 'account'
  | 'preferences'
  | 'contribute'
  | 'premium'
  | 'finish';

/** Where the tour navigates before a step. `screen` omitted keeps whatever that tab is showing. */
export type TutorialRoute =
  | { tab: 'Scan'; screen?: 'ScanHome' }
  | { tab: 'Settings'; screen: 'AccountHome' | 'AppPreferences' };

export type TutorialFallback = 'none' | 'scan' | 'result_example' | 'share_example' | 'contribute_example';

export type TutorialStep = {
  id: TutorialStepId;
  /** Founder directive step code (T1–T8). */
  code: 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'T8';
  title: string;
  body: string;
  route: TutorialRoute | null;
  /** Anchor ids; the spotlight covers all that are measurable. Empty = card only. */
  anchors: string[];
  /** When true, touches inside the spotlight reach the real control underneath. */
  interactive: boolean;
  /** Read-only educational content shown when no real anchor can be measured. */
  fallback: TutorialFallback;
  fallbackBody?: string;
  primaryLabel: string;
  isMounted: () => boolean;
};

export const TUTORIAL_EXAMPLE_LABEL = 'Example only, not a real product';

export const RESULT_STEP_BODY_BY_STATUS: Record<'rated' | 'nr' | 'checking', string> = {
  rated:
    'This product has a published Rveel Score. The four pillars below it are Body, Planet, Claims and Transparency, and the Confidence badge shows how much good information was behind it.',
  nr:
    'This product is Not Rated. That means there isn’t enough reliable information to publish a score yet. It is not an error, and no number is shown.',
  checking:
    'Rveel is still checking this product. The score, pillars and Confidence appear only once the check has finished.',
};

const CONTRIBUTE_LIVE_BODY =
  'Rveel is missing some information for this product. You can add or correct it here using what’s printed on the pack. Nothing is sent until you review it and tap Submit.';

const CONTRIBUTE_FALLBACK_ENABLED =
  'When Rveel is missing information for a product, an “Add or correct information” option appears on its Result. You type in or photograph what’s on the pack, check it, then submit. It isn’t offered for every product.';

const CONTRIBUTE_FALLBACK_UNAVAILABLE =
  'Later, you’ll be able to help fill gaps in product information from what’s printed on the pack. Adding information isn’t available in this version of the app yet.';

export function contributeStepBody(liveAnchor: boolean, contributionEnabled = isGuidedContributionSubmitEnabled()): string {
  if (liveAnchor && contributionEnabled) return CONTRIBUTE_LIVE_BODY;
  return contributionEnabled ? CONTRIBUTE_FALLBACK_ENABLED : CONTRIBUTE_FALLBACK_UNAVAILABLE;
}

const always = () => true;

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'welcome',
    code: 'T1',
    title: 'Welcome to Rveel!',
    body: 'Let’s take a quick look around. This tour uses the real app, so you can try things as we go. It takes about a minute, and you can skip it at any time.',
    route: { tab: 'Scan', screen: 'ScanHome' },
    anchors: [],
    interactive: false,
    fallback: 'none',
    primaryLabel: 'Start tour',
    isMounted: always,
  },
  {
    id: 'scan',
    code: 'T2',
    title: 'Scan a product',
    body: 'Hold a barcode inside the frame and Rveel finds the product for you. If the barcode won’t scan, tap Enter Manually and type the numbers instead. No product to hand? Just tap Next.',
    route: { tab: 'Scan', screen: 'ScanHome' },
    anchors: ['scan.area', 'scan.manualEntry', 'scan.permission'],
    interactive: true,
    fallback: 'scan',
    fallbackBody:
      'Rveel uses your camera only to read barcodes. If camera access is off, you can still type a barcode in. Tap Next to keep going.',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    id: 'result',
    code: 'T3',
    title: 'Understand your Result',
    body: RESULT_STEP_BODY_BY_STATUS.checking,
    route: { tab: 'Scan' },
    anchors: ['result.score'],
    interactive: false,
    fallback: 'result_example',
    fallbackBody:
      'After a scan, the Result shows the overall Rveel Score and four pillars: Body, Planet, Claims and Transparency. Confidence tells you how much good information was behind the score. When there isn’t enough, the product is shown as Not Rated instead of being given a number.',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    id: 'share',
    code: 'T4',
    title: 'Share a discovery',
    body: 'This is Share on a Result. During the tour it is for demonstration only, so tapping it will not open Share. Tap Next to continue; after the tour you can try the full SHARE experience yourself — post a card image or send a clickable product preview, review it, then pick an app. Nothing is sent until you choose.',
    route: { tab: 'Scan' },
    anchors: ['result.share'],
    interactive: false,
    fallback: 'share_example',
    fallbackBody:
      'On a Result, Share lets you post a card image or send a clickable product preview. During the tour Share is demonstration only — tap Next to continue, then try the full SHARE experience after the tour. Nothing is sent until you choose.',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    id: 'account',
    code: 'T5',
    title: 'Your Account',
    body: 'Account holds your preferences, privacy information and help. App Preferences is where you set how Rveel looks and measures.',
    route: { tab: 'Settings', screen: 'AccountHome' },
    anchors: ['account.preferences'],
    interactive: false,
    fallback: 'none',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    id: 'preferences',
    code: 'T5',
    title: 'Make Rveel yours',
    body: 'Turn Dark Mode on or off, and choose Metric or Imperial units. Feel free to try them. The tour won’t change anything for you.',
    route: { tab: 'Settings', screen: 'AppPreferences' },
    anchors: ['preferences.appearance', 'preferences.units'],
    interactive: true,
    fallback: 'none',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    id: 'contribute',
    code: 'T6',
    title: 'Help improve product information',
    body: CONTRIBUTE_FALLBACK_ENABLED,
    route: { tab: 'Scan' },
    anchors: ['result.contribute'],
    interactive: false,
    fallback: 'contribute_example',
    primaryLabel: 'Next',
    isMounted: always,
  },
  {
    // Contract only. Mounts solely when the founder-gated paywall runtime is on, and must then be
    // linked to verified store products, entitlement ownership and native restore before release.
    id: 'premium',
    code: 'T7',
    title: 'Rveel Premium',
    body: 'Premium features will be described here once they are available in your app store.',
    route: null,
    anchors: [],
    interactive: false,
    fallback: 'none',
    primaryLabel: 'Next',
    isMounted: () => isMvpSubscriptionAndPaywallEnabled(),
  },
  {
    id: 'finish',
    code: 'T8',
    title: 'You’re all set',
    body: 'That’s the tour. Scan something from your cupboard and see what Rveel finds. You can take the tour again any time from Account, then Help & Support.',
    route: { tab: 'Scan' },
    anchors: [],
    interactive: false,
    fallback: 'none',
    primaryLabel: 'Start exploring',
    isMounted: always,
  },
];

export function mountedTutorialSteps(steps: readonly TutorialStep[] = TUTORIAL_STEPS): TutorialStep[] {
  return steps.filter((step) => step.isMounted());
}

export function resultStepBody(publicationStatus: unknown): string {
  if (publicationStatus === 'rated' || publicationStatus === 'nr' || publicationStatus === 'checking') {
    return RESULT_STEP_BODY_BY_STATUS[publicationStatus];
  }
  return RESULT_STEP_BODY_BY_STATUS.checking;
}
