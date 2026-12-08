import * as fs from 'fs';
import * as path from 'path';

const REPO = path.join(__dirname, '../../../..');
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');

describe('product-intake server contract readiness', () => {
  const api = read('backend/vercel/api/product-intake.ts');
  const pg = read('backend/vercel/lib/productIntakePg.ts');

  it('persists all six contribution text fields in segregated candidate storage', () => {
    for (const field of [
      'ingredients_text',
      'nutrition_text',
      'origins_text',
      'claims_text',
      'certifications_text',
      'product_name',
    ]) {
      expect(pg).toContain(field);
    }
    expect(api).toContain('ingredientsText');
    expect(api).toContain('nutritionText');
    expect(api).toContain('originsText');
    expect(api).toContain('claimsText');
    expect(api).toContain('certificationsText');
    expect(pg).toContain('rveel_product_intake_candidates');
    expect(api).toMatch(/Never writes evidence_responses/);
    expect(pg).toMatch(/Never writes evidence_responses/);
  });

  it('documents that server identity gate is still name-OR-photo (not four mandatory fields)', () => {
    // Readiness FAIL for founder Task 1.2 until tightened — keep this assertion intentional.
    expect(api).toContain('if (!productName && !hasFront)');
    expect(api).not.toMatch(/if\s*\(\s*!ingredientsText/);
    expect(api).not.toMatch(/if\s*\(\s*!nutritionText/);
  });

  it('stores front photo bytes and authorises receipt reads by token hash', () => {
    expect(api).toContain('photoBytes: frontBytes');
    expect(pg).toContain('photo_bytes BYTEA');
    expect(pg).toContain('hashReceiptToken');
    expect(pg).toContain('receipt_token_hash');
    expect(api).toContain('getIntakeByReceipt(pool, receiptId, token)');
  });

  it('replays idempotent posts without inserting a second candidate', () => {
    expect(api).toContain('findByIdempotency');
    expect(api).toContain('idempotentReplay: true');
    expect(pg).toContain('idempotency_key TEXT NOT NULL UNIQUE');
  });

  it('keeps production server gate OFF unless RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED=1', () => {
    expect(api).toContain("RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'");
  });
});

describe('unknown-product lifecycle separation', () => {
  const modal = read('src/components/PacketContributionModal.tsx');
  const result = read('app/result/[barcode].tsx');
  const draft = read('src/productIntake/draftStore.ts');

  it('submits unknown-product candidates without EA transmit on the completion path', () => {
    expect(modal).toContain('if (unknownProductMode)');
    expect(modal).toContain('submitUnknownProductCandidate');
    expect(modal).toContain('submitProductIntake');
    // EA transmit remains in file for standard contributions, but unknown path returns first.
    const submitFn = modal.slice(modal.indexOf('const submit = async () => {'));
    const unknownBranch = submitFn.slice(0, submitFn.indexOf('if (!session)'));
    expect(unknownBranch).toContain('submitUnknownProductCandidate');
    expect(unknownBranch).not.toContain('transmitSessionToAuthority');
  });

  it('keeps drafts local and preview gated on durable receipt wiring', () => {
    expect(draft).toContain('PRODUCT_INTAKE_DRAFT_KEY_PREFIX');
    expect(result).toContain('onUnknownProductCandidateReceived');
    expect(result).toContain('ProductIntakeSubmissionPreview');
    expect(result).toContain('product_intake_received');
  });
});
