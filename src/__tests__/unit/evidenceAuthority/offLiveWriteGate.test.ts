import {
  offLiveWriteAllowedForBarcode,
  parseOffLiveBarcodeAllowlist,
} from '../../../evidenceAuthority/offLiveWriteGate';

describe('offLiveWriteGate', () => {
  it('parses explicit barcode allowlist only', () => {
    expect(parseOffLiveBarcodeAllowlist('9414125000103, 2099000000088, bad')).toEqual([
      '9414125000103',
      '2099000000088',
    ]);
  });

  it('fails closed for synthetic, production, unset execute, and non-allowlisted barcodes', () => {
    expect(
      offLiveWriteAllowedForBarcode({
        barcode: '2099000000088',
        authorityEnv: 'uat',
        executeFlag: '1',
        allowlistRaw: '2099000000088',
      }).allowed
    ).toBe(false);

    expect(
      offLiveWriteAllowedForBarcode({
        barcode: '9414125000103',
        authorityEnv: 'production',
        executeFlag: '1',
        allowlistRaw: '9414125000103',
      })
    ).toEqual({ allowed: false, reason: 'production' });

    expect(
      offLiveWriteAllowedForBarcode({
        barcode: '9414125000103',
        authorityEnv: 'uat',
        executeFlag: '0',
        allowlistRaw: '9414125000103',
      })
    ).toEqual({ allowed: false, reason: 'execute_unset' });

    expect(
      offLiveWriteAllowedForBarcode({
        barcode: '9414125000103',
        authorityEnv: 'uat',
        executeFlag: '1',
        allowlistRaw: '',
      })
    ).toEqual({ allowed: false, reason: 'not_allowlisted' });
  });

  it('allows only an explicitly allowlisted genuine barcode in UAT', () => {
    expect(
      offLiveWriteAllowedForBarcode({
        barcode: '9414125000103',
        authorityEnv: 'uat',
        executeFlag: '1',
        allowlistRaw: '9414125000103',
      })
    ).toEqual({ allowed: true });
  });
});
