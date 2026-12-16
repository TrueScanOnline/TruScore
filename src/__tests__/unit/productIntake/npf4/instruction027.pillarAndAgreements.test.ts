/**
 * NPF4 Instruction 027 — pillar invitation consistency + Community Agreements.
 * @jest-environment node
 *
 * Uses live dedicated NPF4 UAT Community Agreement API (not fabricated responses).
 */
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import {
  CLAIMS_ADD_PACKET_CLAIMS_PILLAR_LABEL,
  highlightContributionOffer,
  highlightContributionTap,
} from '../../../../lib/scoreHighlights/highlightContributionLinks';
import {
  ingredientsInformationRepresented,
  nutritionInformationRepresented,
  originsInformationRepresented,
  packetInformationRepresented,
  resultContributionActions,
} from '../../../../contribution/resultContributionActions';
import type { Product } from '../../../../types/product';
import type { ContributionOpportunity } from '../../../../lib/rateability/types';

/** Real HTTP — Jest replaces global.fetch with jest.fn(). */
function liveHttpJson(url: string): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json: Record<string, unknown> = {};
          try {
            json = JSON.parse(text) as Record<string, unknown>;
          } catch {
            json = { raw: text };
          }
          resolve({ status: res.statusCode || 0, json });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

const ROOT = path.join(__dirname, '../../../../../');
const EVIDENCE_DIR = path.join(
  ROOT,
  'docs/uat/native-product-intake/evidence/npf4-027-pillar-agreements'
);
const WAFER = '9414125000103';
const BACKEND = (
  process.env.NPF_BACKEND_ORIGIN ||
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  'https://truscoreapi-npf4-uat.vercel.app'
).replace(/\/$/, '');

function live(domain: string, routeKey: string): ContributionOpportunity {
  return { material: true, domain, routeStatus: 'live', routeKey };
}

function basePublication(overrides: Partial<{
  nutrition: 'resolved' | 'unassessed';
  ingredient: 'resolved' | 'unassessed';
  origins: 'resolved' | 'unassessed';
  packet: 'assessed' | 'unassessed_or_incomplete';
  claimsStatus: 'nr' | 'rated';
  transparencyStatus: 'nr' | 'rated';
}> = {}): Product['_publication'] {
  return {
    settled: true,
    body: {
      publicationStatus: 'rated',
      publishedScore: 12,
      assessmentLanes: {
        nutrition: overrides.nutrition ?? 'resolved',
        processing: 'resolved',
      },
      s26: {
        contributionOpportunity: live('ingredients_nutrition', 'ingredients_nutrition'),
      },
    },
    planet: {
      publicationStatus: 'rated',
      publishedScore: 12,
      assessmentLanes: { broad_environment: 'resolved', packaging_fallback: 'resolved' },
    },
    claims: {
      publicationStatus: overrides.claimsStatus ?? 'rated',
      publishedScore: overrides.claimsStatus === 'nr' ? null : 12,
      assessmentLanes: {
        packet: overrides.packet ?? 'assessed',
        benchmark: 'assessed',
      },
      s26: { contributionOpportunity: live('packet_claims', 'packet_claims') },
    },
    transparency: {
      publicationStatus: overrides.transparencyStatus ?? 'rated',
      publishedScore: 12,
      assessmentLanes: {
        ingredient_clarity: overrides.ingredient ?? 'resolved',
        origins: overrides.origins ?? 'resolved',
      },
      s26: { contributionOpportunity: live('origins', 'origins') },
    },
    overall: { publicationStatus: 'rated', publishedScore: 48 },
  };
}

const settled = { publicationSettled: true as const };

describe('027 — four-pillar invitation consistency', () => {
  const prevGuided = process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION;
  const prevEnv = process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;

  beforeAll(() => {
    process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = '1';
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'uat';
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  });

  afterAll(() => {
    if (prevGuided === undefined) delete process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION;
    else process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = prevGuided;
    if (prevEnv === undefined) delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
    else process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = prevEnv;
  });

  it('suppresses Transparency Add origins when Product Origins card already represents origins', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({
        ingredient: 'resolved',
        origins: 'unassessed',
        transparencyStatus: 'rated',
      }),
      rveelGovernedOrigins: [
        {
          evidenceId: 'ev_o',
          claimType: 'made_in',
          subjectKey: 'origins|made_in',
          countries: ['New Zealand'],
          confidence: 'limited',
        },
      ],
    } as Product;
    expect(originsInformationRepresented(product)).toBe(true);
    expect(resultContributionActions(product).originsAction).toBe('update');
    expect(highlightContributionOffer(product, 'Open', settled).links).toEqual([]);
    expect(highlightContributionTap(product, 'Open', 'origins', settled)).toBeNull();
  });

  it('keeps Ingredients Add when ingredients missing while origins are represented', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({
        ingredient: 'unassessed',
        origins: 'unassessed',
        transparencyStatus: 'nr',
      }),
      rveelGovernedOrigins: [
        {
          evidenceId: 'ev_o',
          claimType: 'made_in',
          subjectKey: 'origins|made_in',
          countries: ['New Zealand'],
          confidence: 'limited',
        },
      ],
    } as Product;
    const links = highlightContributionOffer(product, 'Open', settled).links;
    expect(links.map((l) => l.label)).toEqual(['Add ingredients']);
    expect(links.some((l) => l.destination === 'origins')).toBe(false);
  });

  it('suppresses Body Add nutrition when nutriments are already shown', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({ nutrition: 'unassessed' }),
      nutriments: { carbohydrates_100g: 72.1, 'energy-kj_100g': 1500 },
    } as Product;
    expect(nutritionInformationRepresented(product)).toBe(true);
    expect(highlightContributionOffer(product, 'Body', settled).links).toEqual([]);
  });

  it('suppresses Ethics Add when packet absence is established; Planet stays empty', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({
        packet: 'unassessed_or_incomplete',
        claimsStatus: 'nr',
      }),
      rveelPacketAbsenceEstablished: true,
    } as Product;
    expect(packetInformationRepresented(product)).toBe(true);
    expect(highlightContributionOffer(product, 'Ethics', settled).links).toEqual([]);
    expect(highlightContributionOffer(product, 'Planet', settled).links).toEqual([]);
  });

  it('still offers Add packet claims when packet lane is empty and eligible', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({
        packet: 'unassessed_or_incomplete',
        claimsStatus: 'nr',
      }),
    } as Product;
    const labels = highlightContributionOffer(product, 'Ethics', settled).links.map((l) => l.label);
    expect(labels).toContain(CLAIMS_ADD_PACKET_CLAIMS_PILLAR_LABEL);
  });

  it('does not treat ingredients text alone as nutrition representation', () => {
    const product = {
      barcode: WAFER,
      _publication: basePublication({ nutrition: 'unassessed' }),
      rveelGovernedIngredientsText: 'Wheat flour',
    } as Product;
    expect(ingredientsInformationRepresented(product)).toBe(true);
    expect(nutritionInformationRepresented(product)).toBe(false);
    expect(highlightContributionOffer(product, 'Body', settled).links.map((l) => l.label)).toEqual([
      'Add nutrition',
    ]);
  });
});

describe('027 — Community Agreements live NPF4 API', () => {
  const matrix: Array<Record<string, unknown>> = [];

  afterAll(() => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'acceptance-matrix.json'),
      JSON.stringify(
        {
          instruction: '027',
          backend: BACKEND,
          wafer: WAFER,
          at: new Date().toISOString(),
          communityAgreementLive: matrix,
        },
        null,
        2
      ),
      'utf8'
    );
  });

  it('returns eligible zero-count for all four groups on wafer barcode', async () => {
    const groups = ['nutrition', 'ingredients', 'origins', 'packet_information'] as const;
    for (const cardGroup of groups) {
      const url = `${BACKEND}/api/community-agreement?barcode=${encodeURIComponent(WAFER)}&cardGroup=${cardGroup}`;
      const response = await liveHttpJson(url);
      const body = response.json as {
        ok?: boolean;
        eligible?: boolean;
        count?: number;
        revisionId?: string;
        reason?: string;
      };
      matrix.push({ cardGroup, status: response.status, body });
      expect(response.status).toBe(200);
      expect(body.eligible).toBe(true);
      expect(typeof body.count).toBe('number');
      expect(body.count).toBeGreaterThanOrEqual(0);
      expect(String(body.revisionId || '').length).toBeGreaterThan(10);
    }
  }, 60000);

  it('does not fabricate eligibility for an unknown barcode with no prevailing targets', async () => {
    const url = `${BACKEND}/api/community-agreement?barcode=0000000000000&cardGroup=origins`;
    const response = await liveHttpJson(url);
    const body = response.json as { eligible?: boolean; count?: number; reason?: string };
    matrix.push({ cardGroup: 'origins', barcode: '0000000000000', status: response.status, body });
    expect(response.status).toBe(200);
    expect(body.eligible).toBe(false);
  }, 30000);
});
