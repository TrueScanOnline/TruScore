import fs from 'fs';
import path from 'path';
import { MVP_RUNTIME, isMvpSubscriptionAndPaywallEnabled } from '../../../config/mvpRuntimeGates';
import { ENABLE_PREMIUM_GATING } from '../../../utils/premiumFeatures';
import { getInstalledAppVersion } from '../../../utils/appVersion';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Account MVP contracts (GREEN presentation)', () => {
  it('keeps subscription and premium gates off', () => {
    expect(MVP_RUNTIME.subscriptionAndPaywall).toBe(false);
    expect(isMvpSubscriptionAndPaywallEnabled()).toBe(false);
    expect(ENABLE_PREMIUM_GATING).toBe(false);
  });

  it('registers Account label and person icon on the Settings tab route', () => {
    const tabs = read('src/navigation/AppTabs.tsx');
    expect(tabs).toMatch(/name="Settings"/);
    expect(tabs).toMatch(/t\('tabs\.account'\)/);
    expect(tabs).toMatch(/person-outline/);
    expect(tabs).toMatch(/AccountStackNavigator/);
    expect(tabs).not.toMatch(/from '\.\.\/\.\.\/app\/profile'/);
  });

  it('does not mount purchase or restore CTAs on Account home', () => {
    const home = read('src/screens/account/AccountHomeScreen.tsx');
    expect(home).not.toMatch(/Upgrade to Premium|restorePurchases|navigate\('Subscription'\)/);
    // ACCOUNT-UX-02: visible membership placeholder removed; the integration point is the gate itself.
    expect(home).not.toMatch(/membershipReserveNote|account-membership-dormant/);
    expect(home).toMatch(/MVP_RUNTIME\.subscriptionAndPaywall/);
    expect(home).toMatch(/account\.guestStatus/);
  });

  it('Privacy & Data copy is unchanged', () => {
    const en = JSON.parse(read('src/i18n/locales/en.json'));
    expect(en.account.privacyData).toBe('Privacy & Data');
    expect(en.account.privacyLocalOnlyNote).toBe(
      'These controls manage information stored on this device. They do not delete server evidence records or contribution history.'
    );
    expect(en.account.localClearSection).toBe('Clear local data');
    expect(en.account.clearHistorySubtitle).toBe('Removes scan history saved on this device');
    expect(en.account.clearFavouritesSubtitle).toBe('Removes favourites saved on this device');
    expect(en.account.clearCacheSubtitle).toBe('Removes cached product pages on this device');
    expect(en.account.contributorIdentityPreservedNote).toBe(
      'Clearing local history, favourites or cache does not remove Evidence Authority contributor credentials, the evidence outbox, or admitted contribution identity on this device.'
    );
  });

  it('Privacy clears use store/cache APIs only and document EA preservation', () => {
    const privacy = read('src/screens/account/PrivacyDataScreen.tsx');
    expect(privacy).toMatch(/clearHistory/);
    expect(privacy).toMatch(/clearFavorites/);
    expect(privacy).toMatch(/clearCache/);
    expect(privacy).not.toMatch(/contributor_credential|OUTBOX_KEY|@rveel_evidence/);
    expect(privacy).toMatch(/contributorIdentityPreservedNote/);
    expect(privacy).not.toMatch(/Delete Account|deleteAccount/);
  });

  it('App Preferences uses useSettingsStore and omits misleading analytics control', () => {
    const prefs = read('src/screens/account/AppPreferencesScreen.tsx');
    expect(prefs).toMatch(/useSettingsStore/);
    expect(prefs).toMatch(/setDarkMode/);
    expect(prefs).toMatch(/setUnits/);
    expect(prefs).not.toMatch(/setAnalyticsEnabled|settings\.analytics/);
  });

  it('About uses installed version helper and does not open broken legal URLs', () => {
    const about = read('src/screens/account/AboutRveelScreen.tsx');
    expect(about).toMatch(/getAppVersionInfo|getInstalledAppVersion/);
    expect(about).toMatch(/from '\.\.\/\.\.\/utils\/appVersion'/);
    expect(about).not.toMatch(/privacyPolicyUrl|termsOfServiceUrl|Linking\.openURL/);
    // ACCOUNT-UX-02: disabled legal placeholder row removed from consumer UI.
    expect(about).not.toMatch(/legalDocumentsDeferred/);
    expect(getInstalledAppVersion().length).toBeGreaterThan(0);
  });

  it('does not import historical Account branch modules by path that are absent', () => {
    expect(fs.existsSync(path.join(root, 'src/navigation/AccountStack.tsx'))).toBe(true);
    // Historical-only helpers must stay absent on this branch tip
    expect(fs.existsSync(path.join(root, 'src/utils/legalDestinations.ts'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/utils/accountTrustContent.ts'))).toBe(false);
  });
});
