/**
 * Server MVP input policy + founder contributor allowlist.
 *
 * @jest-environment node
 */
import {
  MVP_CONTRIBUTION_INPUT_POLICY_VERSION,
  founderContributorAllowlistAuthorizes,
  isMvpPreselectedOnlyPolicyActiveServer,
  mvpInputPolicyBypassAuthorized,
  parseFounderContributorAllowlist,
  rejectConsumerPhotoUploadIfPolicyActive,
  rejectEvidenceAuthorityActionIfPolicyActive,
} from '../../../../backend/vercel/lib/mvpContributionInputPolicy';

describe('server mvpContributionInputPolicy + founder allowlist', () => {
  const prevPolicy = process.env.RVEEL_MVP_PRESELECTED_ONLY;
  const prevAllow = process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST;

  afterEach(() => {
    if (prevPolicy === undefined) delete process.env.RVEEL_MVP_PRESELECTED_ONLY;
    else process.env.RVEEL_MVP_PRESELECTED_ONLY = prevPolicy;
    if (prevAllow === undefined) delete process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST;
    else process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST = prevAllow;
  });

  it('is active by default (default-deny for consumers)', () => {
    delete process.env.RVEEL_MVP_PRESELECTED_ONLY;
    expect(isMvpPreselectedOnlyPolicyActiveServer()).toBe(true);
    expect(rejectConsumerPhotoUploadIfPolicyActive({}).ok).toBe(false);
  });

  it('rejects free-form finalize for ordinary consumers', () => {
    process.env.RVEEL_MVP_PRESELECTED_ONLY = '1';
    const denied = rejectEvidenceAuthorityActionIfPolicyActive({
      action: 'finalize-manual-text',
      contributorId: 'rveel_ordinary0001',
      body: {
        domain: 'origins',
        statement: 'Made in NZ',
        originClaimType: 'made_in',
        originCountry: 'New Zealand',
      },
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error).toBe('mvp_preselected_only_evidence_action_forbidden');
      expect(denied.policyVersion).toBe(MVP_CONTRIBUTION_INPUT_POLICY_VERSION);
    }
  });

  it('parses allowlist ids and ignores junk', () => {
    const ids = parseFounderContributorAllowlist('rveel_abcdef012345,not-valid,rveel_short,rveel_fedcba987654');
    expect(ids.has('rveel_abcdef012345')).toBe(true);
    expect(ids.has('rveel_fedcba987654')).toBe(true);
    expect(ids.has('not-valid')).toBe(false);
    expect(ids.has('rveel_short')).toBe(false);
  });

  it('allows allowlisted contributor without admin header', () => {
    process.env.RVEEL_MVP_PRESELECTED_ONLY = '1';
    process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST = 'rveel_founder00001';
    expect(founderContributorAllowlistAuthorizes('rveel_founder00001')).toBe(true);
    expect(
      mvpInputPolicyBypassAuthorized({
        contributorId: 'rveel_founder00001',
        founderAdminToken: 'server-only-token-value',
        adminHeader: undefined,
      })
    ).toBe(true);
    expect(
      rejectEvidenceAuthorityActionIfPolicyActive({
        action: 'authorize-evidence-image',
        contributorId: 'rveel_founder00001',
      }).ok
    ).toBe(true);
    expect(
      rejectEvidenceAuthorityActionIfPolicyActive({
        action: 'authorize-evidence-image',
        contributorId: 'rveel_ordinary0001',
      }).ok
    ).toBe(false);
  });

  it('admin header bypass still works and ordinary consumers stay denied', () => {
    process.env.RVEEL_MVP_PRESELECTED_ONLY = '1';
    delete process.env.RVEEL_FOUNDER_CONTRIBUTOR_ALLOWLIST;
    expect(
      rejectConsumerPhotoUploadIfPolicyActive({
        adminHeader: 'founder-secret-token',
        founderAdminToken: 'founder-secret-token',
      }).ok
    ).toBe(true);
    expect(rejectConsumerPhotoUploadIfPolicyActive({ adminHeader: 'wrong' }).ok).toBe(false);
  });
});
