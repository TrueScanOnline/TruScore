/**
 * Pillar look-through with nothing to show: a neutral statement instead of an empty sheet.
 * It must not judge the product, invent a finding, or appear beside a Highlight, a contextual
 * prompt or a contribution action.
 */

import * as fs from 'fs';
import * as path from 'path';
import { noIndividualFindingsCopy } from '../../../../lib/scoreHighlights/consumerPillarLabels';
import { selectScoreHighlights } from '../../../../lib/scoreHighlights/selectScoreHighlights';
import { selectContextualContributionPrompts } from '../../../../lib/scoreHighlights/contextualContributionPrompts';
import type { FiredAdjustment } from '../../../../lib/scoreHighlights/types';

const MODAL_SOURCE = fs.readFileSync(
  path.join(__dirname, '..', '..', '..', '..', 'components', 'ScoreHighlightsLookThroughModal.tsx'),
  'utf8'
);

/** Barker's Claims 15/25: the base row only, so no Highlight and no prompt qualifies. */
const BASE_ONLY_LEDGER: FiredAdjustment[] = [
  { pillar: 'Ethics', id: 'ethics-v37-base', value: 0, highlightEligible: false },
];

describe('look-through neutral state', () => {
  it('names the consumer pillar and states only that nothing can be shown', () => {
    expect(noIndividualFindingsCopy('Ethics')).toBe(
      'There are no individual findings to show for Claims on this product.'
    );
    expect(noIndividualFindingsCopy('Open')).toContain('Transparency');
  });

  it('does not judge the product or point to an action', () => {
    const copy = noIndividualFindingsCopy('Ethics').toLowerCase();
    for (const word of ['good', 'bad', 'stood out', 'add', 'no claims', 'packet', 'score']) {
      expect(copy).not.toContain(word);
    }
  });

  it('applies to a Rated pillar whose ledger has only the base row', () => {
    const { byPillar } = selectScoreHighlights(BASE_ONLY_LEDGER);
    expect(byPillar.Ethics).toEqual([]);
    expect(selectContextualContributionPrompts('Ethics', BASE_ONLY_LEDGER)).toEqual([]);
  });

  it('keeps the generic line behind the look-through model, not in place of recorded packet statements', () => {
    const at = MODAL_SOURCE.indexOf('{noIndividualFindingsCopy(current.pillar)}');
    expect(at).toBeGreaterThan(0);
    expect(MODAL_SOURCE).toContain('showGenericEmptyFindings');
    expect(MODAL_SOURCE).toContain('packetStatements');
    expect(MODAL_SOURCE).toContain('noScoreChangingHighlights');
    const generic = MODAL_SOURCE.slice(MODAL_SOURCE.lastIndexOf('showGenericEmptyFindings', at), at);
    expect(generic).toContain('showGenericEmptyFindings');
    expect(generic).not.toContain('Packet statements on record');
  });
});
