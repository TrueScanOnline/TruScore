/**
 * Shared §10.2 compact-G exporter for cross-SHA / baseline golden comparison (020 F5).
 */

import type { Product } from '../../types/product';
import { calculateTruScore } from '../../lib/truscoreEngine';
import { resultContributionActions } from '../../contribution/resultContributionActions';
import {
  publishedHighlightPillarScores,
  publishedOverallVisualScore,
} from '../../utils/truScorePresentation';
import {
  resolveShareOverallScore,
  shareImageScoreState,
} from '../../utils/shareScoreSemantics';

function product(overrides: Partial<Product> = {}): Product {
  return {
    barcode: '9990000000000',
    product_name: 'Oracle Fixture',
    source: 'openfoodfacts',
    ...overrides,
  } as Product;
}

export type CompactG = {
  overallStatus: string | undefined;
  overallPublished: number | null | undefined;
  bodyStatus: string | undefined;
  bodyPublished: number | null | undefined;
  planetStatus: string | undefined;
  claimsStatus: string | undefined;
  transparencyStatus: string | undefined;
  settled: boolean | undefined;
  visualOverall: number | null;
  shareOverall: number | null;
  highlightBody: number | null;
  highlightPlanet: number | null;
  imageKind: string;
  imageNeutral: boolean;
  addNutrition: boolean;
  addIngredients: boolean;
};

export function compactSection102Case(
  overrides: Partial<Product>,
  opts?: { publicationSettled?: boolean }
): CompactG {
  const scored = calculateTruScore(product(overrides), undefined, {
    publicationSettled: opts?.publicationSettled !== false,
  });
  const pub = scored.publication;
  const gate = { publicationSettled: opts?.publicationSettled !== false };
  const highlights = publishedHighlightPillarScores(scored, gate);
  const image = shareImageScoreState(scored, gate);
  const withPublication = {
    ...product(overrides),
    trust_score: scored.truscore,
    trust_score_breakdown: null,
    _publication: pub,
  };
  const actions = resultContributionActions(withPublication);
  return {
    overallStatus: pub?.overall.publicationStatus,
    overallPublished: pub?.overall.publishedScore ?? null,
    bodyStatus: pub?.body.publicationStatus,
    bodyPublished: pub?.body.publishedScore ?? null,
    planetStatus: pub?.planet.publicationStatus,
    claimsStatus: pub?.claims.publicationStatus,
    transparencyStatus: pub?.transparency.publicationStatus,
    settled: pub?.settled,
    visualOverall: publishedOverallVisualScore(scored),
    shareOverall: resolveShareOverallScore(scored, gate),
    highlightBody: highlights.Body,
    highlightPlanet: highlights.Planet,
    imageKind: image.kind,
    imageNeutral: image.neutral,
    addNutrition: actions.addNutrition,
    addIngredients: actions.addIngredients,
  };
}

/** Canonical fixture set matching governedOutcomeOracle.section10_2.test.ts */
export const compactSection102G = {
  exportAll(): Record<string, CompactG> {
    return {
      g01_checking: compactSection102Case(
        { nutriscore_grade: 'a', nova_group: 1 },
        { publicationSettled: false }
      ),
      body_nr: compactSection102Case({}),
      body_rated: compactSection102Case({ nutriscore_grade: 'a', nova_group: 2 }),
      overall_nr_or_rated: compactSection102Case({ nutriscore_grade: 'a', nova_group: 2 }),
      c1_c3_checking: compactSection102Case(
        { nutriscore_grade: 'b', nova_group: 3 },
        { publicationSettled: false }
      ),
      c1_c3_overall_nr: compactSection102Case({}),
      c2_highlights: compactSection102Case({ nutriscore_grade: 'e', nova_group: 4 }),
      c2_checking_highlights: compactSection102Case(
        { nutriscore_grade: 'a', nova_group: 1 },
        { publicationSettled: false }
      ),
      c4_unsettled: compactSection102Case(
        { nutriscore_grade: 'a', nova_group: 1 },
        { publicationSettled: false }
      ),
    };
  },
};
