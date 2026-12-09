/**
 * Behavioural admission-isolation tests for NPF architectural recovery.
 * Proves rejected handoff cannot mint credentials, admit evidence, or dispatch OFF.
 */

import type { Pool } from 'pg';
import {
  HANDOFF_ISOLATION_STATUS,
  runProductIntakeHandoff,
} from '../../../../backend/vercel/lib/productIntakeHandoff';
import type { IntakeRecord } from '../../../../backend/vercel/lib/productIntakePg';

const mockUpsert = jest.fn();
const mockGet = jest.fn();

jest.mock('../../../../backend/vercel/lib/productIntakeHandoffPg', () => ({
  ensureProductIntakeHandoffSchema: jest.fn(async () => undefined),
  getIntakeHandoff: (...args: unknown[]) => mockGet(...args),
  upsertIntakeHandoff: (...args: unknown[]) => mockUpsert(...args),
}));

describe('NPF handoff behavioural isolation', () => {
  const record: IntakeRecord = {
    receiptId: 'pir_isolation_test',
    receiptToken: 'tok',
    receiptTokenHash: 'hash',
    barcode: '516095099046',
    productName: 'Ice cream wafers',
    brand: null,
    brandUnknown: true,
    ingredientsText: 'Wheat flour',
    nutritionText: 'fat: 1 g',
    originsText: null,
    claimsText: null,
    certificationsText: null,
    photoMeta: [],
    photoBytes: null,
    status: 'received',
    idempotencyKey: 'pi_isolation',
    clientKey: 'test',
    receivedAt: new Date('2026-12-09T00:00:00.000Z'),
  };

  beforeEach(() => {
    mockGet.mockReset();
    mockUpsert.mockReset();
    mockGet.mockResolvedValue(null);
    mockUpsert.mockImplementation(async (_pool: Pool, row: any) => ({
      ...row,
      updatedAt: new Date('2026-12-09T00:00:00.000Z'),
    }));
  });

  it('records isolation status without invoking EA credential mint or OFF dispatch modules', async () => {
    const handoffSrc = require('fs').readFileSync(
      require('path').join(__dirname, '../../../../backend/vercel/lib/productIntakeHandoff.ts'),
      'utf8'
    );
    expect(handoffSrc).not.toMatch(/require\(|from ['"].*evidenceAuthority|from ['"].*offImageDispatch/);
    expect(handoffSrc).not.toMatch(/\.issueCredential\s*\(|finalizeManualTextAsset|dispatchPendingOff|dispatchOffImage/);

    const pool = {} as Pool;
    const outcome = await runProductIntakeHandoff(pool, record);
    expect(outcome.eaStatus).toBe(HANDOFF_ISOLATION_STATUS);
    expect(outcome.offFieldsStatus).toBe(HANDOFF_ISOLATION_STATUS);
    expect(outcome.offImageStatus).toBe(HANDOFF_ISOLATION_STATUS);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    const written = mockUpsert.mock.calls[0][1];
    expect(written.eaStatus).toBe(HANDOFF_ISOLATION_STATUS);
    expect(written.offFieldsStatus).toBe(HANDOFF_ISOLATION_STATUS);
    expect(written.offImageStatus).toBe(HANDOFF_ISOLATION_STATUS);
  });

  it('candidate API cannot schedule or retry governed handoff while gate remains fail-closed', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const api = fs.readFileSync(
      path.join(__dirname, '../../../../backend/vercel/api/product-intake.ts'),
      'utf8'
    );
    expect(api).not.toMatch(/scheduleHandoff|runProductIntakeHandoff\s*\(/);
    expect(api).toContain('retryIgnored');
    expect(api).toContain("RVEEL_NATIVE_PRODUCT_INTAKE_ENABLED === '1'");
  });
});
