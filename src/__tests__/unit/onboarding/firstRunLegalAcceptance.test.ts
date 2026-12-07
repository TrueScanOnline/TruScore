import * as fs from 'fs';
import * as path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSettingsStore } from '../../../store/useSettingsStore';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const getItem = AsyncStorage.getItem as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;

const ACCEPTED_AT = '2026-12-07T10:00:00.000Z';

describe('completeFirstRunWithLegalAcceptance', () => {
  let store: Record<string, string>;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    store = {};
    setItem.mockImplementation(async (key: string, value: string) => {
      store[key] = value;
    });
    getItem.mockImplementation(async (key: string) => store[key] ?? null);
    useSettingsStore.setState({
      hasCompletedOnboarding: false,
      legalDisclaimersAcceptedAt: null,
      darkMode: true,
      units: 'imperial',
    });
  });

  afterEach(() => {
    (console.error as jest.Mock).mockRestore?.();
  });

  it('persists acceptance and onboarding completion together, then updates state', async () => {
    const result = await useSettingsStore.getState().completeFirstRunWithLegalAcceptance(ACCEPTED_AT);
    expect(result).toEqual({ ok: true });
    const saved = JSON.parse(store['@truescan_settings']);
    expect(saved.hasCompletedOnboarding).toBe(true);
    expect(saved.legalDisclaimersAcceptedAt).toBe(ACCEPTED_AT);
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(true);
    expect(useSettingsStore.getState().legalDisclaimersAcceptedAt).toBe(ACCEPTED_AT);
  });

  it('keeps existing preferences when saving acceptance', async () => {
    await useSettingsStore.getState().completeFirstRunWithLegalAcceptance(ACCEPTED_AT);
    const saved = JSON.parse(store['@truescan_settings']);
    expect(saved.darkMode).toBe(true);
    expect(saved.units).toBe('imperial');
  });

  it('does not complete onboarding when the write fails', async () => {
    setItem.mockRejectedValueOnce(new Error('disk full'));
    const result = await useSettingsStore.getState().completeFirstRunWithLegalAcceptance(ACCEPTED_AT);
    expect(result).toEqual({ ok: false, reason: 'storage_failed' });
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(false);
    expect(useSettingsStore.getState().legalDisclaimersAcceptedAt).toBeNull();
  });

  it('does not complete onboarding when the saved value cannot be read back', async () => {
    getItem.mockResolvedValueOnce(null);
    const result = await useSettingsStore.getState().completeFirstRunWithLegalAcceptance(ACCEPTED_AT);
    expect(result).toEqual({ ok: false, reason: 'storage_failed' });
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(false);
  });

  it('rejects an invalid timestamp without writing', async () => {
    const result = await useSettingsStore.getState().completeFirstRunWithLegalAcceptance('not-a-date');
    expect(result).toEqual({ ok: false, reason: 'invalid_timestamp' });
    expect(setItem).not.toHaveBeenCalled();
    expect(useSettingsStore.getState().hasCompletedOnboarding).toBe(false);
  });
});

describe('Legal acknowledgement step contract', () => {
  const step = read('src/components/productLegal/OnboardingLegalAcceptanceStep.tsx');

  it('starts with both boxes unticked and requires both before Continue', () => {
    expect(step).toContain('const [disclaimerAck, setDisclaimerAck] = useState(false);');
    expect(step).toContain('const [dataLimitationsAck, setDataLimitationsAck] = useState(false);');
    expect(step).toContain('const canContinue = disclaimerAck && dataLimitationsAck && !saving;');
    expect(step).toMatch(/if \(!disclaimerAck \|\| !dataLimitationsAck \|\| savingRef\.current\) return;/);
    expect(step).toMatch(/disabled=\{!canContinue\}/);
  });

  it('keeps the two acknowledgements independent', () => {
    expect(step).toContain('onPress={() => setDisclaimerAck(!disclaimerAck)}');
    expect(step).toContain('onPress={() => setDataLimitationsAck(!dataLimitationsAck)}');
    expect(step).toContain('testID="onboarding-legal-disclaimer-checkbox"');
    expect(step).toContain('testID="onboarding-legal-data-limitations-checkbox"');
  });

  it('Android back on the legal step returns to the welcome instead of leaving the app', () => {
    const onboarding = read('app/onboarding.tsx');
    expect(onboarding).toMatch(
      /if \(phase !== 'legal'\) return undefined;\s*const sub = BackHandler\.addEventListener\('hardwareBackPress', \(\) => \{\s*setPhase\('welcome'\);\s*return true;/
    );
  });

  it('reports a failed save honestly and stays on the step', () => {
    expect(step).toContain("t('onboarding.legalStepSaveFailed')");
    expect(step).toContain('accessibilityRole="alert"');
    const en = JSON.parse(read('src/i18n/locales/en.json'));
    expect(typeof en.onboarding.legalStepSaveFailed).toBe('string');
    expect(en.onboarding.legalStepSaveFailed.length).toBeGreaterThan(10);
  });
});

describe('Existing users are not re-onboarded', () => {
  const layout = read('app/_layout.tsx');

  it('keeps the initial route driven by the persisted onboarding flag', () => {
    expect(layout).toContain("const initialRouteName = hasCompletedOnboarding ? 'Main' : 'Onboarding';");
    expect(layout).toContain('initialRouteName={initialRouteName}');
  });
});
