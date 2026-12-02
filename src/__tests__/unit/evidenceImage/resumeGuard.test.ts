import fs from 'fs';
import path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { classifyInterruptedResume, currentResumeLaunchId } from '../../../evidenceImage/resumeGuard';
import { retryParkedEvidenceSubmission, retryUnsentEvidenceSubmissions } from '../../../evidenceAuthority/device';
import { __setSessionPersistenceForTests } from '../../../packetContribution/sessionStore';

const OUTBOX_KEY = '@rveel_evidence_outbox_v1';
const BACKEND = 'https://authority.example';
const SCOPE = `production:${BACKEND}`;

describe('interrupted resume classification', () => {
  test('retries once when the previous launch left the first attempt', () => {
    const decision = classifyInterruptedResume(
      { step: 'upload', attempt: 1, startedAt: 10, launchId: 'ln_previous' },
      50
    );
    expect(decision.resume).toBe(true);
    if (decision.resume) {
      expect(decision.marker.attempt).toBe(2);
      expect(decision.marker.launchId).toBe(currentResumeLaunchId);
    }
  });

  test('parks on the second consecutive interrupted launch', () => {
    const decision = classifyInterruptedResume(
      { step: 'upload', attempt: 2, startedAt: 10, launchId: 'ln_previous' },
      50
    );
    expect(decision.resume).toBe(false);
    if (!decision.resume) {
      expect(decision.park).toEqual({ step: 'upload', attempt: 2, interruptedAt: 50 });
    }
  });

  test('a marker from this launch stays in flight', () => {
    const marker = { step: 'submission' as const, attempt: 2, startedAt: 10, launchId: currentResumeLaunchId };
    expect(classifyInterruptedResume(marker, 50)).toEqual({ resume: true, marker });
  });
});

describe('submission resume guard', () => {
  const memory = new Map<string, string>();

  beforeEach(() => {
    memory.clear();
    process.env.EXPO_PUBLIC_BACKEND_URL = BACKEND;
    process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV = 'production';
    __setSessionPersistenceForTests(null);
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (key: string) => memory.get(key) ?? null);
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
      memory.set(key, value);
    });
    (global.fetch as jest.Mock).mockClear();
  });

  afterEach(() => {
    __setSessionPersistenceForTests(null);
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
    delete process.env.EXPO_PUBLIC_EVIDENCE_AUTHORITY_ENV;
  });

  test('a batch without an authority, or for another authority, is never retried', async () => {
    const row = {
      sessionId: 'ses_photo',
      barcode: '9300675000000',
      unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
      status: 'unsent',
      createdAt: 1,
    };
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        { ...row, idempotencyKey: 'legacy' },
        { ...row, idempotencyKey: 'uat', authority: 'uat:https://uat.example' },
        { ...row, idempotencyKey: 'parked-legacy', interruptedResume: { step: 'submission', attempt: 2, interruptedAt: 9 } },
      ])
    );
    const before = memory.get(OUTBOX_KEY);
    await retryUnsentEvidenceSubmissions();
    await retryParkedEvidenceSubmission('parked-legacy');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(memory.get(OUTBOX_KEY)).toBe(before);
  });

  test('retries a submission once after the first interrupted launch', async () => {
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'batch-1',
          sessionId: 'ses_photo',
          barcode: '9300675000000',
          unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
          status: 'unsent',
          createdAt: 1,
          authority: SCOPE,
          resumeInProgress: { step: 'submission', attempt: 1, startedAt: 2, launchId: 'ln_previous' },
        },
      ])
    );
    await retryUnsentEvidenceSubmissions();
    const saved = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(saved[0].interruptedResume).toBeUndefined();
    expect(saved[0].resumeInProgress).toBeUndefined();
    expect(saved[0].status).toBe('unsent');
    expect(saved[0].unitRefs).toHaveLength(1);
  });

  test('does not auto-resume a submission on its second interrupted launch', async () => {
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'batch-1',
          sessionId: 'ses_photo',
          barcode: '9300675000000',
          unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
          status: 'unsent',
          createdAt: 1,
          authority: SCOPE,
          resumeInProgress: { step: 'submission', attempt: 2, startedAt: 2, launchId: 'ln_previous' },
        },
      ])
    );
    await retryUnsentEvidenceSubmissions();
    expect(global.fetch).not.toHaveBeenCalled();
    const saved = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(saved[0].interruptedResume.step).toBe('submission');
    expect(saved[0].interruptedResume.attempt).toBe(2);
    expect(saved[0].resumeInProgress).toBeUndefined();
    expect(saved[0].status).toBe('unsent');
    expect(saved[0].unitRefs).toHaveLength(1);
  });

  test('manual retry of a parked submission runs once', async () => {
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'batch-1',
          sessionId: 'ses_missing',
          barcode: '9300675000000',
          unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
          status: 'unsent',
          createdAt: 1,
          authority: SCOPE,
          interruptedResume: { step: 'submission', attempt: 2, interruptedAt: 9 },
        },
      ])
    );
    await retryParkedEvidenceSubmission('batch-1');
    const saved = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(saved[0].interruptedResume).toBeUndefined();
    expect(saved[0].resumeInProgress).toBeUndefined();
    expect(saved[0].unitRefs).toHaveLength(1);
    expect(saved).toHaveLength(1);
  });

  test('a second manual retry keeps the same outbox row and does not send again', async () => {
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'batch-1',
          sessionId: 'ses_missing',
          barcode: '0000000000000',
          unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
          status: 'unsent',
          createdAt: 1,
          authority: SCOPE,
          interruptedResume: { step: 'submission', attempt: 2, interruptedAt: 9 },
        },
      ])
    );
    await retryParkedEvidenceSubmission('batch-1');
    const writes = (AsyncStorage.setItem as jest.Mock).mock.calls.length;
    await retryParkedEvidenceSubmission('batch-1');
    const saved = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(saved).toHaveLength(1);
    expect(saved[0].idempotencyKey).toBe('batch-1');
    expect(saved[0].unitRefs).toEqual([{ unitId: 'unit-1', revision: 'rev' }]);
    expect((AsyncStorage.setItem as jest.Mock).mock.calls.length).toBe(writes);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('two overlapping retries in one launch do not park the item', async () => {
    let releaseSession: () => void = () => undefined;
    const sessionGate = new Promise<void>((resolve) => {
      releaseSession = resolve;
    });
    let sessionLoads = 0;
    __setSessionPersistenceForTests({
      load: async () => {
        sessionLoads += 1;
        await sessionGate;
        return [];
      },
      save: async () => undefined,
    });
    memory.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'batch-1',
          sessionId: 'ses_photo',
          barcode: '9300675000000',
          unitRefs: [{ unitId: 'unit-1', revision: 'rev' }],
          status: 'unsent',
          createdAt: 1,
          authority: SCOPE,
        },
      ])
    );
    const first = retryUnsentEvidenceSubmissions();
    for (let tick = 0; tick < 40; tick += 1) {
      const mid = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
      if (mid[0]?.resumeInProgress) break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sessionLoads).toBe(1);
    const second = retryUnsentEvidenceSubmissions();
    await second;
    const during = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(sessionLoads).toBe(1);
    expect(during[0].interruptedResume).toBeUndefined();
    expect(during[0].resumeInProgress.launchId).toBe(currentResumeLaunchId);
    expect(during[0].status).toBe('unsent');
    releaseSession();
    await first;
    const saved = JSON.parse(memory.get(OUTBOX_KEY) || '[]');
    expect(saved[0].interruptedResume).toBeUndefined();
    expect(saved[0].resumeInProgress).toBeUndefined();
    expect(saved[0].unitRefs).toHaveLength(1);
    expect(saved).toHaveLength(1);
  });
});

describe('contribution retry controls', () => {
  test('retry photo and retry send keep the entered fields', () => {
    const modal = fs.readFileSync(path.join(__dirname, '../../../components/PacketContributionModal.tsx'), 'utf8');
    const body = modal.slice(modal.indexOf('const retryPhoto'), modal.indexOf('const journey = JOURNEY'));
    expect(body).toContain('retryParkedEvidenceImage(session.sessionId, assetId)');
    expect(body).toContain('retryParkedEvidenceSubmission(idempotencyKey)');
    for (const setter of ['setIngredientsText', 'setAmounts', 'setOrigins', 'setClaims', 'setCerts', 'setPacketQuery']) {
      expect(body).not.toContain(setter);
    }
  });
});
