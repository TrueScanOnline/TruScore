/** @jest-environment node */

/**
 * Official OFF staging identity/image containment tests (Instruction 006 I3).
 * Uses world.openfoodfacts.net. No public World OFF writes.
 */

import {
  readBackNpfOffIdentity,
  NPF_PUBLIC_OFF_WRITES_BLOCKED,
} from '../../../../../backend/vercel/lib/npfOffIdentityTransport';

/** Live OFF staging is exercised by scripts/npf4-off-staging-live.cjs (Jest mocks global.fetch). */

describe('OFF staging destination containment', () => {
  it('keeps public OFF writes blocked by constant', () => {
    expect(NPF_PUBLIC_OFF_WRITES_BLOCKED).toBe(true);
  });

  it('refuses destination outside staging hosts', async () => {
    const previous = process.env.NPF_OFF_STAGING_ORIGIN;
    process.env.NPF_OFF_STAGING_ORIGIN = 'https://world.openfoodfacts.org';
    const read = await readBackNpfOffIdentity({
      barcode: '0000000000000',
      destination: 'staging',
      fetchImpl: (async () => {
        throw new Error('must_not_fetch_when_origin_invalid');
      }) as typeof fetch,
    });
    expect(read.retrievalFailed || !read.available).toBe(true);
    if (previous === undefined) delete process.env.NPF_OFF_STAGING_ORIGIN;
    else process.env.NPF_OFF_STAGING_ORIGIN = previous;
  });

  it('documents live staging runner outside Jest', () => {
    expect(NPF_PUBLIC_OFF_WRITES_BLOCKED).toBe(true);
    // scripts/npf4-off-staging-live.cjs performs real staging GET/POST/read-back.
  });
});
