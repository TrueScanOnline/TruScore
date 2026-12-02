/**
 * CF-06: a contribution the authority admitted is still acknowledged when the first
 * submit response is lost. The client replays the same idempotency key once and trusts
 * the stored outcome; it never infers admission from matching prevailing evidence.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { transmitSessionToAuthority } from '../../../evidenceAuthority/device';
import { PACKET_SESSION_STORAGE_KEY } from '../../../packetContribution/sessionStore';
import { PACKET_SESSION_SCHEMA, type PacketContributionSession } from '../../../packetContribution/types';
import { contributionTransportFailureNotice } from '../../../contribution/visibleContribution';
import { CONTRIBUTION_NOTICE_SAVED } from '../../../contribution/resultContributionActions';

const BARCODE = '9300673555555';

function reviewedSession(): PacketContributionSession {
  return {
    schema: PACKET_SESSION_SCHEMA,
    sessionId: 'replay-session',
    barcode: BARCODE,
    createdAt: 1,
    updatedAt: 1,
    status: 'open',
    sourceAssets: [],
    derivedAssets: [],
    extractionRuns: [],
    units: [
      {
        unitId: 'unit-origin',
        sessionId: 'replay-session',
        domain: 'origins',
        statement: '',
        originClaimType: 'made_in',
        originCountry: 'New Zealand',
        support: { coverage: 'whole_image', sourceAssetId: 'manual-text:unit-origin' },
        origin: 'manual',
        extractionRunId: null,
        observationId: null,
        disposition: null,
        status: 'reviewed',
      },
    ],
  };
}

const admittedOutcome = {
  outcome: {
    status: 'admitted',
    admittedUnitIds: ['unit-origin'],
    snapshot: {
      barcode: BARCODE,
      authorityEnv: 'production',
      epoch: 'wave4a.production',
      recordClass: 'production',
      generatedAt: 1,
      prevailing: [],
      offDispatch: [],
    },
  },
};

type SubmitReply = 'network' | 'server_error' | 'admitted' | { status: number; error: string };

function mockAuthority(submitReplies: SubmitReply[], finalize: 'ok' | { status: number; error: string } = 'ok') {
  const submitKeys: string[] = [];
  (global.fetch as jest.Mock).mockImplementation(async (_url: string, init?: { body?: string }) => {
    if (!init?.body) return { ok: true, status: 200, json: async () => ({ authorityEnv: 'production' }) };
    const body = JSON.parse(init.body) as Record<string, unknown>;
    if (body.action === 'issue-credential') {
      return { ok: true, status: 200, json: async () => ({ token: 'credential-token' }) };
    }
    if (body.action === 'finalize-manual-text') {
      if (finalize !== 'ok') {
        return { ok: false, status: finalize.status, json: async () => ({ error: finalize.error }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, assetId: 'asset-origin' }) };
    }
    if (body.action === 'submit') {
      submitKeys.push(String(body.idempotencyKey));
      const reply = submitReplies.shift() ?? 'network';
      if (reply === 'network') throw new Error('Network request failed');
      if (reply === 'server_error') return { ok: false, status: 503, json: async () => ({}) };
      if (reply === 'admitted') return { ok: true, status: 200, json: async () => admittedOutcome };
      return { ok: false, status: reply.status, json: async () => ({ error: reply.error }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  });
  return submitKeys;
}

describe('submit replay after a lost authority response (CF-06)', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://authority.example';
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'production';
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => storage.get(key) ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
      storage.set(key, value);
    });
    storage.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([reviewedSession()]));
  });

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
    delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  });

  test('a lost response is replayed with the same idempotency key and the stored admission is acknowledged', async () => {
    const keys = mockAuthority(['network', 'admitted']);
    const transmitted = await transmitSessionToAuthority('replay-session');
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(transmitted.admitted).toBe(true);
    expect(transmitted.admittedUnitIds).toEqual(['unit-origin']);
  });

  test('a 5xx response is replayed once', async () => {
    const keys = mockAuthority(['server_error', 'admitted']);
    const transmitted = await transmitSessionToAuthority('replay-session');
    expect(keys).toHaveLength(2);
    expect(transmitted.admitted).toBe(true);
  });

  test('two lost responses stay pending and are never reported as admitted', async () => {
    const keys = mockAuthority(['network', 'network']);
    const transmitted = await transmitSessionToAuthority('replay-session');
    expect(keys).toHaveLength(2);
    expect(transmitted.admitted).toBe(false);
    expect(transmitted.pendingOutbox).toBe(true);
    expect(transmitted.snapshot).toBeNull();
  });

  test('a policy refusal is not replayed and its reason reaches the consumer notice', async () => {
    const keys = mockAuthority([{ status: 403, error: 'mvp_preselected_only_evidence_submit_forbidden' }]);
    const transmitted = await transmitSessionToAuthority('replay-session');
    expect(keys).toHaveLength(1);
    expect(transmitted.admitted).toBe(false);
    expect(transmitted.failureReason).toBe('mvp_preselected_only_evidence_submit_forbidden');
    const notice = contributionTransportFailureNotice(transmitted.failureReason);
    expect(notice).not.toBe(CONTRIBUTION_NOTICE_SAVED);
    expect(notice).not.toMatch(/UAT/);
  });

  test('a scoped send transmits only the units reviewed for it, never older drafts in the session', async () => {
    const stale = {
      ...reviewedSession().units[0],
      unitId: 'stale-ingredients',
      domain: 'ingredients_nutrition' as const,
      section: 'ingredients' as const,
      statement: 'stale draft text',
      originClaimType: undefined,
      originCountry: undefined,
      support: { coverage: 'whole_image' as const, sourceAssetId: 'manual-text:stale-ingredients' },
    };
    const withStale = reviewedSession();
    withStale.units = [stale, ...withStale.units];
    storage.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([withStale]));
    const finalisedUnits: string[] = [];
    const submittedUnits: string[] = [];
    (global.fetch as jest.Mock).mockImplementation(async (_url: string, init?: { body?: string }) => {
      if (!init?.body) return { ok: true, status: 200, json: async () => ({ authorityEnv: 'production' }) };
      const body = JSON.parse(init.body) as Record<string, unknown>;
      if (body.action === 'issue-credential') return { ok: true, status: 200, json: async () => ({ token: 't' }) };
      if (body.action === 'finalize-manual-text') {
        finalisedUnits.push(String(body.unitId));
        return { ok: true, status: 200, json: async () => ({ ok: true, assetId: `asset-${body.unitId}` }) };
      }
      if (body.action === 'submit') {
        submittedUnits.push(...((body.facts as Array<{ unitId?: string }>) || []).map((fact) => String(fact.unitId)));
        return { ok: true, status: 200, json: async () => admittedOutcome };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    const transmitted = await transmitSessionToAuthority('replay-session', undefined, undefined, ['unit-origin']);
    expect(transmitted.admitted).toBe(true);
    expect(finalisedUnits).toEqual(['unit-origin']);
    expect(submittedUnits).toEqual(['unit-origin']);
  });

  test('a finalisation refusal reason is surfaced instead of the generic saved notice', async () => {
    const keys = mockAuthority([], { status: 403, error: 'mvp_preselected_only_evidence_action_forbidden' });
    const transmitted = await transmitSessionToAuthority('replay-session');
    expect(keys).toHaveLength(0);
    expect(transmitted.admitted).toBe(false);
    expect(transmitted.failureReason).toBe('mvp_preselected_only_evidence_action_forbidden');
  });
});
