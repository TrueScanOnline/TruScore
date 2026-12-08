/**
 * Interim recovery contact: opens the device mail composer when a verified
 * Rveel support inbox is configured. Never claims submission success.
 * Does not admit evidence or mutate product identity.
 */

import { isValidSupportEmail, type MailLinker, type SupportEmailOutcome } from '../../screens/account/supportContact';

export const PRODUCT_DETAILS_EMAIL_SUBJECT = 'Rveel product details';

export function buildProductDetailsMailto(
  email: string,
  options: { barcode: string; note?: string }
): string {
  const note = (options.note || '').trim();
  const body = [
    'Hello Rveel,',
    '',
    'I would like to share packaging details for a product that was not found (or had limited information) in the app.',
    '',
    `Barcode: ${options.barcode}`,
    note ? `Notes: ${note}` : 'Notes: (optional — add product name, brand, or other packaging details)',
    '',
    'I understand these details are suggestions from me and are not verified product facts until Rveel reviews them.',
    '',
    'Thank you.',
  ].join('\n');
  return `mailto:${email.trim()}?subject=${encodeURIComponent(PRODUCT_DETAILS_EMAIL_SUBJECT)}&body=${encodeURIComponent(body)}`;
}

export async function openProductDetailsEmail(
  email: string | null | undefined,
  linker: MailLinker,
  options: { barcode: string; note?: string }
): Promise<SupportEmailOutcome> {
  if (!isValidSupportEmail(email)) return 'not-configured';
  const barcode = typeof options.barcode === 'string' ? options.barcode.trim() : '';
  if (!barcode) return 'not-configured';
  try {
    await linker.openURL(buildProductDetailsMailto(email, { barcode, note: options.note }));
    return 'opened';
  } catch {
    return 'no-mail-app';
  }
}

export { isValidSupportEmail };
