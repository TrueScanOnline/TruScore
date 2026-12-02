/**
 * A contributor credential is only presented to the authority that issued it. A credential cached
 * under the unscoped v1 key, or for another environment or backend, is never sent.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { transmitSessionToAuthority } from '../../../evidenceAuthority/device';
import { PACKET_SESSION_STORAGE_KEY } from '../../../packetContribution/sessionStore';
import { PACKET_SESSION_SCHEMA, type PacketContributionSession } from '../../../packetContribution/types';

const BARCODE = '9300673555555';
const LEGACY_KEY = '@rveel_evidence_contributor_credential_v1';

function session(): PacketContributionSession {
  return {
    schema: PACKET_SESSION_SCHEMA,
    sessionId: 'scope-session',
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
        sessionId: 'scope-session',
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

describe('contributor credential scope', () => {
  const storage = new Map<string, string>();
  let issued: string[];
  let bearers: string[];

  beforeEach(() => {
    storage.clear();
    issued = [];
    bearers = [];
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'production';
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => storage.get(key) ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
      storage.set(key, value);
    });
    (global.fetch as jest.Mock).mockImplementation(
      async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
        if (!init?.body) return { ok: true, status: 200, json: async () => ({ authorityEnv: 'production' }) };
        const body = JSON.parse(init.body) as Record<string, unknown>;
        if (body.action === 'issue-credential') {
          const token = `fresh-${new URL(url).host}-${issued.length}`;
          issued.push(token);
          return { ok: true, status: 200, json: async () => ({ token }) };
        }
        bearers.push(String(init.headers?.Authorization || ''));
        return { ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) };
      }
    );
  });

  afterEach(() => {
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
    delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  });

  async function transmit() {
    storage.set(PACKET_SESSION_STORAGE_KEY, JSON.stringify([session()]));
    return transmitSessionToAuthority('scope-session');
  }

  test('a legacy unscoped credential is never presented', async () => {
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://authority.example';
    storage.set(LEGACY_KEY, 'stale-uat-credential');
    await transmit();
    expect(issued).toHaveLength(1);
    expect(bearers.length).toBeGreaterThan(0);
    expect(bearers.every((value) => value === `Bearer ${issued[0]}`)).toBe(true);
    expect(storage.get(LEGACY_KEY)).toBe('stale-uat-credential');
  });

  test('a credential issued by one backend is not reused for another', async () => {
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://uat.example';
    await transmit();
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://authority.example';
    await transmit();
    expect(issued).toEqual(['fresh-uat.example-0', 'fresh-authority.example-1']);
    expect(bearers.some((value) => value.includes('uat.example') && value.endsWith('-1'))).toBe(false);
  });

  test('the same backend and environment reuse the cached credential', async () => {
    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://authority.example';
    await transmit();
    await transmit();
    expect(issued).toHaveLength(1);
  });
});
