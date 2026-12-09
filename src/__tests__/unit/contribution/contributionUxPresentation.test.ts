import * as fs from 'fs';
import * as path from 'path';
import {
  CONTRIBUTION_CAPTURE_GUIDANCE,
  CONTRIBUTION_CATEGORY_TITLE,
  CONTRIBUTION_HEADER,
  CONTRIBUTION_REVIEW_GUIDANCE,
  CONTRIBUTION_STAGES,
  CONTRIBUTION_SUPPORT_LINE,
  contributionNoticePresentation,
  contributionNoticeTone,
  contributionStageIndex,
} from '../../../contributionUx/noticeTone';
import {
  CONTRIBUTION_NOTICE_ADDED,
  CONTRIBUTION_NOTICE_PARTIAL,
  CONTRIBUTION_NOTICE_SAVED,
  contributionAuthorityFailureNotice,
} from '../../../contribution/resultContributionActions';
import {
  PACKET_REVIEW_CHANGE,
  PACKET_REVIEW_REMOVE,
  PACKET_REVIEW_YES,
} from '../../../certifications/resolveCertification';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const modal = read('src/components/PacketContributionModal.tsx');
const result = read('app/result/[barcode].tsx');
const card = read('src/components/productLegal/ProductDataLimitationsCard.tsx');

describe('contribution copy required by the directive', () => {
  it('uses the exact header, support, category, capture and review wording', () => {
    expect(CONTRIBUTION_HEADER).toBe('Help improve this product');
    expect(CONTRIBUTION_SUPPORT_LINE).toBe(
      "Found information on the packaging that's missing or outdated? Help keep Rveel's product information accurate."
    );
    expect(CONTRIBUTION_CATEGORY_TITLE.packetClaims).toBe('Claims & certifications');
    expect(CONTRIBUTION_CATEGORY_TITLE.certifications).toBe('Claims & certifications');
    expect(CONTRIBUTION_CAPTURE_GUIDANCE).toBe(
      'Use a clear photo of the relevant part of the pack, or enter the wording where supported.'
    );
    expect(CONTRIBUTION_REVIEW_GUIDANCE).toBe('Check that the information matches the packaging before submitting.');
    expect(CONTRIBUTION_STAGES).toEqual(['Provide information', 'Review', 'Submit']);
  });

  it('renders that copy in the modal and keeps the governed journey constants', () => {
    for (const marker of [
      '{CONTRIBUTION_HEADER}',
      '{CONTRIBUTION_SUPPORT_LINE}',
      '{categoryTitle}',
      '{CONTRIBUTION_CAPTURE_GUIDANCE}',
      '{CONTRIBUTION_REVIEW_GUIDANCE}',
    ]) {
      expect(modal).toContain(marker);
    }
    expect(modal).toContain("header: 'Packet Claims'");
    expect(modal).toContain('PACKET_REVIEW_YES');
    expect(modal).toContain('PACKET_REVIEW_CHANGE');
    expect(modal).toContain('PACKET_REVIEW_REMOVE');
  });

  it('does not reword the governed Yes / Change / Remove semantics', () => {
    expect(PACKET_REVIEW_YES).toBeTruthy();
    expect(PACKET_REVIEW_CHANGE).toBeTruthy();
    expect(PACKET_REVIEW_REMOVE).toBeTruthy();
    expect(read('src/contributionUx/noticeTone.ts')).not.toMatch(/PACKET_REVIEW_/);
  });
});

describe('stage progress', () => {
  it('maps entry/capture, review and submitting onto the three stages', () => {
    expect(contributionStageIndex('capture', false)).toBe(0);
    expect(contributionStageIndex('entry', false)).toBe(0);
    expect(contributionStageIndex('review', false)).toBe(1);
    expect(contributionStageIndex('review', true)).toBe(2);
  });

  it('only submits from Review; the entry stage moves to Review first', () => {
    // Baseline control: entry advances to review via setPhase('review').
    expect(modal).toContain("setPhase('review')");
    expect(modal).toMatch(/onPress=\{\(\) => setPhase\('review'\)\}|setPhase\('review'\)/);
    expect(modal).toMatch(/phase === 'review' \? \(\s*<TouchableOpacity\s*onPress=\{\(\) => void handleSubmit\(\)\}/);
    expect(modal).not.toContain('onPress={submit}');
  });
});

describe('outcome notices are distinct and never celebrate', () => {
  it('classifies each governed outcome message', () => {
    expect(contributionNoticeTone(`${CONTRIBUTION_NOTICE_PARTIAL} Not added: Organic`)).toBe('partial');
    expect(contributionNoticeTone(CONTRIBUTION_NOTICE_SAVED)).toBe('draft_saved');
    expect(contributionNoticeTone(contributionAuthorityFailureNotice('manual_text_not_finalized'))).toBe('draft_saved');
    expect(contributionNoticeTone(contributionAuthorityFailureNotice('mvp_preselected_only_photo_upload_forbidden'))).toBe(
      'not_supported'
    );
    expect(contributionNoticeTone(contributionAuthorityFailureNotice('mvp_preselected_only_evidence_submit_forbidden'))).toBe(
      'not_supported'
    );
    expect(contributionNoticeTone('That’s already in the list.')).toBe('duplicate');
    expect(contributionNoticeTone('Preparing photo…')).toBe('pending');
    expect(contributionNoticeTone('This photo needs attention.')).toBe('pending');
    expect(contributionNoticeTone('This form is still opening. Submit again in a moment.')).toBe('pending');
    expect(contributionNoticeTone('Choose where the product is from.')).toBe('needs_input');
  });

  it('never celebrates a local draft or claims a score change', () => {
    const draft = contributionNoticePresentation(CONTRIBUTION_NOTICE_SAVED);
    expect(draft.heading).toBe('Not submitted yet');
    for (const message of [CONTRIBUTION_NOTICE_SAVED, `${CONTRIBUTION_NOTICE_PARTIAL} Not added: x`, 'Preparing photo…', 'x']) {
      const presentation = contributionNoticePresentation(message);
      expect(presentation.heading).not.toMatch(/score|thank|congrat|great|success|!/i);
    }
  });

  it('shows the governed message unchanged beneath the tone heading', () => {
    expect(modal).toContain('contributionNoticePresentation(partialNotice)');
    expect(modal).toContain('<Text style={{ color: ink }}>{partialNotice}</Text>');
  });

  it('keeps celebration on complete admission only and the saved notice on failure', () => {
    expect(CONTRIBUTION_NOTICE_ADDED).toBe('Your contribution has been added.');
    expect(result).toMatch(/if \(complete\) \{\s*showContributionNotice\(CONTRIBUTION_NOTICE_ADDED\);/);
    expect(result).toMatch(/onSharedEvidenceFailed=\{\(\) => \{\s*showContributionNotice\(CONTRIBUTION_NOTICE_SAVED\);/);
  });
});

describe('entry safety', () => {
  it('prevents duplicate submits', () => {
    expect(modal).toContain('if (submittingRef.current || busy) return;');
    // Non-unknown path still requires session (baseline control).
    expect(modal).toContain('!session');
    expect(modal).toContain('unknownProductMode ? !unknownReadiness?.allMandatory : !session');
  });

  it('asks before discarding unsent entries on Close or Android back, and blocks close while submitting', () => {
    expect(modal).toContain('onRequestClose={requestClose}');
    expect(modal).toMatch(/onPress=\{requestClose\}\s*disabled=\{busy\}/);
    const body = modal.slice(modal.indexOf('const requestClose = () => {'), modal.indexOf('const fieldHelp ='));
    expect(body).toContain('if (busy || submittingRef.current) return;');
    expect(body).toContain('if (!formDirty()) {');
    expect(body).toContain('Alert.alert(');
  });

  it('leaves the governed submit sequence in place', () => {
    const submit = modal.slice(modal.indexOf('const submit = async () => {'), modal.indexOf('const needsAttention ='));
    expect(submit).toContain('prepareVisibleContribution({');
    expect(submit).toContain('handoffReviewedUnits({');
    expect(submit).toContain('transmitSessionToAuthority(session.sessionId, trace, ceased, created)');
    expect(submit).toContain('retainedAfterPartialAdmission(observations, transmitted.admittedUnitIds)');
    expect(submit).toContain('setPartialNotice(contributionTransportFailureNotice(transmitted.failureReason));');
  });
});

describe('gate and unavailability', () => {
  it('keeps guided contribution off in store and preview profiles', () => {
    const eas = JSON.parse(read('eas.json'));
    for (const profile of ['production', 'preview', 'preview-apk', 'production-apk', 'development']) {
      expect(eas.build[profile].env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION).toBe('0');
    }
    expect(read('app.config.js')).toContain("process.env.EXPO_PUBLIC_MVP_GUIDED_CONTRIBUTION = '0';");
  });

  it('tells the truth on the Result card when no contribution action is offered', () => {
    expect(card).toContain('isGuidedContributionSubmitEnabled()');
    expect(card).toContain('PRODUCT_INFORMATION_CONTRIBUTION_UNAVAILABLE');
    expect(card).toContain("isn't available in this version of Rveel yet.");
    expect(card).toMatch(/hasContributionActions\s*\?\s*t\('result\.productInformationSupport'/);
  });
});
