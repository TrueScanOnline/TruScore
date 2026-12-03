/**
 * Consumer-facing pillar names.
 *
 * Ethics is presented as "Claims" (Rveel Score pillar). That is distinct from the
 * separate Result card titled "Packet Claims" — do not conflate the two in copy or labels.
 * Open is presented as "Transparency". Body and Planet are unchanged.
 * Internal pillar keys, stable adjustment IDs, scoring registries, S28 diagnostics and
 * persisted analysis keep the Ethics/Open names — this module is presentation only.
 */

import type { ScoreHighlightPillar } from './types';

const CONSUMER_PILLAR_LABEL: Record<ScoreHighlightPillar, string> = {
  Body: 'Body',
  Planet: 'Planet',
  Ethics: 'Claims',
  Open: 'Transparency',
};

/** Consumer label for an internal pillar key. */
export function consumerPillarLabel(pillar: ScoreHighlightPillar): string {
  return CONSUMER_PILLAR_LABEL[pillar] ?? pillar;
}

/**
 * Pillar look-through line when there is no Highlight, prompt or contribution action.
 * Must stay a statement about what can be shown, never an assessment of the product.
 */
export function noIndividualFindingsCopy(pillar: ScoreHighlightPillar): string {
  return `There are no individual findings to show for ${consumerPillarLabel(pillar)} on this product.`;
}

/** Every consumer pillar label currently active in-app, in locked render order. */
export const ACTIVE_CONSUMER_PILLAR_LABELS: readonly string[] = [
  CONSUMER_PILLAR_LABEL.Body,
  CONSUMER_PILLAR_LABEL.Planet,
  CONSUMER_PILLAR_LABEL.Ethics,
  CONSUMER_PILLAR_LABEL.Open,
] as const;
