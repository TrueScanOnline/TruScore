import fs from 'fs';
import path from 'path';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import en from '../../../i18n/locales/en.json';
import { getAppVersionInfo, getInstalledAppVersion } from '../../../utils/appVersion';
import {
  SUPPORT_EMAIL_SUBJECT,
  buildSupportMailto,
  isValidSupportEmail,
  openSupportEmail,
} from '../../../screens/account/supportContact';
import { getHelpTopics, splitParagraphs } from '../../../screens/account/helpTopics';
import { formatServingSize, formatVolume, formatWeight } from '../../../utils/units';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { MVP_RUNTIME } from '../../../config/mvpRuntimeGates';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
/** Source with comments removed, so scans target rendered code rather than documentation. */
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*\/\/.*$/gm, '');

function lookup(key: string): unknown {
  return key.split('.').reduce<any>((node, part) => (node == null ? undefined : node[part]), en);
}

const ctx = { appVersion: '10.0.0 (38)', platform: 'Android' };

describe('ACCOUNT-UX-02 Account Home', () => {
  const home = code('src/screens/account/AccountHomeScreen.tsx');

  it('shows truthful guest identity copy only', () => {
    expect(lookup('account.welcomeTitle')).toBe('Welcome to Rveel');
    expect(lookup('account.guestStatus')).toBe('Exploring as a guest');
    expect(lookup('account.guestDeviceExplanation')).toBe(
      'Your recent products and favourites are saved on this device.'
    );
    expect(home).toMatch(/account\.welcomeTitle/);
    expect(home).toMatch(/account\.guestStatus/);
    expect(home).not.toMatch(/contributor_credential|deviceId|getDeviceId|@[a-z]+\.(com|app)|email/i);
  });

  it('labels activity as recent products (capped history), not lifetime scans', () => {
    expect(lookup('account.recentProducts')).toBe('Recent products');
    expect(home).toMatch(/recentScans\.length/);
    expect(home).toMatch(/favorites\.length/);
    expect(home).not.toMatch(/account\.scans\b|Total scans|lifetime/i);
    const store = read('src/store/useScanStore.ts');
    expect(store).toMatch(/MAX_HISTORY_ITEMS = 100/);
  });

  it('activity cards open the existing History and Favourites destinations', () => {
    expect(home).toMatch(/navigate\('History', \{ screen: 'HistoryHome' \}\)/);
    expect(home).toMatch(/navigate\('Favourites', \{ screen: 'FavouritesHome' \}\)/);
    expect(home).toMatch(/chevron-forward/);
    expect(home).toMatch(/accessibilityRole="button"/);
  });

  it('keeps all four Your Rveel rows including unchanged Privacy & Data navigation', () => {
    for (const route of ['AppPreferences', 'PrivacyData', 'HelpSupport', 'AboutRveel']) {
      expect(home).toMatch(new RegExp(`navigate\\('${route}'\\)`));
    }
  });

  it('removes the visible membership placeholder and any purchase controls', () => {
    expect(home).not.toMatch(/membershipReserveNote|account-membership-dormant/);
    expect(lookup('account.membershipReserveNote')).toBeUndefined();
    expect(home).not.toMatch(/Premium|Upgrade|restorePurchases|Subscription|purchase/i);
    expect(MVP_RUNTIME.subscriptionAndPaywall).toBe(false);
  });
});

describe('ACCOUNT-UX-02 App Preferences', () => {
  const prefs = read('src/screens/account/AppPreferencesScreen.tsx');

  it('presents Language as English only with no selector', () => {
    expect(lookup('account.language')).toBe('Language');
    expect(lookup('account.languageEnglish')).toBe('English');
    expect(prefs).toMatch(/detail=\{t\('account\.languageEnglish'\)\}/);
    const languageRow = prefs.slice(prefs.indexOf('account-pref-language') - 200, prefs.indexOf('account-pref-language'));
    expect(languageRow).not.toMatch(/onPress/);
    expect(prefs).not.toMatch(/setLanguage|'es'|'fr'/);
  });

  it('uses a segmented Metric / Imperial control bound to useSettingsStore', () => {
    expect(prefs).toMatch(/AccountSegmentedControl/);
    expect(prefs).toMatch(/setUnits/);
    expect(prefs).not.toMatch(/Alert\.alert/);
    const control = read('src/components/account/AccountSegmentedControl.tsx');
    expect(control).toMatch(/accessibilityRole="radio"/);
    expect(control).toMatch(/checked: isSelected/);
  });

  it('dark mode is a switch row with no confirmation dialog', () => {
    expect(prefs).toMatch(/switchValue=\{!!darkMode\}/);
    expect(prefs).toMatch(/setDarkMode/);
    const row = read('src/components/account/AccountRow.tsx');
    expect(row).toMatch(/accessibilityRole=\{showSwitch \? 'switch'/);
    expect(row).toMatch(/checked: !!switchValue/);
  });

  it('describes Units exactly as implemented (kcal, sodium mg and per-100 basis unchanged)', () => {
    const footer = String(lookup('account.unitsFooter'));
    expect(footer).toMatch(/Energy \(kcal\), sodium \(mg\)/);
    expect(footer).not.toMatch(/all nutrition/i);
    const table = read('src/components/NutritionTable.tsx');
    expect(table).toMatch(/formatWeight\(numericValue, units\)/);
    expect(table).toMatch(/formatVolume\(mlValue, units\)/);
    expect(table).toMatch(/formatServingSize\(servingSize, units\)/);
    expect(table).toMatch(/`\$\{n\}\\u00A0mg`/);
    expect(table).toMatch(/`\$\{n\}\\u00A0kcal`/);
  });
});

describe('ACCOUNT-UX-02 Units display conversions', () => {
  it('converts mass, volume and serving size for Imperial and leaves Metric unchanged', () => {
    expect(formatWeight(10, 'imperial')).toBe('0.35 oz');
    expect(formatWeight(10, 'metric')).toBe('10.00 g');
    expect(formatVolume(250, 'imperial')).toBe('8.45 fl oz');
    expect(formatVolume(250, 'metric')).toBe('250.00 mL');
    expect(formatServingSize('30 g', 'imperial')).toBe('1.06 oz');
    expect(formatServingSize('30 g', 'metric')).toBe('30 g');
  });
});

describe('ACCOUNT-UX-02 preference persistence', () => {
  const store = AsyncStorage as unknown as { setItem: jest.Mock; getItem: jest.Mock };

  it('persists dark mode and units and restores them on the next launch', async () => {
    await useSettingsStore.getState().setDarkMode(true);
    await useSettingsStore.getState().setUnits('imperial');
    const saved = JSON.parse(store.setItem.mock.calls[store.setItem.mock.calls.length - 1][1]);
    expect(saved).toMatchObject({ darkMode: true, units: 'imperial', language: 'en' });

    useSettingsStore.setState({ darkMode: false, units: 'metric' });
    store.getItem.mockImplementation(async (key: string) =>
      key === '@truescan_settings' ? JSON.stringify({ ...saved, hasCompletedOnboarding: true }) : 'false'
    );
    await useSettingsStore.getState().initializeStore();
    expect(useSettingsStore.getState().darkMode).toBe(true);
    expect(useSettingsStore.getState().units).toBe('imperial');
    expect(useSettingsStore.getState().language).toBe('en');
  });
});

describe('ACCOUNT-UX-02 Help & Support', () => {
  const help = read('src/screens/account/HelpSupportScreen.tsx');

  it('offers the six required topics with copy in en.json', () => {
    const topics = getHelpTopics(true);
    expect(topics.map((t) => t.id)).toEqual([
      'gettingStarted',
      'scores',
      'nrConfidence',
      'productInfo',
      'contributions',
      'sharing',
    ]);
    for (const topic of topics) {
      expect(typeof lookup(topic.titleKey)).toBe('string');
      expect(splitParagraphs(String(lookup(topic.bodyKey))).length).toBeGreaterThan(0);
    }
  });

  it('contribution guidance follows the real guided-contribution gate', () => {
    expect(getHelpTopics(true)[4].bodyKey).toBe('account.help.contributionsBodyEnabled');
    expect(getHelpTopics(false)[4].bodyKey).toBe('account.help.contributionsBodyUnavailable');
    expect(read('src/screens/account/helpTopics.ts')).toMatch(/isGuidedContributionSubmitEnabled/);
  });

  it('uses expandable topics rather than alert modals', () => {
    expect(help).toMatch(/AccountDisclosure/);
    expect(help).not.toMatch(/Alert\.alert\(t\('account\.help\./);
    expect(read('src/components/account/AccountDisclosure.tsx')).toMatch(/accessibilityState=\{\{ expanded \}\}/);
  });

  it('explains NR as not a negative assessment and four pillars by consumer name', () => {
    const nr = String(lookup('account.help.nrConfidenceBody'));
    expect(nr).toMatch(/UnRevealed\?/);
    expect(nr).toMatch(/NR is not a negative assessment/);
    expect(nr).toMatch(/High, Moderate or Limited/);
    const scores = String(lookup('account.help.scoresBody'));
    for (const p of ['Body', 'Planet', 'Claims', 'Transparency']) expect(scores).toMatch(new RegExp(`• ${p} —`));
    expect(scores).not.toMatch(/Ethics|Open —|Nutri-Score A=25/);
  });

  it('help and about copy avoids guarantee, verification and medical-advice overclaims', () => {
    const all = JSON.stringify(lookup('account'));
    expect(all).not.toMatch(/guarantee|independently verif(y|ies) every|safe to eat|we verify|certified by Rveel/i);
    expect(all).not.toMatch(/(?<!not )medical advice(?! )/i);
    expect(String(lookup('account.help.productInfoBody'))).toMatch(/doesn't prove/);
    expect(String(lookup('account.help.scoresBody'))).toMatch(/not medical, dietary or safety advice/);
  });

  it('sharing guidance distinguishes clickable preview from static image', () => {
    const sharing = String(lookup('account.help.sharingBody'));
    expect(sharing).toMatch(/Clickable product preview/);
    expect(sharing).toMatch(/image itself isn't clickable/);
  });

  it('shows an Email Support action only for a configured support inbox', () => {
    expect(help).toMatch(/isValidSupportEmail\(productIdentity\.supportEmail\)/);
    expect(help).toMatch(/account-help-email"/);
    expect(help).toMatch(/account-help-email-unconfigured/);
    expect(help).not.toMatch(/truescan\.app|support@/);
  });
});

describe('ACCOUNT-UX-02 support email flow', () => {
  it('validates configured addresses', () => {
    expect(isValidSupportEmail('help@rveel.example')).toBe(true);
    expect(isValidSupportEmail('')).toBe(false);
    expect(isValidSupportEmail('not-an-email')).toBe(false);
    expect(isValidSupportEmail(undefined)).toBe(false);
  });

  it('builds a mailto with a Rveel subject and no identifiers', () => {
    const url = buildSupportMailto('help@rveel.example', ctx);
    expect(url.startsWith('mailto:help@rveel.example?subject=')).toBe(true);
    expect(decodeURIComponent(url)).toContain(SUPPORT_EMAIL_SUBJECT);
    expect(decodeURIComponent(url)).toContain('App version: 10.0.0 (38)');
    expect(decodeURIComponent(url)).not.toMatch(/device id|contributor/i);
  });

  it('opens the mail app when available', async () => {
    const openURL = jest.fn().mockResolvedValue(undefined);
    await expect(openSupportEmail('help@rveel.example', { openURL }, ctx)).resolves.toBe('opened');
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('reports no mail app instead of throwing', async () => {
    const openURL = jest.fn().mockRejectedValue(new Error('No Activity found'));
    await expect(openSupportEmail('help@rveel.example', { openURL }, ctx)).resolves.toBe('no-mail-app');
  });

  it('never opens anything when no inbox is configured', async () => {
    const openURL = jest.fn();
    await expect(openSupportEmail('', { openURL }, ctx)).resolves.toBe('not-configured');
    expect(openURL).not.toHaveBeenCalled();
  });
});

describe('ACCOUNT-UX-02 About Rveel', () => {
  const about = code('src/screens/account/AboutRveelScreen.tsx');
  const C = Constants as any;
  const original = { env: C.executionEnvironment, config: C.expoConfig, platform: C.platform };

  afterEach(() => {
    C.executionEnvironment = original.env;
    C.expoConfig = original.config;
    C.platform = original.platform;
  });

  it('Expo Go shows the project version without borrowing a native build number', () => {
    C.executionEnvironment = 'storeClient';
    C.expoConfig = { version: '10.0.0', android: { versionCode: 38 }, ios: { buildNumber: '64' } };
    const info = getAppVersionInfo();
    expect(info).toMatchObject({ runtime: 'expoGo', version: '10.0.0', build: null, display: '10.0.0' });
  });

  it('native builds show the binary build number', () => {
    C.executionEnvironment = 'standalone';
    C.expoConfig = { version: '10.0.0', android: { versionCode: 38 }, ios: { buildNumber: '64' } };
    C.platform = { ios: { buildNumber: '71' }, android: { versionCode: 41 } };
    const info = getAppVersionInfo();
    expect(info.runtime).toBe('native');
    expect(info.version).toBe('10.0.0');
    expect(['71', '41']).toContain(info.build);
    expect(getInstalledAppVersion()).toBe(`10.0.0 (${info.build})`);
  });

  it('falls back to Unknown rather than a hardcoded version', () => {
    C.executionEnvironment = 'standalone';
    C.expoConfig = {};
    C.platform = {};
    expect(getInstalledAppVersion()).toBe('Unknown');
    expect(about).not.toMatch(/1\.0\.0/);
  });

  it('labels Expo Go runtime and explains the four pillars by consumer name', () => {
    expect(about).toMatch(/version\.runtime === 'expoGo'/);
    expect(about).toMatch(/consumerPillarLabel/);
    for (const k of ['pillarBody', 'pillarPlanet', 'pillarClaims', 'pillarTransparency']) {
      expect(typeof lookup(`account.${k}`)).toBe('string');
    }
  });

  it('distinguishes catalogue, packaging, community and Rveel sources without endorsement', () => {
    for (const k of ['sourceCatalogue', 'sourcePackaging', 'sourceCommunity', 'sourceRveel']) {
      expect(typeof lookup(`account.${k}`)).toBe('string');
    }
    expect(String(lookup('account.sourcesFooter'))).toMatch(/do not endorse Rveel/);
    expect(String(lookup('account.sourceCatalogueBody'))).toMatch(/Open Food Facts.*ODbL/);
    expect(String(lookup('account.openSourceBody'))).toMatch(/not a complete list/);
  });

  it('does not show legal placeholders or open truescan.app policy links', () => {
    expect(about).not.toMatch(/legalDocuments|legalDocumentsDeferred|Linking\.openURL/);
    expect(about).not.toMatch(/privacyPolicyUrl|termsOfServiceUrl/);
    expect(lookup('account.legalDocuments')).toBeUndefined();
    expect(about).not.toMatch(/Premium|Upgrade|Subscription/);
  });
});

describe('ACCOUNT-UX-02 shared layout', () => {
  it('shell header is safe-area aware instead of fixed top padding', () => {
    const shell = read('src/components/account/AccountScreenShell.tsx');
    expect(shell).toMatch(/paddingTop: insets\.top \+ 8/);
    expect(shell).not.toMatch(/paddingTop: 50/);
    expect(shell).toMatch(/accessibilityRole="header"/);
  });

  it('Privacy & Data still renders with the separate-card (non-grouped) layout', () => {
    const privacy = read('src/screens/account/PrivacyDataScreen.tsx');
    expect(privacy).not.toMatch(/grouped/);
    const section = read('src/components/account/AccountSection.tsx');
    expect(section).toMatch(/grouped = false/);
  });
});
