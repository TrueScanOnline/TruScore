import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from '../i18n';
import {
  isMvpEnabledUiLocale,
  resolveMvpUiLocale,
  type MvpEnabledUiLocale,
} from '../config/mvpRuntimeGates';

export type PlanetPackagingMarketSetting = 'auto' | 'AU' | 'NZ';

export type FirstRunAcceptanceResult = { ok: true } | { ok: false; reason: 'invalid_timestamp' | 'storage_failed' };

interface SettingsStore {
  hasCompletedOnboarding: boolean;
  /** ISO timestamp when user acknowledged legal disclaimers during onboarding; null if not yet accepted */
  legalDisclaimersAcceptedAt: string | null;
  darkMode: boolean;
  /** MVP-active UI locale (English only). Persisted es/fr values are coerced to en. */
  language: MvpEnabledUiLocale;
  units: 'metric' | 'imperial';
  analyticsEnabled: boolean;
  /**
   * UAT-only local Score diagnostics toggle. Meaningful only when
   * EXPO_PUBLIC_SCORE_DIAGNOSTICS === '1'. Default Off for near-consumer parity.
   */
  scoreDiagnosticsEnabled: boolean;
  /**
   * When AU/NZ, Planet packaging fallback (Eco-Score absent) uses that kerbside ruleset.
   * `auto` uses product.true_scan_market if present, else device locale / defaults (see planetPackagingFallback).
   */
  planetPackagingMarket: PlanetPackagingMarketSetting;
  /**
   * First-run entry: persists legal acceptance and onboarding completion in one verified write.
   * On any storage failure the in-memory state is restored and `{ ok: false }` is returned,
   * so the caller must not proceed into the app.
   */
  completeFirstRunWithLegalAcceptance: (acceptedAt: string) => Promise<FirstRunAcceptanceResult>;
  setHasCompletedOnboarding: (value: boolean) => Promise<void>;
  setLegalDisclaimersAcceptedAt: (value: string | null) => Promise<void>;
  setDarkMode: (value: boolean) => Promise<void>;
  setLanguage: (value: string) => Promise<void>;
  setUnits: (value: 'metric' | 'imperial') => Promise<void>;
  setAnalyticsEnabled: (value: boolean) => Promise<void>;
  setScoreDiagnosticsEnabled: (value: boolean) => Promise<void>;
  setPlanetPackagingMarket: (value: PlanetPackagingMarketSetting) => Promise<void>;
  initializeStore: () => Promise<void>;
}

const STORAGE_KEY = '@truescan_settings';
const FIRST_LAUNCH_KEY = '@truescan_first_launch';

const defaultSettings = {
  hasCompletedOnboarding: false,
  legalDisclaimersAcceptedAt: null as string | null,
  darkMode: false,
  language: 'en' as const,
  units: 'metric' as const,
  analyticsEnabled: false,
  scoreDiagnosticsEnabled: false,
  planetPackagingMarket: 'auto' as PlanetPackagingMarketSetting,
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  // Start with defaults - will be overridden by initializeStore if stored values exist
  hasCompletedOnboarding: false,
  legalDisclaimersAcceptedAt: null,
  darkMode: false,
  language: 'en' as const,
  units: 'metric' as const,
  analyticsEnabled: false,
  scoreDiagnosticsEnabled: false,
  planetPackagingMarket: 'auto' as PlanetPackagingMarketSetting,

  completeFirstRunWithLegalAcceptance: async (acceptedAt) => {
    if (typeof acceptedAt !== 'string' || Number.isNaN(Date.parse(acceptedAt))) {
      return { ok: false, reason: 'invalid_timestamp' };
    }
    const previous = {
      hasCompletedOnboarding: get().hasCompletedOnboarding,
      legalDisclaimersAcceptedAt: get().legalDisclaimersAcceptedAt,
    };
    try {
      const next = { ...settingsSnapshot(), hasCompletedOnboarding: true, legalDisclaimersAcceptedAt: acceptedAt };
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) : null;
      if (
        !parsed ||
        parsed.hasCompletedOnboarding !== true ||
        parsed.legalDisclaimersAcceptedAt !== acceptedAt
      ) {
        throw new Error('first-run acceptance did not read back');
      }
      set({ hasCompletedOnboarding: true, legalDisclaimersAcceptedAt: acceptedAt });
      return { ok: true };
    } catch (error) {
      console.error('[SettingsStore] First-run acceptance was not saved:', error);
      set(previous);
      return { ok: false, reason: 'storage_failed' };
    }
  },

  setHasCompletedOnboarding: async (value) => {
    console.log('[SettingsStore] Setting hasCompletedOnboarding to:', value);
    set({ hasCompletedOnboarding: value });
    await saveSettings();
    console.log('[SettingsStore] After save, state:', get().hasCompletedOnboarding);
  },

  setLegalDisclaimersAcceptedAt: async (value) => {
    set({ legalDisclaimersAcceptedAt: value });
    await saveSettings();
  },

  setDarkMode: async (value) => {
    set({ darkMode: value });
    await saveSettings();
  },

  setLanguage: async (value) => {
    const next = isMvpEnabledUiLocale(value) ? value : resolveMvpUiLocale(value);
    set({ language: next });
    i18n.changeLanguage(next);
    await saveSettings();
  },

  setUnits: async (value) => {
    set({ units: value });
    await saveSettings();
  },

  setAnalyticsEnabled: async (value) => {
    set({ analyticsEnabled: value });
    await saveSettings();
  },

  setScoreDiagnosticsEnabled: async (value) => {
    set({ scoreDiagnosticsEnabled: value });
    await saveSettings();
  },

  setPlanetPackagingMarket: async (value) => {
    set({ planetPackagingMarket: value });
    await saveSettings();
  },

  initializeStore: async () => {
    try {
      console.log('[SettingsStore] Starting initialization...');
      
      // Check if this is the very first app launch ever
      const firstLaunch = await AsyncStorage.getItem(FIRST_LAUNCH_KEY);
      console.log('[SettingsStore] First launch check:', firstLaunch);
      
      // Also check if settings exist
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      console.log('[SettingsStore] Stored settings check:', stored ? 'exists' : 'null');
      
      // TRUE FIRST LAUNCH: No first launch flag AND no stored settings
      if (firstLaunch === null && !stored) {
        // This is the FIRST EVER app launch - mark it and ensure onboarding shows
        console.log('[SettingsStore] ⭐⭐ TRUE FIRST APP LAUNCH DETECTED (no flag, no settings) - Onboarding will show');
        await AsyncStorage.setItem(FIRST_LAUNCH_KEY, 'false'); // Mark that we've launched at least once
        // Use defaults (hasCompletedOnboarding = false) so onboarding shows
        set(defaultSettings);
        console.log('[SettingsStore] Set defaults for first launch. hasCompletedOnboarding:', defaultSettings.hasCompletedOnboarding);
        return; // Exit early - onboarding will show
      }
      
      // POTENTIAL FIRST LAUNCH: First launch flag exists but no settings stored
      // This can happen in development when data is cleared
      if (firstLaunch !== null && !stored) {
        console.log('[SettingsStore] ⚠️ First launch flag exists but no settings found - treating as first launch');
        // Reset first launch flag to allow fresh start
        await AsyncStorage.removeItem(FIRST_LAUNCH_KEY);
        console.log('[SettingsStore] Cleared first launch flag. Using defaults (onboarding will show).');
        set(defaultSettings);
        console.log('[SettingsStore] Set defaults. hasCompletedOnboarding:', defaultSettings.hasCompletedOnboarding);
        return; // Exit early - onboarding will show
      }
      
      // Not first launch - load stored settings
      if (stored) {
        const parsed = JSON.parse(stored);
        console.log('[SettingsStore] Parsed JSON:', parsed);
        
        // CRITICAL: Only trust hasCompletedOnboarding if it's explicitly stored
        // If it's missing from stored data, default to false (show onboarding)
        let hasCompletedOnboarding = defaultSettings.hasCompletedOnboarding;
        if ('hasCompletedOnboarding' in parsed && typeof parsed.hasCompletedOnboarding === 'boolean') {
          hasCompletedOnboarding = parsed.hasCompletedOnboarding;
        } else {
          console.log('[SettingsStore] hasCompletedOnboarding not found or invalid in stored data. Defaulting to false (show onboarding).');
        }
        
        // Merge with defaults, but ensure hasCompletedOnboarding is explicitly set
        let legalDisclaimersAcceptedAt = defaultSettings.legalDisclaimersAcceptedAt;
        if (
          'legalDisclaimersAcceptedAt' in parsed &&
          (typeof parsed.legalDisclaimersAcceptedAt === 'string' ||
            parsed.legalDisclaimersAcceptedAt === null)
        ) {
          legalDisclaimersAcceptedAt = parsed.legalDisclaimersAcceptedAt;
        }

        let planetPackagingMarket: PlanetPackagingMarketSetting = defaultSettings.planetPackagingMarket;
        if (
          'planetPackagingMarket' in parsed &&
          (parsed.planetPackagingMarket === 'auto' ||
            parsed.planetPackagingMarket === 'AU' ||
            parsed.planetPackagingMarket === 'NZ')
        ) {
          planetPackagingMarket = parsed.planetPackagingMarket;
        }

        const settings = { 
          ...defaultSettings, 
          ...parsed,
          hasCompletedOnboarding, // Explicitly use our checked value
          legalDisclaimersAcceptedAt,
          planetPackagingMarket,
          // MVP English-only: coerce any persisted es/fr (or other) to en.
          language: resolveMvpUiLocale(
            typeof parsed.language === 'string' ? parsed.language : defaultSettings.language
          ),
        };
        
        console.log('[SettingsStore] Final merged settings:', {
          hasCompletedOnboarding: settings.hasCompletedOnboarding,
          type: typeof settings.hasCompletedOnboarding,
          rawValue: parsed.hasCompletedOnboarding,
          wasInStorage: 'hasCompletedOnboarding' in parsed,
          allSettings: settings,
        });
        
        set(settings);
        
        // Initialize i18n with MVP-active locale only
        i18n.changeLanguage(settings.language);
      } else {
        // No stored settings - use defaults (hasCompletedOnboarding = false, so onboarding will show)
        console.log('[SettingsStore] No stored settings found. Using defaults:', defaultSettings);
        console.log('[SettingsStore] Default hasCompletedOnboarding:', defaultSettings.hasCompletedOnboarding);
        set(defaultSettings);
      }
    } catch (error) {
      console.error('[SettingsStore] Failed to load settings:', error);
      // On error, use defaults (hasCompletedOnboarding = false, so onboarding will show)
      console.log('[SettingsStore] Error occurred, using defaults:', defaultSettings);
      set(defaultSettings);
    }
  },
}));

function settingsSnapshot() {
  const state = useSettingsStore.getState();
  return {
    hasCompletedOnboarding: state.hasCompletedOnboarding,
    legalDisclaimersAcceptedAt: state.legalDisclaimersAcceptedAt,
    darkMode: state.darkMode,
    language: state.language,
    units: state.units,
    analyticsEnabled: state.analyticsEnabled,
    planetPackagingMarket: state.planetPackagingMarket,
  };
}

async function saveSettings() {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settingsSnapshot()));
  } catch (error) {
    console.error('Failed to save settings:', error);
  }
}

