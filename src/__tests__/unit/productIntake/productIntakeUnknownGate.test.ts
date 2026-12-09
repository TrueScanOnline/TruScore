import { assertUnknownProductForIntake } from '../../../../backend/vercel/lib/productIntakeUnknownGate';

describe('assertUnknownProductForIntake', () => {
  it('allows intake only when OFF reports status=0 (not found)', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      json: async () => ({ status: 0 }),
    })) as unknown as typeof fetch;
    await expect(assertUnknownProductForIntake('516095099046', fetchImpl)).resolves.toEqual({ ok: true });
  });

  it('rejects when the barcode already has a product record', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      json: async () => ({ status: 1, product: { code: '516095099046' } }),
    })) as unknown as typeof fetch;
    const result = await assertUnknownProductForIntake('516095099046', fetchImpl);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('product_already_known');
      expect(result.status).toBe(409);
    }
  });

  it('fails closed on network or API errors instead of treating them as unknown', async () => {
    const network = jest.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;
    const netResult = await assertUnknownProductForIntake('516095099046', network);
    expect(netResult.ok).toBe(false);
    if (!netResult.ok) {
      expect(netResult.reason).toBe('identity_lookup_unavailable');
      expect(netResult.status).toBe(503);
    }

    const httpFail = jest.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    const httpResult = await assertUnknownProductForIntake('516095099046', httpFail);
    expect(httpResult.ok).toBe(false);
    if (!httpResult.ok) expect(httpResult.reason).toBe('identity_lookup_unavailable');
  });
});
