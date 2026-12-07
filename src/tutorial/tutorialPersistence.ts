/**
 * Local tutorial progress. Its own versioned key: never the settings blob, never legal acceptance,
 * never personal information. Only the tour status and the last step id are stored.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TUTORIAL_STATE_KEY = '@rveel_tutorial_state_v1';
export const TUTORIAL_STATE_VERSION = 1;

export type TutorialStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export type TutorialPersistedState = {
  version: typeof TUTORIAL_STATE_VERSION;
  status: TutorialStatus;
  lastStepId: string | null;
  updatedAt: string | null;
};

const STATUSES: readonly TutorialStatus[] = ['not_started', 'in_progress', 'completed', 'skipped'];

export const DEFAULT_TUTORIAL_STATE: TutorialPersistedState = {
  version: TUTORIAL_STATE_VERSION,
  status: 'not_started',
  lastStepId: null,
  updatedAt: null,
};

export function parseTutorialState(raw: string | null): TutorialPersistedState {
  if (!raw) return DEFAULT_TUTORIAL_STATE;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== TUTORIAL_STATE_VERSION) return DEFAULT_TUTORIAL_STATE;
    if (!STATUSES.includes(parsed.status)) return DEFAULT_TUTORIAL_STATE;
    return {
      version: TUTORIAL_STATE_VERSION,
      status: parsed.status,
      lastStepId: typeof parsed.lastStepId === 'string' ? parsed.lastStepId : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return DEFAULT_TUTORIAL_STATE;
  }
}

export async function loadTutorialState(): Promise<TutorialPersistedState> {
  try {
    return parseTutorialState(await AsyncStorage.getItem(TUTORIAL_STATE_KEY));
  } catch {
    return DEFAULT_TUTORIAL_STATE;
  }
}

/** Resolves false when the write failed; the tour itself never blocks on storage. */
export async function saveTutorialState(status: TutorialStatus, lastStepId: string | null): Promise<boolean> {
  const next: TutorialPersistedState = {
    version: TUTORIAL_STATE_VERSION,
    status,
    lastStepId,
    updatedAt: new Date().toISOString(),
  };
  try {
    await AsyncStorage.setItem(TUTORIAL_STATE_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
