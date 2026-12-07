/**
 * SH-15 — honest handoff / telemetry semantics for SHARE.
 * Opening a share sheet is not verified recipient delivery.
 */

export type ShareHandoffIntent = 'link' | 'image' | 'copy' | 'platform';

/**
 * Whether the outbound handoff itself carried a clickable HTTPS product URL
 * to a recipient (or clipboard for copy). Image-only PNG handoffs do not.
 */
export function handoffIncludesDeliveredUrl(intent: ShareHandoffIntent): boolean {
  return intent === 'link' || intent === 'copy' || intent === 'platform';
}

/**
 * expo-sharing shareAsync resolves when the sheet closes without proving
 * the user completed a send, or that a recipient received anything.
 */
export function imageOnlyShareAsyncOutcome(): 'unknown' {
  return 'unknown';
}

/**
 * Existing Expo Go / RN facilities:
 * - Sharing.shareAsync: image file only (no caption/URL field)
 * - Share.share: text/URL message (no reliable image stream on Android Expo Go)
 * Combined PNG + clickable URL in one OS handoff is therefore not claimed.
 */
export const COMBINED_IMAGE_PLUS_URL_SUPPORTED = false as const;

export const COMBINED_IMAGE_PLUS_URL_NOTE =
  'Expo Sharing is image-only; React Native Share is text/URL. Combined image+URL is not reliably supported without additional native share APIs.';
