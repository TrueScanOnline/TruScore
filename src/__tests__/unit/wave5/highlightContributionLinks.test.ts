/**
 * Score Highlights look-through invitations follow settled lanes and S26 opportunities.
 * A Highlight and a published number, including zero, do not create a link.
 */

import type { Product } from '../../../types/product';
import type { ContributionOpportunity } from '../../../lib/rateability/types';
import {
  CLAIMS_PACKET_ABSENCE_PILLAR_LABEL,
  HIGHLIGHT_ADD_INFORMATION_HEADING,
  highlightContributionOffer,
  highlightContributionTap,
} from '../../../lib/scoreHighlights/highlightContributionLinks';

const HIGHLIGHT = { byPillar: { Body: [{ storyKey: 'body-highlight' }] } };

function live(domain: string, routeKey: string): ContributionOpportunity {
  return { material: true, domain, routeStatus: 'live', routeKey };
}

function product(input: {
  settled?: boolean;
  omitPublication?: boolean;
  overallStatus?: 'checking' | 'nr' | 'rated';
  nutrition?: 'resolved' | 'unassessed';
  processing?: 'resolved' | 'unassessed';
  packet?: 'assessed' | 'unassessed_or_incomplete';
  ingredient?: 'resolved' | 'unassessed';
  origins?: 'resolved' | 'unassessed' | 'assessed_unresolved_conflict';
  bodyStatus?: 'checking' | 'nr' | 'rated';
  planetStatus?: 'checking' | 'nr' | 'rated';
  claimsStatus?: 'checking' | 'nr' | 'rated';
  transparencyStatus?: 'checking' | 'nr' | 'rated';
  publishedScore?: number | null;
  bodyOpportunity?: ContributionOpportunity | null;
  claimsOpportunity?: ContributionOpportunity | null;
  transparencyOpportunity?: ContributionOpportunity | null;
  planetOpportunity?: ContributionOpportunity | null;
} = {}): Product {
  if (input.omitPublication) return {} as Product;
  return {
    _publication: {
      settled: input.settled !== false,
      body: {
        publicationStatus: input.bodyStatus ?? 'rated',
        publishedScore: input.publishedScore === undefined ? 12 : input.publishedScore,
        assessmentLanes: {
          nutrition: input.nutrition ?? 'resolved',
          processing: input.processing ?? 'resolved',
        },
        s26: { contributionOpportunity: input.bodyOpportunity ?? undefined },
      },
      planet: {
        publicationStatus: input.planetStatus ?? 'rated',
        publishedScore: input.publishedScore === undefined ? 12 : input.publishedScore,
        assessmentLanes: { broad_environment: 'resolved', packaging_fallback: 'resolved' },
        s26: { contributionOpportunity: input.planetOpportunity ?? undefined },
      },
      claims: {
        publicationStatus: input.claimsStatus ?? 'rated',
        // FM-03R: NR Claims must not carry a published number.
        publishedScore:
          input.claimsStatus === 'nr'
            ? input.publishedScore === undefined
              ? null
              : input.publishedScore
            : input.publishedScore === undefined
              ? 12
              : input.publishedScore,
        assessmentLanes: {
          packet: input.packet ?? 'assessed',
          benchmark: 'assessed',
        },
        s26: { contributionOpportunity: input.claimsOpportunity ?? undefined },
      },
      transparency: {
        publicationStatus: input.transparencyStatus ?? 'rated',
        publishedScore: input.publishedScore === undefined ? 12 : input.publishedScore,
        assessmentLanes: {
          ingredient_clarity: input.ingredient ?? 'resolved',
          origins: input.origins ?? 'resolved',
        },
        s26: { contributionOpportunity: input.transparencyOpportunity ?? undefined },
      },
      overall: {
        publicationStatus: input.overallStatus ?? 'rated',
        publishedScore: input.publishedScore === undefined ? 48 : input.publishedScore,
      },
    },
  } as Product;
}

const settled = { publicationSettled: true as const, highlight: HIGHLIGHT };

describe('Score Highlights contribution invitations', () => {
  it('offers nothing while publication is unsettled, even when a Highlight exists', () => {
    const checking = product({
      settled: false,
      overallStatus: 'checking',
      nutrition: 'unassessed',
      bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
    });
    expect(highlightContributionOffer(checking, 'Body', { publicationSettled: false, highlight: HIGHLIGHT })).toEqual({
      links: [],
      heading: null,
    });
    expect(
      highlightContributionOffer(checking, 'Body', { publicationSettled: true, highlight: HIGHLIGHT }).links
    ).toEqual([]);
  });

  it('offers nothing for Checking overall, missing publication, or a missing product', () => {
    expect(
      highlightContributionOffer(product({ overallStatus: 'checking', settled: true }), 'Ethics', settled).links
    ).toEqual([]);
    expect(highlightContributionOffer(product({ omitPublication: true }), 'Open', settled).links).toEqual([]);
    expect(highlightContributionOffer(null, 'Body', settled).links).toEqual([]);
  });

  it('does not invite ingredients from Planet when Planet is Rated or NR', () => {
    const rated = highlightContributionOffer(
      product({
        planetStatus: 'rated',
        ingredient: 'unassessed',
        planetOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      'Planet',
      settled
    );
    const nr = highlightContributionOffer(
      product({ planetStatus: 'nr', overallStatus: 'nr', ingredient: 'unassessed' }),
      'Planet',
      settled
    );
    expect(rated).toEqual({ links: [], heading: null });
    expect(nr).toEqual({ links: [], heading: null });
    expect(JSON.stringify(rated) + JSON.stringify(nr)).not.toMatch(/ingredient|packaging|can still be added/i);
  });

  it('offers Add nutrition only for an unresolved nutrition lane with a live Body opportunity', () => {
    const offer = highlightContributionOffer(
      product({
        nutrition: 'unassessed',
        processing: 'unassessed',
        ingredient: 'unassessed',
        bodyStatus: 'nr',
        bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      'Body',
      settled
    );
    expect(offer.links.map((link) => link.label)).toEqual(['Add nutrition']);
    expect(offer.heading).toBe(HIGHLIGHT_ADD_INFORMATION_HEADING);
  });

  it('does not invent Add ingredients when nutrition is resolved and processing is not', () => {
    const offer = highlightContributionOffer(
      product({
        nutrition: 'resolved',
        processing: 'unassessed',
        ingredient: 'unassessed',
        bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      'Body',
      settled
    );
    // FM-02: resolved nutrition hides Add nutrition; Change nutrition is not offered in the pillar modal.
    expect(offer.links).toEqual([]);
    expect(offer.heading).toBeNull();
  });

  it('offers Add packet claims and the no-claims action while Claims opportunity is live', () => {
    const unassessed = highlightContributionOffer(
      product({
        packet: 'unassessed_or_incomplete',
        claimsStatus: 'nr',
        claimsOpportunity: live('packet_claims', 'packet_claims'),
      }),
      'Ethics',
      settled
    );
    const silent = highlightContributionOffer(
      product({
        packet: 'unassessed_or_incomplete',
        claimsOpportunity: { material: true, domain: 'packet_claims', routeStatus: 'none' },
      }),
      'Ethics',
      settled
    );
    const assessed = highlightContributionOffer(product({ packet: 'assessed' }), 'Ethics', settled);
    expect(unassessed.links.map((link) => ({ label: link.label, kind: link.kind, entryIntent: link.entryIntent }))).toEqual([
      { label: 'Add packet claims >', kind: 'add', entryIntent: undefined },
      {
        label: CLAIMS_PACKET_ABSENCE_PILLAR_LABEL,
        kind: 'absence',
        entryIntent: 'claims_absence_attestation',
      },
    ]);
    expect(silent.links).toEqual([]);
    // FM-02/FM-03: assessed packet lane offers neither Change nor absence.
    expect(assessed.links).toEqual([]);
    expect(assessed.heading).toBeNull();
  });

  it('keeps both Transparency lane actions when S26 names origins, and each lane on its own', () => {
    const both = highlightContributionOffer(
      product({
        ingredient: 'unassessed',
        origins: 'unassessed',
        transparencyStatus: 'nr',
        overallStatus: 'nr',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      'Open',
      settled
    );
    expect(both.links.map((link) => ({ label: link.label, kind: link.kind }))).toEqual([
      { label: 'Add ingredients', kind: 'add' },
      { label: 'Add product origins', kind: 'add' },
    ]);

    const ingredientsOnly = highlightContributionOffer(
      product({
        ingredient: 'unassessed',
        origins: 'resolved',
        transparencyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      'Open',
      settled
    );
    // FM-02: resolved origins hide Change product origins from the pillar modal.
    expect(ingredientsOnly.links.map((link) => link.label)).toEqual(['Add ingredients']);

    const originsOnly = highlightContributionOffer(
      product({
        ingredient: 'resolved',
        origins: 'unassessed',
        transparencyStatus: 'rated',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      'Open',
      settled
    );
    expect(originsOnly.links.map((link) => ({ label: link.label, kind: link.kind, journey: link.journey }))).toEqual([
      { label: 'Add product origins', kind: 'complete', journey: 'add' },
    ]);
  });

  it('suppresses redundant Add when Result cards already represent the information', () => {
    process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = '1';
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';

    const originsRepresented = {
      ...product({
        ingredient: 'resolved',
        origins: 'unassessed',
        transparencyStatus: 'rated',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      rveelGovernedOrigins: [
        {
          evidenceId: 'ev_origin',
          claimType: 'made_in',
          subjectKey: 'origins|made_in',
          countries: ['New Zealand'],
          confidence: 'limited',
        },
      ],
    } as Product;
    expect(highlightContributionOffer(originsRepresented, 'Open', settled).links.map((l) => l.label)).toEqual(
      []
    );

    const nutritionRepresented = {
      ...product({
        nutrition: 'unassessed',
        bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      nutriments: { 'carbohydrates_100g': 72.1, 'energy-kj_100g': 1500 },
    } as Product;
    expect(highlightContributionOffer(nutritionRepresented, 'Body', settled).links).toEqual([]);

    const ingredientsRepresented = {
      ...product({
        ingredient: 'unassessed',
        origins: 'resolved',
        transparencyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      rveelGovernedIngredientsText: 'Wheat flour, salt',
    } as Product;
    expect(highlightContributionOffer(ingredientsRepresented, 'Open', settled).links.map((l) => l.label)).toEqual(
      []
    );

    const packetRepresented = {
      ...product({
        packet: 'unassessed_or_incomplete',
        claimsStatus: 'nr',
        publishedScore: null,
        claimsOpportunity: live('packet_claims', 'packet_claims'),
      }),
      rveelPacketAbsenceEstablished: true,
    } as Product;
    expect(highlightContributionOffer(packetRepresented, 'Ethics', settled).links).toEqual([]);
  });

  it('offers no pillar contribution buttons when every relevant lane is resolved', () => {
    const body = highlightContributionOffer(product(), 'Body', settled);
    const transparency = highlightContributionOffer(product(), 'Open', settled);
    // FM-02: Change actions are reserved for Result cards / Product Information menu.
    expect(body.links).toEqual([]);
    expect(body.heading).toBeNull();
    expect(transparency.links).toEqual([]);
    expect(transparency.heading).toBeNull();
    expect(JSON.stringify(body)).not.toMatch(/Change /);
    expect(JSON.stringify(transparency)).not.toMatch(/Change /);
  });

  it('drops a shown action when publication is missing or the latch closes before the tap', () => {
    const shown = product({
      nutrition: 'unassessed',
      bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
    });
    expect(highlightContributionTap(shown, 'Body', 'nutrition', settled)?.label).toBe('Add nutrition');
    expect(highlightContributionTap(product({ omitPublication: true }), 'Body', 'nutrition', settled)).toBeNull();
    expect(highlightContributionTap(shown, 'Body', 'nutrition', { publicationSettled: false })).toBeNull();
    expect(highlightContributionTap(shown, 'Body', 'ingredients', settled)).toBeNull();
  });

  it('withholds origins Add and complete unless the Transparency opportunity is live', () => {
    const ordinary = {
      ingredient: 'unassessed' as const,
      origins: 'unassessed' as const,
      transparencyStatus: 'nr' as const,
      overallStatus: 'nr' as const,
    };
    const nonLive = highlightContributionOffer(
      product({
        ...ordinary,
        transparencyOpportunity: { material: true, domain: 'origins', routeStatus: 'none' },
      }),
      'Open',
      settled
    );
    const missing = highlightContributionOffer(
      product({ ...ordinary, transparencyOpportunity: null }),
      'Open',
      settled
    );
    expect(nonLive.links.map((link) => link.destination)).not.toContain('origins');
    expect(missing.links.map((link) => link.destination)).not.toContain('origins');

    const addOrigins = highlightContributionOffer(
      product({ ...ordinary, transparencyOpportunity: live('origins', 'origins') }),
      'Open',
      settled
    );
    const completeOrigins = highlightContributionOffer(
      product({
        ingredient: 'resolved',
        origins: 'unassessed',
        transparencyStatus: 'rated',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      'Open',
      settled
    );
    expect(addOrigins.links.map((link) => ({ label: link.label, kind: link.kind, journey: link.journey }))).toEqual([
      { label: 'Add ingredients', kind: 'add', journey: 'add' },
      { label: 'Add product origins', kind: 'add', journey: 'add' },
    ]);
    expect(completeOrigins.links).toContainEqual(
      expect.objectContaining({ label: 'Add product origins', kind: 'complete', journey: 'add' })
    );
  });

  it('fails closed when the selected pillar is Checking even if Overall is Rated', () => {
    const body = highlightContributionOffer(
      product({
        bodyStatus: 'checking',
        overallStatus: 'rated',
        nutrition: 'unassessed',
        bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      }),
      'Body',
      settled
    );
    const claims = highlightContributionOffer(
      product({
        claimsStatus: 'checking',
        overallStatus: 'rated',
        packet: 'unassessed_or_incomplete',
        claimsOpportunity: live('packet_claims', 'packet_claims'),
      }),
      'Ethics',
      settled
    );
    const transparency = highlightContributionOffer(
      product({
        transparencyStatus: 'checking',
        overallStatus: 'rated',
        ingredient: 'unassessed',
        origins: 'unassessed',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      'Open',
      settled
    );
    expect(body.links).toEqual([]);
    expect(claims.links).toEqual([]);
    expect(transparency.links).toEqual([]);

    const nr = highlightContributionOffer(
      product({
        ingredient: 'unassessed',
        origins: 'unassessed',
        transparencyStatus: 'nr',
        overallStatus: 'nr',
        transparencyOpportunity: live('origins', 'origins'),
      }),
      'Open',
      settled
    );
    expect(nr.links.map((link) => link.label)).toEqual(['Add ingredients', 'Add product origins']);
  });

  it('requires an explicit true Result latch for the offer and the tap', () => {
    const ready = product({
      nutrition: 'unassessed',
      bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
    });
    expect(highlightContributionOffer(ready, 'Body').links).toEqual([]);
    expect(highlightContributionOffer(ready, 'Body', { highlight: HIGHLIGHT }).links).toEqual([]);
    expect(highlightContributionOffer(ready, 'Body', { publicationSettled: false }).links).toEqual([]);
    expect(highlightContributionTap(ready, 'Body', 'nutrition')).toBeNull();
    expect(highlightContributionTap(ready, 'Body', 'nutrition', {})).toBeNull();
    expect(highlightContributionTap(ready, 'Body', 'nutrition', { publicationSettled: false })).toBeNull();

    const opened = highlightContributionOffer(ready, 'Body', { publicationSettled: true });
    expect(opened.links.map((link) => link.label)).toEqual(['Add nutrition']);
    expect(highlightContributionTap(ready, 'Body', 'nutrition', { publicationSettled: true })?.label).toBe(
      'Add nutrition'
    );
  });

  it('offers nothing when resolved Transparency evidence has no live Add opportunity', () => {
    const transparency = highlightContributionOffer(
      product({ transparencyOpportunity: null }),
      'Open',
      settled
    );
    // FM-02: no Change fallback in the pillar look-through.
    expect(transparency.links).toEqual([]);
    expect(transparency.heading).toBeNull();
  });

  it('never emits Change kind links from the pillar look-through offer', () => {
    const samples = [
      highlightContributionOffer(product(), 'Body', settled),
      highlightContributionOffer(product({ packet: 'assessed' }), 'Ethics', settled),
      highlightContributionOffer(product(), 'Open', settled),
      highlightContributionOffer(
        product({
          nutrition: 'unassessed',
          bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
        }),
        'Body',
        settled
      ),
      highlightContributionOffer(
        product({
          packet: 'unassessed_or_incomplete',
          claimsOpportunity: live('packet_claims', 'packet_claims'),
        }),
        'Ethics',
        settled
      ),
    ];
    for (const sample of samples) {
      expect(
        sample.links.every((link) => link.kind === 'add' || link.kind === 'complete' || link.kind === 'absence')
      ).toBe(true);
      expect(sample.links.every((link) => link.journey === 'add')).toBe(true);
      expect(JSON.stringify(sample)).not.toMatch(/Change /);
    }
  });

  it('FM-03 hides Claims Add and absence when packet information is already represented', () => {
    const base = {
      packet: 'unassessed_or_incomplete' as const,
      claimsStatus: 'nr' as const,
      claimsOpportunity: live('packet_claims', 'packet_claims'),
    };
    const admitted = product(base) as Product & { rveelPacketAbsenceEstablished?: boolean };
    admitted.rveelPacketAbsenceEstablished = true;
    // Established absence is represented — pillar Add and absence invitations are redundant.
    expect(highlightContributionOffer(admitted, 'Ethics', settled).links).toEqual([]);

    const withClaim = product(base) as Product & {
      rveelGovernedPacketClaims?: Array<{ exactWording: string }>;
    };
    withClaim.rveelGovernedPacketClaims = [{ exactWording: 'High protein' }];
    expect(highlightContributionOffer(withClaim, 'Ethics', settled).links).toEqual([]);

    const checking = highlightContributionOffer(
      product({ ...base, claimsStatus: 'checking', overallStatus: 'rated' }),
      'Ethics',
      settled
    );
    expect(checking.links).toEqual([]);
  });

  it('FM-03 tap resolves absence by linkKey so Add packet is not selected by destination alone', () => {
    const ready = product({
      packet: 'unassessed_or_incomplete',
      claimsStatus: 'nr',
      claimsOpportunity: live('packet_claims', 'packet_claims'),
    });
    const absence = highlightContributionTap(ready, 'Ethics', 'packetClaims', {
      ...settled,
      linkKey: 'packet-absence',
    });
    const add = highlightContributionTap(ready, 'Ethics', 'packetClaims', {
      ...settled,
      linkKey: 'packet',
    });
    expect(absence?.label).toBe(CLAIMS_PACKET_ABSENCE_PILLAR_LABEL);
    expect(absence?.entryIntent).toBe('claims_absence_attestation');
    expect(add?.label).toBe('Add packet claims >');
    expect(add?.entryIntent).toBeUndefined();
  });

  it('FM-03R hides absence when Claims is Rated via benchmark while packet remains unresolved', () => {
    const rated = highlightContributionOffer(
      product({
        packet: 'unassessed_or_incomplete',
        claimsStatus: 'rated',
        publishedScore: 18,
        claimsOpportunity: live('packet_claims', 'packet_claims'),
      }),
      'Ethics',
      settled
    );
    expect(rated.links.map((link) => link.kind)).toEqual(['add']);
    expect(rated.links.some((link) => link.kind === 'absence')).toBe(false);
  });

  it('does not change eligibility when the published score is a genuine zero', () => {
    const lanes = {
      nutrition: 'unassessed' as const,
      processing: 'resolved' as const,
      bodyOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
    };
    const zero = highlightContributionOffer(product({ ...lanes, publishedScore: 0 }), 'Body', settled);
    const scored = highlightContributionOffer(product({ ...lanes, publishedScore: 18 }), 'Body', settled);
    expect(zero.links).toEqual(scored.links);
    expect(zero.heading).toBe(scored.heading);
    expect(zero.links.map((link) => link.label)).toEqual(['Add nutrition']);
  });
});
