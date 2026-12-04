/**
 * Claims pillar look-through copy.
 *
 * Presentation only. It reads the published Claims result, the fired-adjustment
 * ledger, and the same packet lines the Packet Claims card shows. It does not
 * score, classify, or invent a Highlight.
 */

import type { ScoreHighlightPillar } from './types';

export const CLAIMS_SCORE_DETERMINATION_HEADING = 'How this Claims score was determined';

export const CLAIMS_PACKET_STATEMENTS_HEADING = 'Packet statements on record';

export const CLAIMS_PACKET_STATEMENTS_NOTE =
  'These statements are recorded from the product packet. Not every statement changes the Claims score.';

export const CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS =
  'No additional score-changing Claims highlights are available for this assessment.';

export type ClaimsLookThroughModel = {
  scoreHeading: string | null;
  scoreDetermination: string | null;
  packetHeading: string | null;
  packetNote: string | null;
  packetStatements: string[];
  /** Admitted absence, and only when no positive packet line is on the card. */
  absenceLine: string | null;
  noScoreChangingHighlights: string | null;
  showGenericEmptyFindings: boolean;
};

function uniqueLines(lines: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const text = line.trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

/**
 * Claims sheet content. Other pillars keep the existing empty-findings line.
 * A published number is included only when Claims is Rated.
 */
export function buildClaimsLookThrough(input: {
  pillar: ScoreHighlightPillar;
  publicationStatus: string | null;
  publishedScore: number | null;
  ethicsAdjustmentValues: readonly number[];
  highlightCount: number;
  packetStatements: readonly string[];
  absenceLine: string | null;
  contextualPromptCount: number;
  contributionLinkCount: number;
}): ClaimsLookThroughModel {
  const empty: ClaimsLookThroughModel = {
    scoreHeading: null,
    scoreDetermination: null,
    packetHeading: null,
    packetNote: null,
    packetStatements: [],
    absenceLine: null,
    noScoreChangingHighlights: null,
    showGenericEmptyFindings: false,
  };
  if (input.pillar !== 'Ethics') {
    empty.showGenericEmptyFindings =
      input.highlightCount === 0 &&
      input.contextualPromptCount === 0 &&
      input.contributionLinkCount === 0;
    return empty;
  }

  const statements = uniqueLines(input.packetStatements);
  const absenceLine = statements.length === 0 ? input.absenceLine : null;
  const rated =
    input.publicationStatus === 'rated' &&
    typeof input.publishedScore === 'number' &&
    Number.isFinite(input.publishedScore);
  const nonZeroAdjustments = input.ethicsAdjustmentValues.filter((value) => value !== 0).length;

  let scoreDetermination: string | null = null;
  if (rated) {
    const score = input.publishedScore as number;
    if (nonZeroAdjustments === 0) {
      scoreDetermination = `The Claims score is ${score}/25. No score-changing Claims adjustment was applied in this assessment.`;
    } else if (input.highlightCount > 0) {
      scoreDetermination = `The Claims score is ${score}/25. Score-changing adjustments from this assessment are shown as individual findings.`;
    } else {
      scoreDetermination = `The Claims score is ${score}/25. This assessment includes a score-changing adjustment that is not shown as an individual highlight.`;
    }
  }

  const noScoreChangingHighlights =
    rated && input.highlightCount === 0 && nonZeroAdjustments === 0
      ? CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS
      : null;
  const hasClaimsContext =
    scoreDetermination != null || statements.length > 0 || absenceLine != null || noScoreChangingHighlights != null;

  return {
    scoreHeading: scoreDetermination ? CLAIMS_SCORE_DETERMINATION_HEADING : null,
    scoreDetermination,
    packetHeading: statements.length > 0 ? CLAIMS_PACKET_STATEMENTS_HEADING : null,
    packetNote: statements.length > 0 ? CLAIMS_PACKET_STATEMENTS_NOTE : null,
    packetStatements: statements,
    absenceLine,
    noScoreChangingHighlights,
    showGenericEmptyFindings:
      !hasClaimsContext &&
      input.highlightCount === 0 &&
      input.contextualPromptCount === 0 &&
      input.contributionLinkCount === 0,
  };
}
