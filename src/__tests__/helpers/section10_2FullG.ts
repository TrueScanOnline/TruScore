/**
 * Doctrine §10.2 full governed-outcome G exporter (Instruction 021 #4).
 * Compact-G is insufficient: ledgers, Confidence, prevailing, Chaining, Signals, certs required.
 */

import type { Product } from '../../types/product';
import { calculateTruScore } from '../../lib/truscoreEngine';
import { resultContributionActions } from '../../contribution/resultContributionActions';
import {
  publishedHighlightPillarScores,
  publishedOverallVisualScore,
} from '../../utils/truScorePresentation';
import {
  resolveGenuinePillarBreakdown,
  resolveShareOverallScore,
  shareImageScoreState,
} from '../../utils/shareScoreSemantics';
import { firedLedgerFromTruScoreResult } from '../../lib/scoreHighlights/firedLedger';
import { resolveSharedIdentityContext } from '../../identity/resolveSharedIdentityContext';
import { buildBannerAlertsDataFromScanResult } from '../../utils/scanResultPresentation';
import { resolvePacketObservation } from '../../certifications/resolveCertification';
import { compactSection102Case, type CompactG } from './section10_2CompactG';

function product(overrides: Partial<Product> = {}): Product {
  return {
    barcode: '9990000000000',
    product_name: 'Oracle Fixture',
    source: 'openfoodfacts',
    ...overrides,
  } as Product;
}

export type FullSection102G = {
  pillars: {
    Body: number | null;
    Planet: number | null;
    Ethics: number | null;
    Open: number | null;
    scoringUnavailable: boolean;
  };
  ledger: Array<{
    pillar: string;
    id: string | undefined;
    value: number;
    highlightEligible: boolean | undefined;
  }>;
  publication: {
    overall: {
      publicationStatus: string | undefined;
      publishedScore: number | null | undefined;
      confidence: string | undefined;
      confidenceReasonCode: string | undefined;
      s26Code: string | undefined;
      assessmentLanes: unknown;
      contributionOpportunity: unknown;
    };
    body: {
      publicationStatus: string | undefined;
      publishedScore: number | null | undefined;
      confidence: string | undefined;
      confidenceReasonCode: string | undefined;
      s26Code: string | undefined;
      assessmentLanes: unknown;
      contributionOpportunity: unknown;
    };
    planet: {
      publicationStatus: string | undefined;
      publishedScore: number | null | undefined;
      confidence: string | undefined;
    };
    claims: {
      publicationStatus: string | undefined;
      publishedScore: number | null | undefined;
      confidence: string | undefined;
      assessmentLanes: unknown;
    };
    transparency: {
      publicationStatus: string | undefined;
      publishedScore: number | null | undefined;
      confidence: string | undefined;
      assessmentLanes: unknown;
    };
    settled: boolean | undefined;
  };
  actions: ReturnType<typeof resultContributionActions>;
  prevailing: {
    rveelGovernedOrigins: unknown;
    rveelGovernedPacketClaims: unknown;
    rveelGovernedCertifications: unknown;
    rveelPacketAbsenceEstablished: unknown;
    rveelGovernedNutrimentKeys: unknown;
    rveelGovernedIngredientsText: unknown;
  };
  identity: {
    public_market: string | undefined;
    brand_id: string | undefined;
    product_id: string | undefined;
    resolution_status: string | undefined;
  };
  signals: {
    recordIds: string[];
    classes: string[];
    bannerKeys: string[];
  };
  certs: Array<{ kind: string; observedWording?: string; certificationId?: string }>;
  share: {
    overall: number | null;
    genuineBody: number | null;
    genuinePlanet: number | null;
    imageKind: string;
    imageNeutral: boolean;
    visualOverall: number | null;
    highlightBody: number | null;
    highlightPlanet: number | null;
  };
  /** Compact slice retained for subset checks only. */
  compact: CompactG;
};

function pillarPub(pub: ReturnType<typeof calculateTruScore>['publication'], key: 'overall' | 'body' | 'planet' | 'claims' | 'transparency') {
  const row = pub?.[key];
  return {
    publicationStatus: row?.publicationStatus,
    publishedScore: row?.publishedScore ?? null,
    confidence: (row as { confidence?: string } | undefined)?.confidence,
    confidenceReasonCode: (row as { confidenceReasonCode?: string } | undefined)?.confidenceReasonCode,
    s26Code: (row as { s26?: { code?: string } } | undefined)?.s26?.code,
    assessmentLanes: (row as { assessmentLanes?: unknown } | undefined)?.assessmentLanes ?? null,
    contributionOpportunity:
      (row as { contributionOpportunity?: unknown } | undefined)?.contributionOpportunity ?? null,
  };
}

export function exportFullSection102Case(
  overrides: Partial<Product>,
  opts?: {
    publicationSettled?: boolean;
    marketHint?: string;
    certWordings?: string[];
    signalRecords?: Array<{ id: string; class?: string; signalClass?: string }>;
  }
): FullSection102G {
  const p = product(overrides);
  const scored = calculateTruScore(p, undefined, {
    publicationSettled: opts?.publicationSettled !== false,
  });
  const pub = scored.publication;
  const gate = { publicationSettled: opts?.publicationSettled !== false };
  const highlights = publishedHighlightPillarScores(scored, gate);
  const image = shareImageScoreState(scored, gate);
  const withPublication = {
    ...p,
    trust_score: scored.truscore,
    trust_score_breakdown: null,
    _publication: pub,
  };
  const actions = resultContributionActions(withPublication);
  const ledgerRaw = firedLedgerFromTruScoreResult(scored) || [];
  const ledger = ledgerRaw
    .map((row) => ({
      pillar: row.pillar,
      id: row.id,
      value: row.value,
      highlightEligible: row.highlightEligible,
    }))
    .sort((a, b) => `${a.pillar}:${a.id}`.localeCompare(`${b.pillar}:${b.id}`));

  const identity = resolveSharedIdentityContext({
    gtin: p.barcode || '9990000000000',
    product: p,
    marketHint: opts?.marketHint ?? 'NZ',
  });

  const signalRecords = opts?.signalRecords || [];
  const scanLike = {
    terminal_state: 'success',
    barcode: p.barcode,
    market: 'NZ',
    product: null,
    scores: null,
    signals: {
      safety_regulatory: signalRecords.map((row) => ({
        id: row.id,
        class: (row.class || row.signalClass || 'B') as 'A' | 'B' | 'C' | 'D',
        title_key: `signal.${row.id}.title`,
        body_key: `signal.${row.id}.body`,
        why_key: `signal.${row.id}.why`,
        severity: 'low' as const,
        links: [],
        dedupe_key: `fixture:${row.id}`,
      })),
      transparency: [],
      user_preference: [],
      premium_insight: [],
    },
    confidence: { value: 0.9, label: 'high' },
    coverage: { completeness: 0.5, flags: [] },
    sources_trace: [],
    premium: { subscriber: false },
  };
  const banners = buildBannerAlertsDataFromScanResult(
    scanLike as never,
    ((key: string) => key) as never
  );
  const bannerKeys = (banners.alerts || [])
    .map((row) => String(row.id || ''))
    .filter(Boolean)
    .sort();

  const certWordings = opts?.certWordings || ['Fairtrade', 'Rainforest Alliance'];
  const certs = certWordings
    .map((wording) => {
      const resolved = resolvePacketObservation({ observedWording: wording });
      if (resolved.kind === 'certification') {
        return {
          kind: 'certification',
          observedWording: resolved.observedWording,
          certificationId: resolved.certificationId,
        };
      }
      return { kind: resolved.kind, observedWording: wording };
    })
    .sort((a, b) => String(a.certificationId || a.observedWording).localeCompare(String(b.certificationId || b.observedWording)));

  const genuine = resolveGenuinePillarBreakdown(scored, gate);
  const compact = compactSection102Case(overrides, opts);

  return {
    pillars: {
      Body: typeof scored.breakdown?.Body === 'number' ? scored.breakdown.Body : null,
      Planet: typeof scored.breakdown?.Planet === 'number' ? scored.breakdown.Planet : null,
      Ethics: typeof scored.breakdown?.Ethics === 'number' ? scored.breakdown.Ethics : null,
      Open: typeof scored.breakdown?.Open === 'number' ? scored.breakdown.Open : null,
      scoringUnavailable: !!scored.scoringUnavailable,
    },
    ledger,
    publication: {
      overall: pillarPub(pub, 'overall'),
      body: pillarPub(pub, 'body'),
      planet: {
        publicationStatus: pub?.planet?.publicationStatus,
        publishedScore: pub?.planet?.publishedScore ?? null,
        confidence: (pub?.planet as { confidence?: string } | undefined)?.confidence,
      },
      claims: {
        publicationStatus: pub?.claims?.publicationStatus,
        publishedScore: pub?.claims?.publishedScore ?? null,
        confidence: (pub?.claims as { confidence?: string } | undefined)?.confidence,
        assessmentLanes: (pub?.claims as { assessmentLanes?: unknown } | undefined)?.assessmentLanes ?? null,
      },
      transparency: {
        publicationStatus: pub?.transparency?.publicationStatus,
        publishedScore: pub?.transparency?.publishedScore ?? null,
        confidence: (pub?.transparency as { confidence?: string } | undefined)?.confidence,
        assessmentLanes:
          (pub?.transparency as { assessmentLanes?: unknown } | undefined)?.assessmentLanes ?? null,
      },
      settled: pub?.settled,
    },
    actions,
    prevailing: {
      rveelGovernedOrigins: (p as { rveelGovernedOrigins?: unknown }).rveelGovernedOrigins ?? null,
      rveelGovernedPacketClaims:
        (p as { rveelGovernedPacketClaims?: unknown }).rveelGovernedPacketClaims ?? null,
      rveelGovernedCertifications:
        (p as { rveelGovernedCertifications?: unknown }).rveelGovernedCertifications ?? null,
      rveelPacketAbsenceEstablished:
        (p as { rveelPacketAbsenceEstablished?: unknown }).rveelPacketAbsenceEstablished ?? null,
      rveelGovernedNutrimentKeys:
        (p as { rveelGovernedNutrimentKeys?: unknown }).rveelGovernedNutrimentKeys ?? null,
      rveelGovernedIngredientsText:
        (p as { rveelGovernedIngredientsText?: unknown }).rveelGovernedIngredientsText ?? null,
    },
    identity: {
      public_market: identity.public_market,
      brand_id: identity.context.canonical.brand_id,
      product_id: identity.context.canonical.product_id,
      resolution_status: identity.context.quality.resolution_status,
    },
    signals: {
      recordIds: signalRecords.map((row) => row.id).sort(),
      classes: signalRecords
        .map((row) => String(row.class || row.signalClass || ''))
        .filter(Boolean)
        .sort(),
      bannerKeys,
    },
    certs,
    share: {
      overall: resolveShareOverallScore(scored, gate),
      genuineBody: genuine?.Body ?? null,
      genuinePlanet: genuine?.Planet ?? null,
      imageKind: image.kind,
      imageNeutral: image.neutral,
      visualOverall: publishedOverallVisualScore(scored),
      highlightBody: highlights.Body,
      highlightPlanet: highlights.Planet,
    },
    compact,
  };
}

/** Canonical fixture set for full §10.2 G baseline comparison. */
export const fullSection102G = {
  exportAll(): Record<string, FullSection102G> {
    return {
      g01_checking: exportFullSection102Case(
        { nutriscore_grade: 'a', nova_group: 1 },
        { publicationSettled: false }
      ),
      body_nr: exportFullSection102Case({}),
      body_rated: exportFullSection102Case({ nutriscore_grade: 'a', nova_group: 2 }),
      overall_nr_or_rated: exportFullSection102Case({ nutriscore_grade: 'a', nova_group: 2 }),
      c1_c3_checking: exportFullSection102Case(
        { nutriscore_grade: 'b', nova_group: 3 },
        { publicationSettled: false }
      ),
      c1_c3_overall_nr: exportFullSection102Case({}),
      c2_highlights: exportFullSection102Case({ nutriscore_grade: 'e', nova_group: 4 }),
      prevailing_and_certs: exportFullSection102Case(
        {
          nutriscore_grade: 'c',
          nova_group: 3,
          brands: 'Cadbury',
          rveelGovernedIngredientsText: 'Sugar, cocoa butter',
          rveelGovernedOrigins: [{ claimType: 'product_of', primaryCountry: 'New Zealand' }],
          rveelGovernedPacketClaims: [{ exactWording: 'No artificial colours' }],
          rveelGovernedCertifications: ['Fairtrade'],
        } as Partial<Product>,
        {
          certWordings: ['Fairtrade'],
          signalRecords: [],
        }
      ),
    };
  },
};
