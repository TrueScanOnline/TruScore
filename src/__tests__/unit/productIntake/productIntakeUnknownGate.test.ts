import { assertUnknownProductForIntake } from '../../../../backend/vercel/lib/productIntakeUnknownGate';
import type { OffFetchResult } from '../../../../backend/vercel/truescan-src/services/offRetrievalOutcome';

describe('assertUnknownProductForIntake (approved OFF resolution contract)', () => {
  it('permits intake only on authoritative not_found', async () => {
    const resolve = jest.fn(async (): Promise<OffFetchResult> => ({ kind: 'not_found' }));
    await expect(assertUnknownProductForIntake('516095099046', resolve)).resolves.toEqual({ ok: true });
    expect(resolve).toHaveBeenCalledWith('516095099046');
  });

  it('rejects when resolution returns a product hit (even if OFF status would be 0)', async () => {
    const resolve = jest.fn(async (): Promise<OffFetchResult> => ({
      kind: 'hit',
      product: { barcode: '516095099046', product_name: 'Ice cream wafers' } as any,
    }));
    const result = await assertUnknownProductForIntake('516095099046', resolve);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('product_already_known');
      expect(result.status).toBe(409);
    }
  });

  it('fails closed on retrieval_error instead of treating it as unknown', async () => {
    const resolve = jest.fn(async (): Promise<OffFetchResult> => ({
      kind: 'retrieval_error',
      reason: 'network_timeout_exhausted',
    }));
    const result = await assertUnknownProductForIntake('516095099046', resolve);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('identity_lookup_unavailable');
      expect(result.status).toBe(503);
    }
  });

  it('fails closed when the resolver throws', async () => {
    const resolve = jest.fn(async (): Promise<OffFetchResult> => {
      throw new Error('boom');
    });
    const result = await assertUnknownProductForIntake('9414125000103', resolve);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('identity_lookup_unavailable');
  });

  it('wires the gate to fetchProductFromOFF rather than a status===0-only check', () => {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const src = fs.readFileSync(
      path.join(__dirname, '../../../../backend/vercel/lib/productIntakeUnknownGate.ts'),
      'utf8'
    );
    expect(src).toContain("from '../truescan-src/services/openFoodFacts'");
    expect(src).toContain('fetchProductFromOFF');
    expect(src).toContain('toWorldOffLookupBarcode');
    expect(src).toContain("result.kind === 'not_found'");
    expect(src).toContain("result.kind === 'hit'");
    expect(src).not.toMatch(/body\.status\s*===\s*0/);
  });
});
