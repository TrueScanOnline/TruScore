import { createNavigationContainerRef } from '@react-navigation/native';
import type { TutorialRoute } from './tutorialSteps';

/** Root container ref used only by the tour to move between tabs. */
export const tutorialNavigationRef = createNavigationContainerRef<any>();

export function currentTutorialRouteName(): string | null {
  if (!tutorialNavigationRef.isReady()) return null;
  return tutorialNavigationRef.getCurrentRoute()?.name ?? null;
}

export function navigateForTutorial(route: TutorialRoute | null): boolean {
  if (!route || !tutorialNavigationRef.isReady()) return false;
  if (route.tab === 'Scan') {
    tutorialNavigationRef.navigate('Main', {
      screen: 'Scan',
      ...(route.screen ? { params: { screen: route.screen } } : {}),
    });
    return true;
  }
  tutorialNavigationRef.navigate('Main', {
    screen: 'Settings',
    params: { screen: route.screen },
  });
  return true;
}
