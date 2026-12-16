/**
 * Claims score, register classification, publication, look-through copy and
 * contribution eligibility stay on the same evidence. Presentation does not score.
 */

import * as fs from 'fs';
import * as path from 'path';
import { presentPacketClaimsCard } from '../../../components/packetClaimsCardCopy';
import { PACKET_ABSENCE_PRODUCT_STATE } from '../../../contribution/resultContributionActions';
import { stampCoreTruthAuthority } from '../../../config/coreTruthProductCacheAuthority';
import { projectSnapshotForAssessment } from '../../../evidenceAuthority/assessment';
import {
  packetClaimsToObservations,
  selectAdmittedPacketAbsence,
  selectPrevailingPacketClaims,
} from '../../../claims/packetClaimReceiver';
import { matchAdmittedObservations } from '../../../lib/truscoreEngine/claims/matchRegister';
import { calculateEthicsPillar } from '../../../lib/truscoreEngine/pillars/ethicsPillar';
import { publishClaimsPillar } from '../../../lib/rateability/claimsPublication';
import type { ClaimsPublicationResult, CrossPillarPublicationSnapshot } from '../../../lib/rateability/types';
import {
  CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS,
  CLAIMS_PACKET_STATEMENTS_HEADING,
  CLAIMS_PACKET_STATEMENTS_NOTE,
  buildClaimsLookThrough,
  type ClaimsLookThroughModel,
} from '../../../lib/scoreHighlights/claimsLookThroughCopy';
import { noIndividualFindingsCopy } from '../../../lib/scoreHighlights/consumerPillarLabels';
import {
  CLAIMS_ADD_PACKET_CLAIMS_PILLAR_LABEL,
  CLAIMS_PACKET_ABSENCE_PILLAR_LABEL,
  highlightContributionOffer,
} from '../../../lib/scoreHighlights/highlightContributionLinks';
import { selectScoreHighlights } from '../../../lib/scoreHighlights/selectScoreHighlights';
import type { FiredAdjustment } from '../../../lib/scoreHighlights/types';
import type { SharedEvidenceSnapshot } from '../../../evidenceAuthority/types';
import type { Product } from '../../../types/product';
import { calculateTrustScore } from '../../../utils/trustScore';

const BARCODE = '9414732208565';
const GLUTEN = 'Gluten free';
const PRESERVATIVES = 'No added preservatives, colours or flavours';
const GENERIC_EMPTY = noIndividualFindingsCopy('Ethics');

const BARKERS_SNAPSHOT = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '..', '..', 'fixtures', 'claims', 'barkers-9414732208565.snapshot.json'),
    'utf8'
  )
) as SharedEvidenceSnapshot;

function food(overrides: Partial<Product> = {}): Product {
  return stampCoreTruthAuthority({
    barcode: BARCODE,
    product_name: 'Plain oats',
    source: 'openfoodfacts',
    brands: '',
    nutriments: { sugars_100g: 1, 'saturated-fat_100g': 0.2, sodium_100g: 0.02 },
    categories_tags: ['en:breakfast-cereals'],
    nova_group: 1,
    ...overrides,
  } as Product);
}

function barkersCatalogue(): Product {
  return food({
    product_name: 'Barker’s THREE BERRY jam',
    brands: 'ANATHOTH FARM',
    labels: 'No gluten, No dyes or preservatives, No flavors',
    labels_tags: ['en:no-gluten', 'en:no-colorings', 'en:no-preservatives', 'en:no-dyes-or-preservatives', 'en:no-flavors'],
    categories_tags: ['en:jams', 'en:fruit-jams'],
    nova_group: 3,
    nutriments: {
      sugars_100g: 64,
      sodium_100g: 0.01,
      fat_100g: 0,
      energy_kcal_100g: 268,
    },
    ingredients_text:
      'Berries 50%, (strawberries, boysenberries, blackcurrants), sugar, fruit pectin & lemon juice concentrate.',
  });
}

function withClaims(wordings: string[], overrides: Partial<Product> = {}): Product {
  return food({
    rveelGovernedPacketClaims: wordings.map((exactWording, index) => ({
      evidenceId: `e${index}`,
      exactWording,
    })),
    ...overrides,
  });
}

function shell(claims: ClaimsPublicationResult, settled = true): CrossPillarPublicationSnapshot {
  const hidden = {
    publicationStatus: 'nr' as const,
    internalScore: null,
    publishedScore: null,
    confidence: null,
    sourceQuality: 'other_or_unknown' as const,
    s26: null,
    confidenceReasonCode: 'test',
    diagnostic: {},
  };
  return {
    settled,
    body: { ...hidden, assessmentLanes: { nutrition: 'unassessed', processing: 'unassessed' } },
    planet: { ...hidden, assessmentLanes: { broad_environment: 'unassessed', packaging_fallback: 'unassessed' } },
    claims,
    transparency: {
      ...hidden,
      assessmentLanes: { ingredient_clarity: 'unassessed', origins: 'unassessed' },
    },
    overall: {
      ...hidden,
      publicationStatus: claims.publicationStatus,
      publishedScore: claims.publicationStatus === 'rated' ? claims.publishedScore : null,
      assessmentLanes: {
        body: 'nr',
        planet: 'nr',
        claims: claims.publicationStatus,
        transparency: 'nr',
      },
    },
  };
}

function look(
  product: Product,
  ethics: ReturnType<typeof calculateEthicsPillar>,
  claims: ClaimsPublicationResult,
  extra?: { prompts?: number; links?: number }
): { model: ClaimsLookThroughModel; highlights: number; nonZero: { id: string; value: number }[] } {
  const card = presentPacketClaimsCard({
    claims: product.rveelGovernedPacketClaims || [],
    governedCertificationNames: product.rveelGovernedCertifications || [],
    certifications: product.certifications || [],
    labelHierarchy: product.labels_hierarchy,
    withdrawnSubjectKeys: product.rveelWithdrawnPacketSubjectKeys,
    absenceEstablished: product.rveelPacketAbsenceEstablished === true,
  });
  const fired: FiredAdjustment[] = ethics.adjustments.map((row) => ({
    pillar: 'Ethics',
    id: row.id,
    value: row.value,
    highlightEligible: row.highlightEligible,
    metadata: row.metadata,
  }));
  const highlights = selectScoreHighlights(fired).byPillar.Ethics.length;
  const model = buildClaimsLookThrough({
    pillar: 'Ethics',
    publicationStatus: claims.publicationStatus,
    publishedScore: claims.publishedScore,
    ethicsAdjustmentValues: ethics.adjustments.map((row) => row.value),
    highlightCount: highlights,
    packetStatements: card.recordedLines,
    absenceLine: product.rveelPacketAbsenceEstablished ? PACKET_ABSENCE_PRODUCT_STATE : null,
    contextualPromptCount: extra?.prompts ?? 0,
    contributionLinkCount: extra?.links ?? 0,
  });
  return {
    model,
    highlights,
    nonZero: ethics.adjustments.filter((row) => row.value !== 0).map((row) => ({ id: row.id, value: row.value })),
  };
}

function offer(product: Product, claims: ClaimsPublicationResult) {
  return highlightContributionOffer({ ...product, _publication: shell(claims) }, 'Ethics', {
    publicationSettled: true,
  });
}

describe('Claims presentation consistency', () => {
  const previousAuthority = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  const previousGuided = process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'production';
    process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = '1';
  });

  afterAll(() => {
    if (previousAuthority === undefined) delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    else process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = previousAuthority;
    if (previousGuided === undefined) delete process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION;
    else process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = previousGuided;
  });

  it('reconciles the production Barker’s snapshot to Claims 15/25 without a scoring adjustment', async () => {
    expect(BARKERS_SNAPSHOT.authorityEnv).toBe('production');
    expect(BARKERS_SNAPSHOT.barcode).toBe(BARCODE);
    expect(BARKERS_SNAPSHOT.withdrawnSubjectKeys ?? []).toEqual([]);
    const evidence = projectSnapshotForAssessment(BARKERS_SNAPSHOT, 'production');
    const facts = selectPrevailingPacketClaims(evidence);
    expect(selectAdmittedPacketAbsence(evidence)).toBe(false);
    expect(facts.map((row) => row.exactWording)).toEqual([GLUTEN, PRESERVATIVES]);

    const matched = matchAdmittedObservations(packetClaimsToObservations(facts));
    expect(matched.matched.find((row) => row.observed_text === GLUTEN)).toMatchObject({
      register_row_id: 'C-GLU-001',
      set: 'C',
    });
    expect(matched.matched.find((row) => row.observed_text === PRESERVATIVES)).toBeUndefined();
    expect(matched.unclassified.map((row) => row.observed_text)).toContain(PRESERVATIVES);

    const scored = await calculateTrustScore(barkersCatalogue(), {
      authoritativeSnapshot: BARKERS_SNAPSHOT,
      publicationSettled: true,
    });
    const claims = scored._publication?.claims;
    const assessment = scored._truscore_analysis?.claimsAssessment;
    expect(claims?.publicationStatus).toBe('rated');
    expect(claims?.publishedScore).toBe(15);
    expect(claims?.assessmentLanes.packet).toBe('assessed');
    expect(assessment?.packet_context_points).toBe(0);
    expect(assessment?.organic_claim_only_points).toBe(0);
    expect(assessment?.publication_packet_lane).toBe('assessed');
    expect(assessment?.admitted_claims.some((row) => row.register_row_id === 'C-GLU-001')).toBe(true);
    expect(assessment?.unclassified_statements.some((row) => row.display_text === PRESERVATIVES)).toBe(true);
    expect(assessment?.fired_adjustments).toEqual([]);
    const ethicsAdjustments = scored._truscore_analysis?.pillars.Ethics.adjustments ?? [];
    expect(ethicsAdjustments.filter((row) => row.value !== 0)).toEqual([]);

    const card = presentPacketClaimsCard({
      claims: scored.rveelGovernedPacketClaims || [],
      governedCertificationNames: scored.rveelGovernedCertifications || [],
      certifications: scored.certifications || [],
      withdrawnSubjectKeys: scored.rveelWithdrawnPacketSubjectKeys,
      absenceEstablished: scored.rveelPacketAbsenceEstablished === true,
    });
    expect(card.recordedLines).toEqual([GLUTEN, PRESERVATIVES]);
    expect(card.showEmptyState).toBe(false);

    const model = buildClaimsLookThrough({
      pillar: 'Ethics',
      publicationStatus: claims?.publicationStatus ?? null,
      publishedScore: claims?.publishedScore ?? null,
      ethicsAdjustmentValues: ethicsAdjustments.map((row) => row.value),
      highlightCount: 0,
      packetStatements: card.recordedLines,
      absenceLine: null,
      contextualPromptCount: 0,
      contributionLinkCount: 0,
    });
    expect(model.scoreDetermination).toBe(
      'The Claims score is 15/25. No score-changing Claims adjustment was applied in this assessment.'
    );
    expect(model.packetHeading).toBe(CLAIMS_PACKET_STATEMENTS_HEADING);
    expect(model.packetNote).toBe(CLAIMS_PACKET_STATEMENTS_NOTE);
    expect(model.packetStatements).toEqual([GLUTEN, PRESERVATIVES]);
    expect(model.noScoreChangingHighlights).toBe(CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS);
    expect(model.showGenericEmptyFindings).toBe(false);
    expect(JSON.stringify(model)).not.toContain(GENERIC_EMPTY);
    expect(offer(scored, claims!).links).toEqual([]);
    expect(claims?.confidence).toBe('moderate');
    expect(claims?.confidenceReasonCode).toBe('claims_both_lanes');
    expect(claims?.s26?.code).toBe('CLAIMS_MODERATE');
    expect(assessment?.assessment_state).toBe('assessed_neutral');
    expect(assessment?.benchmark_checks).toEqual([
      { source: 'ktc', status: 'no_finding' },
      { source: 'bbfaw', status: 'no_finding' },
    ]);
    expect(assessment?.admitted_claims.map((row) => row.display_text).sort()).toEqual(['Gluten free', 'No gluten']);
  });

  it('1. keeps Claims NR, with no unpublished score, when nothing makes the packet lane assessed', () => {
    const product = food();
    const ethics = calculateEthicsPillar(product);
    const claims = publishClaimsPillar({ product, ethics });
    expect(claims.publicationStatus).toBe('nr');
    expect(claims.publishedScore).toBeNull();
    expect(claims.assessmentLanes.packet).toBe('unassessed_or_incomplete');
    const shown = look(product, ethics, claims, { links: 2 });
    expect(shown.model.scoreDetermination).toBeNull();
    expect(shown.model.showGenericEmptyFindings).toBe(false);
    expect(JSON.stringify(shown.model)).not.toMatch(/\/25/);
    const links = offer(product, claims).links.map((row) => row.label);
    expect(links).toContain(CLAIMS_ADD_PACKET_CLAIMS_PILLAR_LABEL);
    expect(links).toContain(CLAIMS_PACKET_ABSENCE_PILLAR_LABEL);
  });

  it('2. records gluten-free as Set C, rates Claims, and does not award packet points', () => {
    const product = withClaims([GLUTEN]);
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    const claims = publishClaimsPillar({ product, ethics });
    expect(ethics.details.claimsAssessment?.admitted_claims[0]).toMatchObject({
      register_row_id: 'C-GLU-001',
      set: 'C',
    });
    expect(ethics.details.claimsAssessment?.packet_context_points).toBe(0);
    expect(ethics.details.claimsAssessment?.fired_adjustments).toEqual([]);
    expect(ethics.score).toBe(15);
    expect(claims.publicationStatus).toBe('rated');
    expect(claims.publishedScore).toBe(15);
    expect(claims.assessmentLanes.packet).toBe('assessed');
    const shown = look(product, ethics, claims);
    expect(shown.highlights).toBe(0);
    expect(shown.model.packetStatements).toEqual([GLUTEN]);
    expect(shown.model.noScoreChangingHighlights).toBe(CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS);
    expect(shown.model.showGenericEmptyFindings).toBe(false);
    expect(offer(product, claims).links).toEqual([]);
  });

  it('3. keeps an unclassified statement on the card without treating it as a register match or a Rated score', () => {
    const product = withClaims([PRESERVATIVES]);
    const matched = matchAdmittedObservations(
      packetClaimsToObservations(product.rveelGovernedPacketClaims || [])
    );
    expect(matched.matched).toEqual([]);
    expect(matched.unclassified).toHaveLength(1);
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    const claims = publishClaimsPillar({ product, ethics });
    expect(ethics.details.claimsAssessment?.publication_packet_lane).toBe('unassessed_or_incomplete');
    expect(claims.publicationStatus).toBe('nr');
    expect(claims.publishedScore).toBeNull();
    const shown = look(product, ethics, claims, { links: 1 });
    expect(shown.model.packetStatements).toEqual([PRESERVATIVES]);
    expect(shown.model.scoreDetermination).toBeNull();
    expect(shown.model.showGenericEmptyFindings).toBe(false);
    // Represented unclassified packet wording is corrected on the card — not via pillar Add.
    const labels = offer(product, claims).links.map((row) => row.label);
    expect(labels).not.toContain(CLAIMS_ADD_PACKET_CLAIMS_PILLAR_LABEL);
    expect(labels).not.toContain(CLAIMS_PACKET_ABSENCE_PILLAR_LABEL);
  });

  it('4. keeps two admitted statements together and classifies each one', () => {
    const product = withClaims([GLUTEN, PRESERVATIVES]);
    const matched = matchAdmittedObservations(
      packetClaimsToObservations(product.rveelGovernedPacketClaims || [])
    );
    expect(matched.matched.map((row) => row.register_row_id)).toEqual(['C-GLU-001']);
    expect(matched.unclassified.map((row) => row.observed_text)).toEqual([PRESERVATIVES]);
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    const claims = publishClaimsPillar({ product, ethics });
    expect(ethics.score).toBe(15);
    expect(claims.publishedScore).toBe(15);
    expect(look(product, ethics, claims).model.packetStatements).toEqual([GLUTEN, PRESERVATIVES]);
  });

  it('5. scores Set A with the nutrient context and does not invent a highlight when context blocks the bonus', () => {
    const observe = (product: Product) =>
      calculateEthicsPillar(product, {
        admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
      });

    const positiveProduct = withClaims(['High protein']);
    const positive = observe(positiveProduct);
    expect(positive.details.claimsAssessment?.packet_context_points).toBe(1);
    expect(positive.score).toBe(16);
    const positiveClaims = publishClaimsPillar({ product: positiveProduct, ethics: positive });
    const positiveShown = look(positiveProduct, positive, positiveClaims);
    expect(positiveShown.nonZero).toEqual([{ id: 'claims.packet_context.positive.v1', value: 1 }]);
    expect(positiveShown.highlights).toBe(1);
    expect(positiveShown.model.noScoreChangingHighlights).toBeNull();
    expect(positiveShown.model.scoreDetermination).toContain('16/25');

    const adverseProduct = withClaims(['High protein'], {
      nutriments: { sugars_100g: 40, 'saturated-fat_100g': 0.2, sodium_100g: 0.02 },
    });
    const adverse = observe(adverseProduct);
    expect(adverse.details.claimsAssessment?.packet_context_points).toBe(-3);
    expect(adverse.score).toBe(12);
    expect(look(adverseProduct, adverse, publishClaimsPillar({ product: adverseProduct, ethics: adverse })).highlights).toBe(1);

    const incompleteProduct = withClaims(['High protein'], {
      nutriments: { sugars_100g: 1, 'saturated-fat_100g': 0.2 },
    });
    const incomplete = observe(incompleteProduct);
    expect(incomplete.details.claimsAssessment?.packet_context_points).toBe(0);
    expect(incomplete.details.claimsAssessment?.fired_adjustments).toEqual([]);
    expect(incomplete.score).toBe(15);
    expect(incomplete.details.claimsAssessment?.publication_packet_lane).toBe('assessed');
    const incompleteShown = look(
      incompleteProduct,
      incomplete,
      publishClaimsPillar({ product: incompleteProduct, ethics: incomplete })
    );
    expect(incompleteShown.highlights).toBe(0);
    expect(incompleteShown.model.packetStatements).toEqual(['High protein']);
    expect(incompleteShown.model.noScoreChangingHighlights).toBe(CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS);
  });

  it('6. applies the governed certification adjustment and suppresses claim-only Organic', () => {
    const product = withClaims(['Organic'], { labels_tags: ['en:organic'] });
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    expect(ethics.details.certificationsAdjustment).toBe(2);
    expect(ethics.details.claimsAssessment?.organic_claim_only_points).toBe(0);
    expect(ethics.details.claimsAssessment?.suppressed_candidates[0]?.reason_code).toBe(
      'suppressed_by_certified_organic'
    );
    expect(ethics.score).toBe(17);
    const claims = publishClaimsPillar({ product, ethics });
    expect(claims.publicationStatus).toBe('rated');
    expect(claims.publishedScore).toBe(17);
    const shown = look(product, ethics, claims);
    expect(shown.highlights).toBeGreaterThan(0);
    expect(shown.nonZero.some((row) => row.value === 2)).toBe(true);
  });

  it('7. lets a later positive claim replace absence as the controlling packet record', () => {
    const absenceOnly = food({ rveelPacketAbsenceEstablished: true });
    const absenceEthics = calculateEthicsPillar(absenceOnly, { admittedPacketAbsence: true });
    const absenceClaims = publishClaimsPillar({ product: absenceOnly, ethics: absenceEthics });
    expect(absenceClaims.publicationStatus).toBe('rated');
    expect(look(absenceOnly, absenceEthics, absenceClaims).model.absenceLine).toBe(PACKET_ABSENCE_PRODUCT_STATE);

    const later = withClaims(['Source of fibre']);
    const laterEthics = calculateEthicsPillar(later, {
      admittedPacketObservations: packetClaimsToObservations(later.rveelGovernedPacketClaims || []),
      admittedPacketAbsence: false,
    });
    const laterShown = look(later, laterEthics, publishClaimsPillar({ product: later, ethics: laterEthics }));
    expect(laterShown.model.packetStatements).toEqual(['Source of fibre']);
    expect(laterShown.model.absenceLine).toBeNull();
    expect(later.rveelPacketAbsenceEstablished).toBeUndefined();
  });

  it('8. publishes an admitted absence at the baseline with no invented highlight', () => {
    const product = food({ rveelPacketAbsenceEstablished: true });
    const ethics = calculateEthicsPillar(product, { admittedPacketAbsence: true });
    const claims = publishClaimsPillar({ product, ethics });
    expect(ethics.details.claimsAssessment?.publication_packet_lane).toBe('assessed');
    expect(ethics.details.claimsAssessment?.packet_context_points).toBe(0);
    expect(ethics.score).toBe(15);
    expect(claims.publishedScore).toBe(15);
    expect(claims.confidence).toBe('limited');
    const shown = look(product, ethics, claims);
    expect(shown.model.absenceLine).toBe(PACKET_ABSENCE_PRODUCT_STATE);
    expect(shown.model.packetStatements).toEqual([]);
    expect(shown.model.scoreDetermination).toContain('15/25');
    expect(shown.highlights).toBe(0);
    expect(offer(product, claims).links).toEqual([]);
  });

  it('9. drops a withdrawn statement from the card and recalculates from what remains', () => {
    const current = withClaims([PRESERVATIVES], {
      rveelWithdrawnPacketSubjectKeys: ['packet_claims|register:gluten|scope:established_packet_statement'],
    });
    const card = presentPacketClaimsCard({
      claims: [
        { evidenceId: 'old', exactWording: GLUTEN },
        { evidenceId: 'kept', exactWording: PRESERVATIVES },
      ],
      governedCertificationNames: [],
      certifications: [],
      withdrawnSubjectKeys: current.rveelWithdrawnPacketSubjectKeys,
      absenceEstablished: false,
    });
    expect(card.recordedLines).not.toContain(GLUTEN);
    const ethics = calculateEthicsPillar(withClaims([PRESERVATIVES]), {
      admittedPacketObservations: packetClaimsToObservations([{ evidenceId: 'kept', exactWording: PRESERVATIVES }]),
    });
    expect(ethics.details.claimsAssessment?.admitted_claims).toEqual([]);
    expect(publishClaimsPillar({ product: withClaims([PRESERVATIVES]), ethics }).publicationStatus).toBe('nr');
  });

  it('10. explains a Rated Claims result that has packet lines and no eligible highlight', () => {
    const product = withClaims([GLUTEN, PRESERVATIVES]);
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    const claims = publishClaimsPillar({ product, ethics });
    const shown = look(product, ethics, claims);
    expect(claims.publicationStatus).toBe('rated');
    expect(shown.highlights).toBe(0);
    expect(shown.model.scoreDetermination).toContain('No score-changing Claims adjustment');
    expect(shown.model.packetStatements).toEqual([GLUTEN, PRESERVATIVES]);
    expect(shown.model.noScoreChangingHighlights).toBe(CLAIMS_NO_SCORE_CHANGING_HIGHLIGHTS);
    expect(shown.model.showGenericEmptyFindings).toBe(false);
  });

  it('11. shows no score, band or score colour while Claims is checking or NR', () => {
    const product = withClaims([GLUTEN]);
    const ethics = calculateEthicsPillar(product, {
      admittedPacketObservations: packetClaimsToObservations(product.rveelGovernedPacketClaims || []),
    });
    const checking = publishClaimsPillar({ product, ethics, checking: true });
    expect(checking.publicationStatus).toBe('checking');
    expect(checking.publishedScore).toBeNull();
    const model = look(product, ethics, checking).model;
    expect(model.scoreDetermination).toBeNull();
    expect(model.noScoreChangingHighlights).toBeNull();
    expect(`${model.scoreDetermination ?? ''} ${model.packetNote ?? ''}`).not.toMatch(/\/25/);
    expect(model.packetStatements).toEqual([GLUTEN]);

    const nr = publishClaimsPillar({ product: food(), ethics: calculateEthicsPillar(food()) });
    expect(nr.publishedScore).toBeNull();
    expect(look(food(), calculateEthicsPillar(food()), nr).model.scoreDetermination).toBeNull();
  });

  it('12. refreshes Claims and Packet Claims from a newer snapshot without a rescan', async () => {
    const first = await calculateTrustScore(barkersCatalogue(), {
      authoritativeSnapshot: BARKERS_SNAPSHOT,
      publicationSettled: true,
    });
    expect(first._publication?.claims.publishedScore).toBe(15);
    expect((first.rveelGovernedPacketClaims || []).map((row) => row.exactWording)).toEqual([
      GLUTEN,
      PRESERVATIVES,
    ]);

    const gluten = BARKERS_SNAPSHOT.prevailing.find((row) => row.evidence.exactWording === GLUTEN);
    expect(gluten).toBeTruthy();
    const highProtein = JSON.parse(JSON.stringify(gluten)) as SharedEvidenceSnapshot['prevailing'][number];
    highProtein.subjectKey = 'packet_claims|statement:high protein';
    highProtein.versionId = 'ver_refresh_high_protein';
    highProtein.admissionSeq = 99;
    highProtein.evidence = {
      ...highProtein.evidence,
      claimKey: 'high protein',
      claimValue: 'High protein',
      exactWording: 'High protein',
      evidenceId: `${BARCODE}|packet_claims|high protein|v1`,
    };
    const nextSnapshot: SharedEvidenceSnapshot = {
      ...BARKERS_SNAPSHOT,
      generatedAt: BARKERS_SNAPSHOT.generatedAt + 1,
      prevailing: [...BARKERS_SNAPSHOT.prevailing, highProtein],
    };
    const second = await calculateTrustScore(barkersCatalogue(), {
      authoritativeSnapshot: nextSnapshot,
      publicationSettled: true,
    });
    expect((second.rveelGovernedPacketClaims || []).map((row) => row.exactWording)).toEqual([
      GLUTEN,
      PRESERVATIVES,
      'High protein',
    ]);
    expect(second._publication?.claims.publicationStatus).toBe('rated');
    expect(second._publication?.claims.publishedScore).toBe(12);
    expect(second._truscore_analysis?.claimsAssessment?.packet_context_points).toBe(-3);
    expect(first._publication?.claims.publishedScore).not.toBe(second._publication?.claims.publishedScore);
  });
});
