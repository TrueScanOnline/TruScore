import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_TUTORIAL_STATE,
  TUTORIAL_STATE_KEY,
  parseTutorialState,
} from '../../../tutorial/tutorialPersistence';
import {
  consumePendingTutorial,
  goToNextTutorialStep,
  goToPreviousTutorialStep,
  requestFirstRunTutorial,
  shouldAutoOfferTutorial,
  skipTutorial,
  startTutorial,
  setTutorialInterruption,
  tutorialInterrupted,
  useTutorialStore,
  nextStepIndex,
  previousStepIndex,
} from '../../../tutorial/tutorialController';
import {
  TUTORIAL_INTERRUPTION_CONTRIBUTION,
  TUTORIAL_INTERRUPTION_MANUAL_ENTRY,
} from '../../../tutorial/useTutorialModalInterruption';
import {
  RESULT_STEP_BODY_BY_STATUS,
  TUTORIAL_STEPS,
  contributeStepBody,
  mountedTutorialSteps,
  resultStepBody,
} from '../../../tutorial/tutorialSteps';
import { spotlightHole, unionRect } from '../../../tutorial/TutorialSpotlight';
import { isMvpSubscriptionAndPaywallEnabled } from '../../../config/mvpRuntimeGates';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const getItem = AsyncStorage.getItem as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;
const flush = () => new Promise((resolve) => setImmediate(resolve));

let storage: Record<string, string>;

function resetTutorial() {
  useTutorialStore.setState({
    active: false,
    stepIndex: 0,
    steps: [],
    source: null,
    pendingAutoStart: null,
    interruptions: [],
    anchors: {},
    anchorVersion: 0,
  });
}

function persisted() {
  return parseTutorialState(storage[TUTORIAL_STATE_KEY] ?? null);
}

beforeEach(() => {
  jest.clearAllMocks();
  storage = {};
  setItem.mockImplementation(async (key: string, value: string) => {
    storage[key] = value;
  });
  getItem.mockImplementation(async (key: string) => storage[key] ?? null);
  resetTutorial();
});

describe('tutorial persistence', () => {
  it('uses its own versioned key, separate from settings and legal acceptance', () => {
    expect(TUTORIAL_STATE_KEY).toBe('@rveel_tutorial_state_v1');
    expect(TUTORIAL_STATE_KEY).not.toBe('@truescan_settings');
  });

  it('falls back to not_started for missing, corrupt or foreign-version data', () => {
    expect(parseTutorialState(null)).toEqual(DEFAULT_TUTORIAL_STATE);
    expect(parseTutorialState('{not json')).toEqual(DEFAULT_TUTORIAL_STATE);
    expect(parseTutorialState(JSON.stringify({ version: 2, status: 'completed' }))).toEqual(DEFAULT_TUTORIAL_STATE);
    expect(parseTutorialState(JSON.stringify({ version: 1, status: 'bogus' }))).toEqual(DEFAULT_TUTORIAL_STATE);
  });

  it('stores only status, last step and a timestamp (no personal or legal data)', async () => {
    startTutorial('first_run');
    await flush();
    const raw = JSON.parse(storage[TUTORIAL_STATE_KEY]);
    expect(Object.keys(raw).sort()).toEqual(['lastStepId', 'status', 'updatedAt', 'version']);
    for (const call of setItem.mock.calls) expect(call[0]).toBe(TUTORIAL_STATE_KEY);
  });
});

describe('auto-offer rules', () => {
  it('offers only after a first-run request or an interrupted tour', () => {
    expect(shouldAutoOfferTutorial({ pending: null, persistedStatus: 'not_started' })).toBe(false);
    expect(shouldAutoOfferTutorial({ pending: 'first_run', persistedStatus: 'not_started' })).toBe(true);
    expect(shouldAutoOfferTutorial({ pending: 'resume', persistedStatus: 'in_progress' })).toBe(true);
    expect(shouldAutoOfferTutorial({ pending: 'resume', persistedStatus: 'not_started' })).toBe(false);
  });

  it('never replays automatically after completion or skip', () => {
    for (const status of ['completed', 'skipped'] as const) {
      expect(shouldAutoOfferTutorial({ pending: 'first_run', persistedStatus: status })).toBe(false);
      expect(shouldAutoOfferTutorial({ pending: 'resume', persistedStatus: status })).toBe(false);
    }
  });

  it('consumes a pending first-run offer exactly once', async () => {
    requestFirstRunTutorial();
    expect(await consumePendingTutorial()).toBe(true);
    expect(useTutorialStore.getState().active).toBe(true);
    expect(useTutorialStore.getState().pendingAutoStart).toBeNull();
    expect(await consumePendingTutorial()).toBe(false);
  });

  it('does not start when the persisted tour was already completed', async () => {
    storage[TUTORIAL_STATE_KEY] = JSON.stringify({ version: 1, status: 'completed', lastStepId: 'finish', updatedAt: null });
    requestFirstRunTutorial();
    expect(await consumePendingTutorial()).toBe(false);
    expect(useTutorialStore.getState().active).toBe(false);
  });
});

describe('tour progression', () => {
  it('walks every mounted step and saves completion at the end', async () => {
    startTutorial('first_run');
    const count = useTutorialStore.getState().steps.length;
    for (let i = 0; i < count; i += 1) goToNextTutorialStep();
    await flush();
    expect(useTutorialStore.getState().active).toBe(false);
    expect(persisted().status).toBe('completed');
  });

  it('Back never goes before the first step', () => {
    expect(previousStepIndex(0)).toBe(0);
    expect(previousStepIndex(3)).toBe(2);
    expect(nextStepIndex(2, 3)).toBeNull();
    startTutorial('first_run');
    goToPreviousTutorialStep();
    expect(useTutorialStore.getState().stepIndex).toBe(0);
  });

  it('Skip saves skipped and closes the overlay', async () => {
    startTutorial('first_run');
    goToNextTutorialStep();
    skipTutorial();
    await flush();
    expect(useTutorialStore.getState().active).toBe(false);
    expect(persisted().status).toBe('skipped');
  });

  it('replay starts from the first step even after completion', async () => {
    storage[TUTORIAL_STATE_KEY] = JSON.stringify({ version: 1, status: 'completed', lastStepId: 'finish', updatedAt: null });
    startTutorial('replay');
    await flush();
    expect(useTutorialStore.getState().active).toBe(true);
    expect(useTutorialStore.getState().stepIndex).toBe(0);
    expect(useTutorialStore.getState().source).toBe('replay');
  });
});

describe('step registry', () => {
  it('follows the T1–T8 order with Start tour and Start exploring', () => {
    expect(TUTORIAL_STEPS.map((s) => s.code)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T5', 'T6', 'T7', 'T8']);
    expect(TUTORIAL_STEPS[0].primaryLabel).toBe('Start tour');
    expect(TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1].primaryLabel).toBe('Start exploring');
  });

  it('keeps Premium unmounted while the paywall runtime is off', () => {
    expect(isMvpSubscriptionAndPaywallEnabled()).toBe(false);
    expect(mountedTutorialSteps().some((s) => s.id === 'premium')).toBe(false);
  });

  it('never lets touches reach Share or contribution controls', () => {
    const byId = Object.fromEntries(TUTORIAL_STEPS.map((s) => [s.id, s]));
    expect(byId.share.interactive).toBe(false);
    expect(byId.contribute.interactive).toBe(false);
    expect(byId.result.interactive).toBe(false);
    expect(byId.account.interactive).toBe(false);
  });

  it('describes Share as demonstration-only and tells the user to continue with Next', () => {
    const byId = Object.fromEntries(TUTORIAL_STEPS.map((s) => [s.id, s]));
    expect(byId.share.body).toMatch(/demonstration only/i);
    expect(byId.share.body).toMatch(/tapping it will not open Share/i);
    expect(byId.share.body).toMatch(/Tap Next to continue/);
    expect(byId.share.body).toMatch(/after the tour/i);
    expect(byId.share.body).not.toMatch(/^Tap Share/i);
    expect(byId.share.fallbackBody).toMatch(/demonstration only/i);
  });

  it('describes Rated, Not Rated and Checking without any score number', () => {
    expect(resultStepBody('rated')).toBe(RESULT_STEP_BODY_BY_STATUS.rated);
    expect(resultStepBody('nr')).toBe(RESULT_STEP_BODY_BY_STATUS.nr);
    expect(resultStepBody('checking')).toBe(RESULT_STEP_BODY_BY_STATUS.checking);
    expect(resultStepBody(undefined)).toBe(RESULT_STEP_BODY_BY_STATUS.checking);
    expect(resultStepBody('something-else')).toBe(RESULT_STEP_BODY_BY_STATUS.checking);
    for (const body of Object.values(RESULT_STEP_BODY_BY_STATUS)) expect(body).not.toMatch(/\d/);
    expect(RESULT_STEP_BODY_BY_STATUS.nr).toMatch(/Not Rated/);
    expect(RESULT_STEP_BODY_BY_STATUS.checking).not.toMatch(/published/);
  });

  it('only describes a live contribution opportunity when one is actually on screen and enabled', () => {
    expect(contributeStepBody(true, true)).toMatch(/Nothing is sent until you review it and tap Submit/);
    expect(contributeStepBody(false, true)).toMatch(/isn’t offered for every product/);
    expect(contributeStepBody(true, false)).toMatch(/isn’t available in this version/);
    expect(contributeStepBody(false, false)).toMatch(/isn’t available in this version/);
  });
});

describe('spotlight geometry', () => {
  it('pads and clamps the hole to the screen', () => {
    expect(spotlightHole({ x: 2, y: 2, width: 50, height: 20 }, 400, 800)).toEqual({ x: 0, y: 0, width: 60, height: 30 });
    expect(spotlightHole({ x: 380, y: 790, width: 50, height: 50 }, 400, 800)).toEqual({ x: 372, y: 782, width: 28, height: 18 });
  });

  it('unions visible anchors and returns null when none are measurable', () => {
    expect(unionRect([])).toBeNull();
    expect(unionRect([{ x: 10, y: 10, width: 10, height: 10 }, { x: 30, y: 40, width: 10, height: 10 }])).toEqual({
      x: 10,
      y: 10,
      width: 30,
      height: 40,
    });
  });
});

describe('tutorial isolation (source contracts)', () => {
  const tutorialDir = path.join(REPO, 'src/tutorial');
  const sources = fs
    .readdirSync(tutorialDir)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ file: f, text: fs.readFileSync(path.join(tutorialDir, f), 'utf8') }));

  it('imports nothing that scores, admits evidence, purchases, shares or edits user data', () => {
    const forbidden = [
      /from '\.\.\/contributions?\//,
      /from '\.\.\/contributionDelight/,
      /from '\.\.\/lib\/rateability/,
      /from '\.\.\/utils\/trustScore/,
      /qonversion/i,
      /useSubscriptionStore/,
      /useFavouritesStore|useFavoritesStore/,
      /useScanStore/,
      /useSettingsStore/,
      /features\/sharing/,
      /\bShare\.share\b/,
      /Linking\.openURL/,
    ];
    for (const { file, text } of sources) {
      for (const pattern of forbidden) expect({ file, hit: pattern.test(text) }).toEqual({ file, hit: false });
    }
  });

  it('uses no hardcoded screen coordinates for targets', () => {
    const host = read('src/tutorial/TutorialHost.tsx');
    expect(host).toContain('measureInWindow');
    expect(read('src/tutorial/TutorialAnchor.tsx')).toContain('measureInWindow');
  });

  it('re-measures targets until a reveal scroll has settled instead of trusting one fixed delay', () => {
    const host = read('src/tutorial/TutorialHost.tsx');
    expect(host).toContain('measureWhenSettled(present.map((entry) => entry.measure))');
    expect(host).toMatch(/for \(let attempt = 0; attempt < STABLE_ATTEMPTS; attempt \+= 1\)/);
    expect(host).toContain('if (sameRects(last, next)) return next;');
  });

  it('gives a large target the overlapping card instead of a clipped one', () => {
    const host = read('src/tutorial/TutorialHost.tsx');
    expect(host).toContain('roomBeside >= MIN_CARD_HEIGHT');
  });

  it('labels illustrations as examples and shows no score number', () => {
    const illustrations = read('src/tutorial/TutorialIllustrations.tsx');
    expect(illustrations).toContain('TUTORIAL_EXAMPLE_LABEL');
    expect(illustrations).not.toMatch(/\b\d{1,3}\s*\/\s*100\b/);
  });

  it('is mounted at the root with the navigation ref, and replay lives in Help & Support', () => {
    const layout = read('app/_layout.tsx');
    expect(layout).toContain('ref={tutorialNavigationRef}');
    expect(layout).toContain('<TutorialHost />');
    const help = read('src/screens/account/HelpSupportScreen.tsx');
    expect(help).toContain("onPress={() => startTutorial('replay')}");
    expect(help).toContain("t('account.helpTakeTour')");
    const en = JSON.parse(read('src/i18n/locales/en.json'));
    expect(en.account.helpTakeTour).toBe('Take the tour again');
  });

  it('is requested only after legal acceptance succeeds', () => {
    const onboarding = read('app/onboarding.tsx');
    const guard = onboarding.indexOf('if (!result.ok) return false;');
    const request = onboarding.indexOf('requestFirstRunTutorial();', guard);
    expect(guard).toBeGreaterThan(-1);
    expect(request).toBeGreaterThan(guard);
  });

  it('registers the contribution anchor only when the governed menu offers actions', () => {
    const result = read('app/result/[barcode].tsx');
    const anchors = result.match(/<TutorialAnchor id="result\.contribute"[^\n]*/g) ?? [];
    expect(anchors.length).toBe(2);
    for (const tag of anchors) expect(tag).toContain('enabled={informationMenu.length > 0}');
  });

  it('pauses the tour for Enter Manually and contribution modals via the shared interruption contract', () => {
    const hook = read('src/tutorial/useTutorialModalInterruption.ts');
    expect(hook).toContain('setTutorialInterruption(reason, visible)');
    expect(hook).toContain('return () => setTutorialInterruption(reason, false)');
    expect(read('app/index.tsx')).toContain(
      'useTutorialModalInterruption(TUTORIAL_INTERRUPTION_MANUAL_ENTRY, showManualEntry)'
    );
    expect(read('app/result/[barcode].tsx')).toMatch(
      /useTutorialModalInterruption\(\s*TUTORIAL_INTERRUPTION_CONTRIBUTION,\s*contributionChoice != null \|\| packetContributionVisible\s*\)/
    );
    const host = read('src/tutorial/TutorialHost.tsx');
    expect(host).toContain('if (!step || interrupted) return null;');
    expect(host).toContain('interrupted');
  });
});

describe('modal interruptions', () => {
  it('hides and resumes without advancing the step', () => {
    startTutorial('replay');
    goToNextTutorialStep();
    expect(useTutorialStore.getState().stepIndex).toBe(1);
    setTutorialInterruption(TUTORIAL_INTERRUPTION_MANUAL_ENTRY, true);
    expect(tutorialInterrupted()).toBe(true);
    expect(useTutorialStore.getState().stepIndex).toBe(1);
    setTutorialInterruption(TUTORIAL_INTERRUPTION_CONTRIBUTION, true);
    setTutorialInterruption(TUTORIAL_INTERRUPTION_MANUAL_ENTRY, false);
    expect(tutorialInterrupted()).toBe(true);
    setTutorialInterruption(TUTORIAL_INTERRUPTION_CONTRIBUTION, false);
    expect(tutorialInterrupted()).toBe(false);
    expect(useTutorialStore.getState().stepIndex).toBe(1);
    expect(useTutorialStore.getState().active).toBe(true);
  });
});
