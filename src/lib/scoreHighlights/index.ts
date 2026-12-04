/**
 * Wave 3 governed Score Highlights — public surface for S12 overall promotion and the
 * S12a pillar look-through. Consumers of this module must not reach into pillar registries
 * or the fired ledger directly.
 */

export {
  SCORE_HIGHLIGHT_PILLAR_ORDER,
  type FiredAdjustment,
  type ScoreHighlightBand,
  type ScoreHighlightExclusion,
  type ScoreHighlightL3Route,
  type ScoreHighlightPillar,
  type ScoreHighlightSelection,
  type ScoreHighlightStory,
} from './types';

export { selectScoreHighlights, type SelectScoreHighlightsOptions } from './selectScoreHighlights';

export {
  firedLedgerFromAnalysis,
  firedLedgerFromPillarDetails,
  firedLedgerFromTruScoreResult,
} from './firedLedger';

export {
  scoreHighlightBand,
  scoreHighlightBandStyle,
  scoreHighlightDirectionGlyph,
  type ScoreHighlightBandStyle,
} from './materialityBands';

export {
  BODY_COLOUR_SYNTHESIS_FAMILY,
  BODY_COLOUR_SYNTHESIS_MEMBER_IDS,
} from './bodyColourSynthesis';

export {
  ACTIVE_CONSUMER_PILLAR_LABELS,
  consumerPillarLabel,
  noIndividualFindingsCopy,
} from './consumerPillarLabels';

export {
  CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS,
  CLAIMS_PACKET_STATEMENTS_HEADING,
  CLAIMS_PACKET_STATEMENTS_NOTE,
  CLAIMS_SCORE_DETERMINATION_HEADING,
  buildClaimsLookThrough,
  type ClaimsLookThroughModel,
} from './claimsLookThroughCopy';

export {
  contextualContributionPromptsByPillar,
  governanceFromPublication,
  selectContextualContributionPrompts,
  type ContextualContributionPrompt,
  type ContextualContributionPromptOptions,
  type ContextualPromptAction,
  type ContextualPromptGovernance,
  type ContextualPromptKind,
} from './contextualContributionPrompts';

/** Locked consumer heading for both overall S12 and the S12a pillar look-through. */
export const SCORE_HIGHLIGHTS_HEADING = 'What we found';
/** Result card heading only. Share metadata and look-through keep SCORE_HIGHLIGHTS_HEADING. */
export const RESULT_SCORE_HIGHLIGHTS_HEADING = 'What we noticed:';
