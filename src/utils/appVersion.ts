import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type AppRuntime = 'expoGo' | 'native';

export type AppVersionInfo = {
  /** Rveel app version from the project config, e.g. "10.0.0". Null when unavailable. */
  version: string | null;
  /** Native build number (Android versionCode / iOS buildNumber). Never set inside Expo Go. */
  build: string | null;
  runtime: AppRuntime;
  /** Consumer display string, e.g. "10.0.0 (38)". */
  display: string;
};

function nonEmpty(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string' && value.trim()) return value.trim();
  return null;
}

/**
 * Expo Go runs the project JS inside the Expo Go binary, so its native version/build
 * belong to Expo Go, not Rveel. Only the project version is meaningful there.
 */
export function getAppVersionInfo(): AppVersionInfo {
  const runtime: AppRuntime = Constants.executionEnvironment === 'storeClient' ? 'expoGo' : 'native';
  const version = nonEmpty(Constants.expoConfig?.version);

  let build: string | null = null;
  if (runtime === 'native') {
    const platform = (Constants as { platform?: { android?: { versionCode?: unknown }; ios?: { buildNumber?: unknown } } })
      .platform;
    if (Platform.OS === 'android') {
      build = nonEmpty(platform?.android?.versionCode) ?? nonEmpty(Constants.expoConfig?.android?.versionCode);
    } else if (Platform.OS === 'ios') {
      build = nonEmpty(platform?.ios?.buildNumber) ?? nonEmpty(Constants.expoConfig?.ios?.buildNumber);
    }
  }

  const display = version ? (build ? `${version} (${build})` : version) : 'Unknown';
  return { version, build, runtime, display };
}

/** Consumer-facing app version string (never hardcode in UI). */
export function getInstalledAppVersion(): string {
  return getAppVersionInfo().display;
}
