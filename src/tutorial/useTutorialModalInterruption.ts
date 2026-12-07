import { useEffect } from 'react';
import { setTutorialInterruption } from './tutorialController';

/** Stable reasons for interactive in-app modals that should hide the tour while open. */
export const TUTORIAL_INTERRUPTION_MANUAL_ENTRY = 'modal:manual_entry';
export const TUTORIAL_INTERRUPTION_CONTRIBUTION = 'modal:contribution';

/**
 * Pauses the tour while an interactive modal is visible, and resumes the same step when it closes.
 * Clearing on unmount prevents a stale interruption if the hosting screen goes away mid-modal.
 * Opening or closing a modal never advances the tour by itself.
 */
export function useTutorialModalInterruption(reason: string, visible: boolean): void {
  useEffect(() => {
    setTutorialInterruption(reason, visible);
    return () => setTutorialInterruption(reason, false);
  }, [reason, visible]);
}
