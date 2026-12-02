/**
 * CF-01/CF-02: dual thumbs; Agree≠Change; Correct unavailable stays honest (no hide).
 */

import {
  CORRECT_STRUCTURED_UNAVAILABLE_BODY,
  CORRECT_STRUCTURED_UNAVAILABLE_TITLE,
} from '../../../communityAgreement/correctUnavailableCopy';
import { agreementSurfaceGate } from '../../../communityAgreement/surfaceGate';
import { eligibleAgreementChangeJourney } from '../../../communityAgreement/changeJourney';
import type { Product } from '../../../types/product';

function ratedProduct(barcode: string): Product {
  return {
    barcode,
    rveelGovernedPacketClaims: [{ exactWording: 'High Fibre', evidenceId: 'e1' }],
    _publication: {
      settled: true,
      body: {
        publicationStatus: 'rated',
        publishedScore: 12,
        assessmentLanes: { nutrition: 'resolved', processing: 'resolved' },
      },
      planet: {
        publicationStatus: 'rated',
        publishedScore: 12,
        assessmentLanes: { broad_environment: 'resolved', packaging_fallback: 'resolved' },
      },
      claims: {
        publicationStatus: 'rated',
        publishedScore: 12,
        assessmentLanes: { packet: 'assessed', benchmark: 'assessed' },
      },
      transparency: {
        publicationStatus: 'rated',
        publishedScore: 12,
        assessmentLanes: { ingredient_clarity: 'resolved', origins: 'resolved' },
      },
      overall: { publicationStatus: 'rated', publishedScore: 12 },
    },
  } as Product;
}

describe('WP09 dual thumbs Correct unavailable contract', () => {
  const barcode = '9300652817232';

  it('exposes honest non-submitting Correct copy constants', () => {
    expect(CORRECT_STRUCTURED_UNAVAILABLE_TITLE.length).toBeGreaterThan(0);
    expect(CORRECT_STRUCTURED_UNAVAILABLE_BODY).toMatch(/does not change/i);
    expect(CORRECT_STRUCTURED_UNAVAILABLE_BODY).toMatch(/structured correction/i);
  });

  describe('Agree versus Correct eligibility', () => {
    const saved = {
      guided: process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION,
      env: process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV,
    };
    const gateFor = (product: Product) =>
      agreementSurfaceGate('packet_information', product, {
        publicationSettled: true,
        settledBarcode: barcode,
        currentBarcode: barcode,
      });

    beforeEach(() => {
      process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = '1';
      process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'production';
    });

    afterAll(() => {
      process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = saved.guided;
      process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = saved.env;
    });

    it('keeps Agree open when guided contribution is not entitled', () => {
      delete process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION;
      const product = ratedProduct(barcode);
      const gate = gateFor(product);
      expect(gate.ok).toBe(true);
      if (gate.ok) expect(gate.destination).toBeNull();
      expect(
        eligibleAgreementChangeJourney('packet_information', product, { publicationSettled: true }).ok
      ).toBe(false);
    });

    it('keeps Agree open when there is no packet information to change', () => {
      const rated = ratedProduct(barcode);
      const product = {
        ...rated,
        rveelGovernedPacketClaims: [],
        _publication: {
          ...rated._publication!,
          claims: {
            ...rated._publication!.claims!,
            assessmentLanes: { packet: 'not_assessed', benchmark: 'assessed' },
          },
        },
      } as unknown as Product;
      const gate = gateFor(product);
      expect(gate.ok).toBe(true);
      if (gate.ok) expect(gate.destination).toBeNull();
    });

    it('routes Correct to the packet Change journey when it is eligible', () => {
      const gate = gateFor(ratedProduct(barcode));
      expect(gate.ok).toBe(true);
      if (gate.ok) expect(gate.destination).toBe('packetClaims');
    });

    it('fails closed for Agree and Correct while publication is Checking', () => {
      const product = ratedProduct(barcode);
      const checking = {
        ...product,
        _publication: { ...product._publication!, overall: { publicationStatus: 'checking' } },
      } as unknown as Product;
      expect(gateFor(checking).ok).toBe(false);
    });
  });

  it('CommunityAgreementBar keeps Correct control when correctEnabled is false', () => {
    const source = require('fs').readFileSync(
      require('path').join(
        __dirname,
        '../../../components/communityAgreement/CommunityAgreementBar.tsx'
      ),
      'utf8'
    );
    expect(source).toContain('onCorrectUnavailable');
    expect(source).toContain('thumbs-down-outline');
    expect(source).not.toMatch(/correctEnabled \? \([\s\S]*thumbs-down-outline[\s\S]*\) : null/);
  });
});
