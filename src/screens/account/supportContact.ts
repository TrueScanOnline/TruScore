export const SUPPORT_EMAIL_SUBJECT = 'Rveel app support';

export type SupportEmailContext = {
  appVersion: string;
  platform: string;
};

export type SupportEmailOutcome = 'opened' | 'not-configured' | 'no-mail-app';

/** Minimal Linking surface so the flow is testable without React Native. */
export type MailLinker = {
  openURL: (url: string) => Promise<unknown>;
};

export function isValidSupportEmail(email: string | null | undefined): email is string {
  if (typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Body carries app version and platform only; no device, contributor or account identifiers. */
export function buildSupportMailto(email: string, context: SupportEmailContext): string {
  const body = `\n\n---\nApp version: ${context.appVersion}\nPlatform: ${context.platform}`;
  return `mailto:${email.trim()}?subject=${encodeURIComponent(SUPPORT_EMAIL_SUBJECT)}&body=${encodeURIComponent(body)}`;
}

/**
 * Opens the device mail composer. Calls openURL directly: on Android 11+ canOpenURL
 * returns false for mailto unless the manifest declares a matching <queries> entry.
 */
export async function openSupportEmail(
  email: string | null | undefined,
  linker: MailLinker,
  context: SupportEmailContext
): Promise<SupportEmailOutcome> {
  if (!isValidSupportEmail(email)) return 'not-configured';
  try {
    await linker.openURL(buildSupportMailto(email, context));
    return 'opened';
  } catch {
    return 'no-mail-app';
  }
}
