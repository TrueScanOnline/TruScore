import type { Ionicons } from '@expo/vector-icons';
import { isGuidedContributionSubmitEnabled } from '../../config/mvpFeatureGates';

export type HelpTopicId =
  | 'gettingStarted'
  | 'scores'
  | 'nrConfidence'
  | 'productInfo'
  | 'contributions'
  | 'sharing';

export type HelpTopic = {
  id: HelpTopicId;
  icon: keyof typeof Ionicons.glyphMap;
  titleKey: string;
  bodyKey: string;
};

/** Locked order of in-app help topics. Body copy lives in i18n (`account.help.*`). */
export function getHelpTopics(contributionEnabled = isGuidedContributionSubmitEnabled()): HelpTopic[] {
  return [
    { id: 'gettingStarted', icon: 'scan-outline', titleKey: 'account.help.gettingStartedTitle', bodyKey: 'account.help.gettingStartedBody' },
    { id: 'scores', icon: 'speedometer-outline', titleKey: 'account.help.scoresTitle', bodyKey: 'account.help.scoresBody' },
    { id: 'nrConfidence', icon: 'help-circle-outline', titleKey: 'account.help.nrConfidenceTitle', bodyKey: 'account.help.nrConfidenceBody' },
    { id: 'productInfo', icon: 'document-text-outline', titleKey: 'account.help.productInfoTitle', bodyKey: 'account.help.productInfoBody' },
    {
      id: 'contributions',
      icon: 'create-outline',
      titleKey: 'account.help.contributionsTitle',
      bodyKey: contributionEnabled ? 'account.help.contributionsBodyEnabled' : 'account.help.contributionsBodyUnavailable',
    },
    { id: 'sharing', icon: 'share-social-outline', titleKey: 'account.help.sharingTitle', bodyKey: 'account.help.sharingBody' },
  ];
}

/** Splits i18n body copy on blank lines into paragraphs. */
export function splitParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
