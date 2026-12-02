/**
 * FM-03R: an admitted photo-free absence attestation uses the same once-only celebration as
 * other admitted contributions. Rejected, pending, and errored attestations never celebrate.
 */
import * as fs from 'fs';
import * as path from 'path';

const REPO = path.join(__dirname, '../../../..');

describe('FM-03R admission celebration', () => {
  const result = fs.readFileSync(path.join(REPO, 'app/result/[barcode].tsx'), 'utf8');
  const start = result.indexOf('const submitClaimsAbsenceAttestationFromPillar');
  const handler = result.slice(start, result.indexOf('} finally {', start));

  it('celebrates only inside the admitted branch and only with an authoritative snapshot', () => {
    const admittedBranch = handler.slice(
      handler.indexOf("if (result.status === 'admitted')"),
      handler.indexOf("setClaimsAbsenceAttestationState('failed')")
    );
    expect(admittedBranch).toContain('if (result.snapshot)');
    expect(admittedBranch).toContain('presentContributionCelebration(');
    expect(admittedBranch).toContain('snapshotGeneratedAt: result.snapshot.generatedAt');
    expect(admittedBranch).toContain("'admitted_visible'");
  });

  it('does not celebrate on failure paths', () => {
    expect(handler.split('presentContributionCelebration(').length - 1).toBe(1);
    const failure = handler.slice(handler.indexOf("setClaimsAbsenceAttestationState('failed')"));
    expect(failure).not.toContain('presentContributionCelebration');
  });

  it('keys the celebration on the admitted snapshot so a repeat does not celebrate twice', () => {
    expect(handler).toContain('admissionSubmissionKey({');
  });
});
