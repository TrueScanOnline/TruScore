/** @jest-environment node */

import {
  evaluateIdempotentReplay,
  fingerprintSubmissionPayload,
} from '../../../../../backend/vercel/lib/npfSubmissionContext';
import {
  evaluateNpfGate1,
  evaluateNpfGate2ForUat,
} from '../../../../../backend/vercel/lib/npfVerificationProtocol';
import {
  sniffImageMime,
  verifyNpfEvidenceImage,
} from '../../../../../backend/vercel/lib/npfEvidenceStore';
import {
  decryptReceiptToken,
  encryptReceiptToken,
} from '../../../../../backend/vercel/lib/productIntakePg';

const basePayload = {
  barcode: '9414125000103',
  submissionId: `pis_${'A'.repeat(32)}`,
  idempotencyKey: 'pi_fixture',
  authorityEnv: 'uat',
  backendOrigin: 'https://truscoreapi-uat.vercel.app',
  productName: 'Fixture cereal',
  photos: [
    {
      kind: 'front_of_pack',
      mimeType: 'image/jpeg',
      base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]).toString('base64'),
    },
  ],
};

describe('NPF4 payload fingerprint and replay', () => {
  it('is canonical across object key ordering and hashes photo content', () => {
    const first = fingerprintSubmissionPayload(basePayload);
    const second = fingerprintSubmissionPayload({
      photos: basePayload.photos,
      productName: basePayload.productName,
      backendOrigin: basePayload.backendOrigin,
      authorityEnv: basePayload.authorityEnv,
      idempotencyKey: basePayload.idempotencyKey,
      submissionId: basePayload.submissionId,
      barcode: basePayload.barcode,
    });
    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.photoContentHashes).toHaveLength(1);
    expect(first.canonicalPayload).not.toContain(basePayload.photos[0].base64);
  });

  it('replays exact fingerprint + submissionId and conflicts otherwise without token leakage', () => {
    const fingerprint = fingerprintSubmissionPayload(basePayload).fingerprint;
    expect(
      evaluateIdempotentReplay({
        existingFingerprint: fingerprint,
        requestFingerprint: fingerprint,
        existingSubmissionId: basePayload.submissionId,
        requestSubmissionId: basePayload.submissionId,
        existingReceiptToken: 'secret_receipt_token',
      })
    ).toEqual({ ok: true, replay: true });

    const conflict = evaluateIdempotentReplay({
      existingFingerprint: fingerprint,
      requestFingerprint: 'b'.repeat(64),
      existingSubmissionId: basePayload.submissionId,
      requestSubmissionId: basePayload.submissionId,
      existingReceiptToken: 'secret_receipt_token',
    });
    expect(conflict.ok).toBe(false);
    expect(JSON.stringify(conflict)).not.toContain('secret_receipt_token');
  });

  it('uses content hashes, not staged upload capability ids, as replay identity', () => {
    const first = fingerprintSubmissionPayload({
      ...basePayload,
      photos: [],
      evidenceAssets: [{ assetId: `npfea_${'a'.repeat(24)}`, sha256: 'c'.repeat(64) }],
    });
    const restaged = fingerprintSubmissionPayload({
      ...basePayload,
      photos: [],
      evidenceAssets: [{ assetId: `npfea_${'b'.repeat(24)}`, sha256: 'c'.repeat(64) }],
    });
    expect(first.fingerprint).toBe(restaged.fingerprint);
    expect(first.canonicalPayload).not.toContain(`npfea_${'a'.repeat(24)}`);
  });

  it('encrypts recoverable receipt tokens with authenticated AES-GCM', () => {
    const kek = 'instruction-004-test-kek-material-at-least-32-bytes';
    const ciphertext = encryptReceiptToken('receipt-secret-value', kek);
    expect(ciphertext).toMatch(/^v1\./);
    expect(ciphertext).not.toContain('receipt-secret-value');
    expect(decryptReceiptToken(ciphertext, kek)).toBe('receipt-secret-value');
    expect(() => decryptReceiptToken(ciphertext, `${kek}-wrong`)).toThrow();
  });
});

describe('NPF evidence verification and NPF-VP-0 gates', () => {
  it('sniffs JPEG/PNG/WebP magic and rejects a declared MIME mismatch', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const webp = Buffer.from('RIFF0000WEBP', 'ascii');
    expect(sniffImageMime(jpeg)).toBe('image/jpeg');
    expect(sniffImageMime(png)).toBe('image/png');
    expect(sniffImageMime(webp)).toBe('image/webp');
    expect(() =>
      verifyNpfEvidenceImage({
        kind: 'front_of_pack',
        mimeType: 'image/png',
        bytes: jpeg,
      })
    ).toThrow('npf_evidence_mime_mismatch');
  });

  it('keeps GATE1 receipt storage separate from explicit human GATE2 approval', () => {
    expect(
      evaluateNpfGate1({
        mandatoryTextValid: true,
        mandatoryEvidenceBytesStored: true,
        evidenceHashesVerified: true,
      })
    ).toEqual({ ok: true, gate: 'GATE1', lifecycleStatus: 'received' });

    expect(
      evaluateNpfGate2ForUat({
        humanDecision: null,
        machineAssists: [{ checkId: 'ocr', outcome: 'pass' }],
      })
    ).toEqual({
      ok: false,
      gate: 'GATE2',
      reason: 'explicit_human_decision_required',
      publishable: false,
    });

    expect(
      evaluateNpfGate2ForUat({
        humanDecision: {
          decision: 'approved',
          reviewerId: 'reviewer_fixture',
          decidedAt: '2026-12-10T00:00:00.000Z',
          notes: 'Mocked UAT fixture reviewed.',
        },
      })
    ).toMatchObject({
      ok: false,
      reason: 'substantive_findings_required',
      publishable: false,
    });

    const findings = {
      barcodeAssociation: { verdict: 'pass' as const, note: 'ok' },
      productIdentity: { verdict: 'pass' as const, note: 'ok' },
      foodBeverageScope: { verdict: 'pass' as const, note: 'ok' },
      productNameAndBrand: { verdict: 'pass' as const, note: 'ok' },
      ingredientsEvidence: { verdict: 'pass' as const, note: 'ok' },
      nutritionBasisUnitsValues: { verdict: 'pass' as const, note: 'ok' },
      requiredEvidenceAssets: { verdict: 'pass' as const, note: 'ok' },
      domainValidation: { verdict: 'pass' as const, note: 'ok' },
      contributorEligibility: { verdict: 'pass' as const, note: 'ok' },
      externalPublicationConsent: { verdict: 'pass' as const, note: 'ok' },
      unresolvedConflicts: { verdict: 'pass' as const, note: 'none' },
    };
    expect(
      evaluateNpfGate2ForUat({
        humanDecision: {
          decision: 'approved',
          reviewerId: 'reviewer_fixture',
          decidedAt: '2026-12-10T00:00:00.000Z',
          notes: 'Mocked UAT fixture reviewed.',
          findings,
        },
      })
    ).toMatchObject({ ok: true, decision: 'approved', publishable: true });
  });
});
