import fs from 'fs';
import path from 'path';
import {
  AGREEMENT_READ_RETRY_DELAYS_MS,
  fetchCommunityAgreementUntilAnswered,
  type AgreementRead,
} from '../../../communityAgreement/client';
import type { CommunityAgreementGetResponse } from '../../../communityAgreement/types';

const answer: CommunityAgreementGetResponse = {
  authorityEnv: 'production',
  barcode: '9414732208565',
  variantKey: '',
  cardGroup: 'packet_information',
  revisionId: 'rev-after-admission',
  count: 0,
  eligible: true,
};

function scripted(results: AgreementRead[]) {
  const calls: number[] = [];
  const read = jest.fn(async () => {
    calls.push(Date.now());
    return results.shift() ?? { kind: 'unanswered' as const };
  });
  return { read, calls };
}

async function flush(ms: number) {
  await jest.advanceTimersByTimeAsync(ms);
}

describe('Community Agreement read after an unanswered request', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('retries an unanswered read until the authority answers', async () => {
    const { read } = scripted([{ kind: 'unanswered' }, { kind: 'unanswered' }, { kind: 'answered', body: answer }]);
    const abort = new AbortController();
    const pending = fetchCommunityAgreementUntilAnswered(
      { barcode: answer.barcode, cardGroup: 'packet_information', signal: abort.signal },
      read
    );
    await flush(AGREEMENT_READ_RETRY_DELAYS_MS[0] + AGREEMENT_READ_RETRY_DELAYS_MS[1]);
    await expect(pending).resolves.toEqual(answer);
    expect(read).toHaveBeenCalledTimes(3);
    expect(read.mock.calls.every(([input]) => input.withCredential === true)).toBe(true);
  });

  it('does not retry a refusal', async () => {
    const { read } = scripted([{ kind: 'refused', status: 400 }]);
    const abort = new AbortController();
    const pending = fetchCommunityAgreementUntilAnswered(
      { barcode: answer.barcode, cardGroup: 'packet_information', signal: abort.signal },
      read
    );
    await flush(60_000);
    await expect(pending).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('stops when the read is abandoned', async () => {
    const { read } = scripted([]);
    const abort = new AbortController();
    const pending = fetchCommunityAgreementUntilAnswered(
      { barcode: answer.barcode, cardGroup: 'packet_information', signal: abort.signal },
      read
    );
    await flush(AGREEMENT_READ_RETRY_DELAYS_MS[0]);
    abort.abort();
    await expect(pending).resolves.toBeNull();
    const callsAtAbort = read.mock.calls.length;
    await flush(120_000);
    expect(read).toHaveBeenCalledTimes(callsAtAbort);
  });

  it('keeps retrying at the longest delay instead of giving up', async () => {
    const { read } = scripted([]);
    const abort = new AbortController();
    void fetchCommunityAgreementUntilAnswered(
      { barcode: answer.barcode, cardGroup: 'packet_information', signal: abort.signal },
      read
    );
    const total = AGREEMENT_READ_RETRY_DELAYS_MS.reduce((sum, ms) => sum + ms, 0);
    await flush(total + 2 * AGREEMENT_READ_RETRY_DELAYS_MS[AGREEMENT_READ_RETRY_DELAYS_MS.length - 1]);
    expect(read.mock.calls.length).toBe(AGREEMENT_READ_RETRY_DELAYS_MS.length + 3);
    abort.abort();
  });
});

describe('CommunityAgreementBar refresh wiring', () => {
  const bar = fs.readFileSync(
    path.join(__dirname, '../../../components/communityAgreement/CommunityAgreementBar.tsx'),
    'utf8'
  );

  it('drops the previous revision count before reading the new revision', () => {
    const reset = bar.indexOf('loadedRevisionRef.current !== local.revisionId');
    const read = bar.indexOf('fetchCommunityAgreementUntilAnswered({');
    expect(reset).toBeGreaterThan(0);
    expect(read).toBeGreaterThan(reset);
    const block = bar.slice(reset, read);
    expect(block).toContain('setRemoteCount(null)');
    expect(block).toContain('setHasAgreed(false)');
  });

  it('re-reads when connectivity returns or the app becomes active', () => {
    expect(bar).toContain('NetInfo.addEventListener');
    expect(bar).toContain("next === 'active'");
    expect(bar).toMatch(/surfaceEnabled, readGeneration\]/);
  });

  it('still shows controls only for a server revision matching the local one', () => {
    expect(bar).toContain('agreementControlsVisible(');
    expect(bar).toContain('if (!visible || remoteCount == null) return null;');
  });
});
