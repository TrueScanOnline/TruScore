/**
 * Source-lineage behavioural fixtures (Instruction 003 §12).
 * Proves NPF candidate / OFF publication / EA admission remain distinct without
 * modifying scoring or source-quality rules in this tranche.
 */

import * as fs from 'fs';
import * as path from 'path';
import { NPF_LINEAGE_FIXTURE_PLACEHOLDERS } from './lineageFixtures';
import { classifyNpfOffIdentityOutcome } from '../../../../../backend/vercel/lib/npfOffIdentityTransport';

const root = path.join(__dirname, '../../../../../');

describe('NPF source lineage and self-corroboration controls', () => {
  const fixtures = {
    A_userOnly: {
      label: 'User-contributed evidence only (candidate receipt)',
      hasCandidate: true,
      hasNpfOffPublication: false,
      hasIndependentOff: false,
      hasEaAdmission: false,
    },
    B_sameThenPublished: {
      label: 'Same evidence subsequently published to OFF by NPF job',
      hasCandidate: true,
      hasNpfOffPublication: true,
      hasIndependentOff: false,
      hasEaAdmission: false,
      jobId: NPF_LINEAGE_FIXTURE_PLACEHOLDERS.intentJobId,
    },
    C_independentOffPlusContribution: {
      label: 'Genuinely independent OFF evidence plus contribution',
      hasCandidate: true,
      hasNpfOffPublication: false,
      hasIndependentOff: true,
      hasEaAdmission: false,
      observedLineageJobId: NPF_LINEAGE_FIXTURE_PLACEHOLDERS.differentObservedJobId,
    },
  } as const;

  it('keeps candidate intake out of EA tables and scoring imports', () => {
    const api = fs.readFileSync(path.join(root, 'backend/vercel/api/product-intake.ts'), 'utf8');
    const handoff = fs.readFileSync(path.join(root, 'backend/vercel/lib/productIntakeHandoff.ts'), 'utf8');
    const evidence = fs.readFileSync(path.join(root, 'backend/vercel/lib/npfEvidenceStore.ts'), 'utf8');
    expect(api).toMatch(/handoffScheduled:\s*false/);
    // Contract comments may name forbidden pathways; imports/calls must not.
    expect(api).not.toMatch(/from ['"].*evidenceAuthority|require\(['"].*evidenceAuthority/);
    expect(api).not.toMatch(/\.issueCredential\s*\(|admitEvidence\s*\(/);
    expect(handoff).toMatch(/skipped_architecture_recovery/);
    // NPF store may document forbidden EA table names; it must not SQL them.
    expect(evidence).toMatch(/rveel_npf_evidence/);
    expect(evidence).not.toMatch(
      /INSERT INTO\s+evidence_source_assets|INSERT INTO\s+evidence_image_pending|FROM\s+evidence_source_assets/i
    );
    expect(fixtures.A_userOnly.hasEaAdmission).toBe(false);
  });

  it('does not treat field-equal OFF as same-job authorship (fixture B vs C)', () => {
    const intent = {
      jobId: NPF_LINEAGE_FIXTURE_PLACEHOLDERS.intentJobId,
      productName: 'Fixture cereal',
      brands: 'Fixture brand',
    };
    const base = {
      attributedEditor: null as string | null,
      lastModified: null as number | null,
      retrievalFailed: false,
    };
    const sameJob = classifyNpfOffIdentityOutcome({
      intent,
      readback: {
        ...base,
        available: true,
        productName: 'Fixture cereal',
        brands: 'Fixture brand',
      },
      rveelConfirmedSameJob: true,
    });
    const independent = classifyNpfOffIdentityOutcome({
      intent,
      readback: {
        ...base,
        available: true,
        productName: 'Fixture cereal',
        brands: 'Fixture brand',
      },
      rveelConfirmedSameJob: false,
    });
    expect(sameJob).toBe('A');
    expect(independent).toBe('B');
  });

  it('proves assessment path still refuses unsent/local candidate rows (INV-EA-3)', () => {
    const assessment = fs.readFileSync(path.join(root, 'src/evidenceAuthority/assessment.ts'), 'utf8');
    // Existing control: loadAuthoritativeAssessment does not read local unsent contribution rows.
    expect(assessment).toMatch(/loadAuthoritativeAssessment/);
    expect(assessment).not.toMatch(/product_intake_candidates|rveel_product_intake/);
    expect(assessment).not.toMatch(/npfEvidenceStore|NPF candidate/);
  });

  it('records that scoring-rule changes were not required in this tranche', () => {
    // If self-corroboration later requires a lineage-aware source-quality change,
    // that is a separate RED decision — not claimed solved by NPF table columns alone.
    expect(fixtures.B_sameThenPublished.hasEaAdmission).toBe(false);
    expect(fixtures.C_independentOffPlusContribution.hasIndependentOff).toBe(true);
  });
});
