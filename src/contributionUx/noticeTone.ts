/**
 * Presentation tone for the in-form contribution notice. The notice text itself comes from the
 * governed contribution constants and is shown unchanged; this only chooses the heading, icon
 * and emphasis so each outcome reads differently. It never celebrates and never mentions scores.
 */
import { CONTRIBUTION_NOTICE_PARTIAL, CONTRIBUTION_NOTICE_SAVED } from '../contribution/resultContributionActions';

export type ContributionNoticeTone = 'partial' | 'draft_saved' | 'not_supported' | 'pending' | 'duplicate' | 'needs_input';

export type ContributionNoticePresentation = {
  tone: ContributionNoticeTone;
  heading: string;
  icon: 'alert-circle-outline' | 'phone-portrait-outline' | 'ban-outline' | 'time-outline' | 'copy-outline' | 'create-outline';
  /** Screen readers announce outcome notices immediately. */
  announce: boolean;
};

const PRESENTATION: Record<ContributionNoticeTone, Omit<ContributionNoticePresentation, 'tone'>> = {
  partial: { heading: 'Partly added', icon: 'alert-circle-outline', announce: true },
  draft_saved: { heading: 'Not submitted yet', icon: 'phone-portrait-outline', announce: true },
  not_supported: { heading: 'Not accepted', icon: 'ban-outline', announce: true },
  pending: { heading: 'In progress', icon: 'time-outline', announce: false },
  duplicate: { heading: 'Already added', icon: 'copy-outline', announce: false },
  needs_input: { heading: 'Check your entry', icon: 'create-outline', announce: true },
};

export function contributionNoticeTone(message: string): ContributionNoticeTone {
  const text = message.trim();
  if (text.startsWith(CONTRIBUTION_NOTICE_PARTIAL)) return 'partial';
  if (/is not accepting/i.test(text)) return 'not_supported';
  if (text === CONTRIBUTION_NOTICE_SAVED || /saved on this device|stays on this device/i.test(text)) return 'draft_saved';
  if (/already in the list/i.test(text)) return 'duplicate';
  if (/^Preparing photo|needs attention|still opening/i.test(text)) return 'pending';
  return 'needs_input';
}

export function contributionNoticePresentation(message: string): ContributionNoticePresentation {
  const tone = contributionNoticeTone(message);
  return { tone, ...PRESENTATION[tone] };
}

/** Consumer-facing category names for the selected contribution area. */
export const CONTRIBUTION_CATEGORY_TITLE = {
  ingredients: 'Ingredients',
  nutrition: 'Nutrition',
  origins: 'Product origins',
  packetClaims: 'Claims & certifications',
  certifications: 'Claims & certifications',
} as const;

export const CONTRIBUTION_CATEGORY_ICON = {
  ingredients: 'list-outline',
  nutrition: 'nutrition-outline',
  origins: 'earth-outline',
  packetClaims: 'ribbon-outline',
  certifications: 'ribbon-outline',
} as const;

export const CONTRIBUTION_HEADER = 'Help improve this product';
export const CONTRIBUTION_SUPPORT_LINE =
  "Found information on the packaging that's missing or outdated? Help keep Rveel's product information accurate.";
export const CONTRIBUTION_CAPTURE_GUIDANCE =
  'Use a clear photo of the relevant part of the pack, or enter the wording where supported.';
export const CONTRIBUTION_REVIEW_GUIDANCE = 'Check that the information matches the packaging before submitting.';

export const CONTRIBUTION_STAGES = ['Provide information', 'Review', 'Submit'] as const;

/** Pure: which of the three consumer stages is current. */
export function contributionStageIndex(phase: 'capture' | 'entry' | 'review', submitting: boolean): 0 | 1 | 2 {
  if (submitting) return 2;
  return phase === 'review' ? 1 : 0;
}

export const CONTRIBUTION_FIELD_HELP = {
  ingredients: 'Type the ingredients exactly as they appear on the pack, in the same order.',
  nutrition: 'Enter the per 100 g values exactly as printed on the nutrition panel.',
  origins: 'Choose the statement type and the country as printed on the pack. Percentage and extra wording are optional.',
  packet: 'Add each claim or certification exactly as it appears on the pack.',
} as const;

export const CONTRIBUTION_DISCARD_TITLE = 'Leave without submitting?';
export const CONTRIBUTION_DISCARD_BODY = "Information you've entered but haven't submitted may not be kept.";
export const CONTRIBUTION_DISCARD_KEEP = 'Keep editing';
export const CONTRIBUTION_DISCARD_LEAVE = 'Leave';
