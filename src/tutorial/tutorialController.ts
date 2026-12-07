/**
 * Tour controller: which step is showing, which screen anchors are measurable, and whether the
 * operating system has interrupted the app. It owns no product, score, preference, favourite,
 * contribution or purchase state, and its only write is the tutorial status key.
 */
import { create } from 'zustand';
import { mountedTutorialSteps, type TutorialStep } from './tutorialSteps';
import { loadTutorialState, saveTutorialState, type TutorialStatus } from './tutorialPersistence';

export type TutorialRect = { x: number; y: number; width: number; height: number };

export type TutorialAnchorEntry = {
  measure: () => Promise<TutorialRect | null>;
  /** Scrolls the owning screen so the anchor is on screen. */
  reveal?: () => void;
  /** Governed display state the owning screen already shows (e.g. overall publication status). */
  meta?: Record<string, unknown>;
};

export type TutorialSource = 'first_run' | 'resume' | 'replay';

type TutorialState = {
  active: boolean;
  stepIndex: number;
  steps: TutorialStep[];
  source: TutorialSource | null;
  /** Set by onboarding after a persisted legal acceptance; consumed when the tour starts. */
  pendingAutoStart: TutorialSource | null;
  interruptions: string[];
  anchors: Record<string, TutorialAnchorEntry>;
  anchorVersion: number;
};

export const useTutorialStore = create<TutorialState>(() => ({
  active: false,
  stepIndex: 0,
  steps: [],
  source: null,
  pendingAutoStart: null,
  interruptions: [],
  anchors: {},
  anchorVersion: 0,
}));

/** Pure: auto-offer only after first-run acceptance (or an interrupted tour), never after completion or skip. */
export function shouldAutoOfferTutorial(args: {
  pending: TutorialSource | null;
  persistedStatus: TutorialStatus;
}): boolean {
  if (!args.pending) return false;
  if (args.persistedStatus === 'completed' || args.persistedStatus === 'skipped') return false;
  if (args.pending === 'resume') return args.persistedStatus === 'in_progress';
  return true;
}

/** Pure: index after Next; null means the tour has finished. */
export function nextStepIndex(index: number, count: number): number | null {
  return index + 1 < count ? index + 1 : null;
}

export function previousStepIndex(index: number): number {
  return Math.max(0, index - 1);
}

export function currentTutorialStep(state: Pick<TutorialState, 'active' | 'steps' | 'stepIndex'> = useTutorialStore.getState()) {
  if (!state.active) return null;
  return state.steps[state.stepIndex] ?? null;
}

export function requestFirstRunTutorial(): void {
  useTutorialStore.setState({ pendingAutoStart: 'first_run' });
}

/** On launch: a tour the user started but never finished or skipped is offered once more. */
export async function primeTutorialResume(): Promise<void> {
  const persisted = await loadTutorialState();
  if (persisted.status === 'in_progress' && !useTutorialStore.getState().pendingAutoStart) {
    useTutorialStore.setState({ pendingAutoStart: 'resume' });
  }
}

/** Starts the pending auto-offer if it is still allowed. Returns whether the tour started. */
export async function consumePendingTutorial(): Promise<boolean> {
  const pending = useTutorialStore.getState().pendingAutoStart;
  if (!pending) return false;
  useTutorialStore.setState({ pendingAutoStart: null });
  const persisted = await loadTutorialState();
  if (!shouldAutoOfferTutorial({ pending, persistedStatus: persisted.status })) return false;
  startTutorial(pending);
  return true;
}

export function startTutorial(source: TutorialSource): void {
  const steps = mountedTutorialSteps();
  if (steps.length === 0) return;
  useTutorialStore.setState({ active: true, stepIndex: 0, steps, source, pendingAutoStart: null });
  void saveTutorialState('in_progress', steps[0].id);
}

export function goToNextTutorialStep(): void {
  const { active, stepIndex, steps } = useTutorialStore.getState();
  if (!active) return;
  const next = nextStepIndex(stepIndex, steps.length);
  if (next === null) {
    finishTutorial();
    return;
  }
  useTutorialStore.setState({ stepIndex: next });
  void saveTutorialState('in_progress', steps[next].id);
}

export function goToPreviousTutorialStep(): void {
  const { active, stepIndex, steps } = useTutorialStore.getState();
  if (!active) return;
  const previous = previousStepIndex(stepIndex);
  useTutorialStore.setState({ stepIndex: previous });
  void saveTutorialState('in_progress', steps[previous]?.id ?? null);
}

export function jumpToTutorialStep(id: TutorialStep['id']): void {
  const { active, steps } = useTutorialStore.getState();
  if (!active) return;
  const index = steps.findIndex((step) => step.id === id);
  if (index < 0) return;
  useTutorialStore.setState({ stepIndex: index });
  void saveTutorialState('in_progress', id);
}

export function skipTutorial(): void {
  const { active, steps, stepIndex } = useTutorialStore.getState();
  if (!active) return;
  useTutorialStore.setState({ active: false, stepIndex: 0, source: null });
  void saveTutorialState('skipped', steps[stepIndex]?.id ?? null);
}

export function finishTutorial(): void {
  useTutorialStore.setState({ active: false, stepIndex: 0, source: null });
  void saveTutorialState('completed', 'finish');
}

export function registerTutorialAnchor(id: string, entry: TutorialAnchorEntry): () => void {
  useTutorialStore.setState((state) => ({
    anchors: { ...state.anchors, [id]: entry },
    anchorVersion: state.anchorVersion + 1,
  }));
  return () => {
    useTutorialStore.setState((state) => {
      if (state.anchors[id] !== entry) return state;
      const anchors = { ...state.anchors };
      delete anchors[id];
      return { anchors, anchorVersion: state.anchorVersion + 1 };
    });
  };
}

/**
 * Screens and the host report interruptions (OS focus, permission dialogs, and interactive
 * in-app modals such as Enter Manually or contribution). While interrupted the tour overlay
 * hides; clearing the reason resumes the same step and re-measures anchors.
 */
export function setTutorialInterruption(reason: string, interrupted: boolean): void {
  useTutorialStore.setState((state) => {
    const has = state.interruptions.includes(reason);
    if (interrupted === has) return state;
    return {
      interruptions: interrupted
        ? [...state.interruptions, reason]
        : state.interruptions.filter((item) => item !== reason),
    };
  });
}

export function tutorialInterrupted(): boolean {
  return useTutorialStore.getState().interruptions.length > 0;
}
