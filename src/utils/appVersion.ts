import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** Consumer-facing installed app version string (never hardcode in UI). */
export function getInstalledAppVersion(): string {
  const expoVersion =
    Constants.expoConfig?.version ||
    (Constants as { nativeAppVersion?: string }).nativeAppVersion ||
    Constants.nativeAppVersion;
  const version = typeof expoVersion === 'string' && expoVersion.trim() ? expoVersion.trim() : null;

  let build: string | null = null;
  if (Platform.OS === 'android') {
    const code = Constants.expoConfig?.android?.versionCode;
    if (typeof code === 'number' && Number.isFinite(code)) build = String(code);
  } else if (Platform.OS === 'ios') {
    const bn = Constants.expoConfig?.ios?.buildNumber;
    if (typeof bn === 'string' && bn.trim()) build = bn.trim();
  }

  if (version && build) return `${version} (${build})`;
  if (version) return version;
  return 'Unknown';
}
