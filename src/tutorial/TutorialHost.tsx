import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  InteractionManager,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  findNodeHandle,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';
import { resultEmeraldTone, resultPresentation } from '../theme/resultPresentation';
import {
  consumePendingTutorial,
  goToNextTutorialStep,
  goToPreviousTutorialStep,
  primeTutorialResume,
  setTutorialInterruption,
  skipTutorial,
  useTutorialStore,
  type TutorialRect,
} from './tutorialController';
import { currentTutorialRouteName, navigateForTutorial, tutorialNavigationRef } from './tutorialNavigation';
import { contributeStepBody, resultStepBody, type TutorialStep } from './tutorialSteps';
import TutorialSpotlight, { unionRect } from './TutorialSpotlight';
import TutorialIllustration from './TutorialIllustrations';

const SETTLE_MS = 350;
const AUTO_START_DELAY_MS = 900;
const MIN_CARD_HEIGHT = 320;
const STABLE_POLL_MS = 150;
const STABLE_ATTEMPTS = 10;
const UNAVAILABLE_TARGET =
  'This part of the app isn’t on screen right now, so there’s nothing to highlight. Tap Next to carry on.';

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function afterInteractions() {
  return new Promise<void>((resolve) => InteractionManager.runAfterInteractions(() => resolve()));
}

function sameRects(a: (TutorialRect | null)[], b: (TutorialRect | null)[]) {
  return a.every((r, i) => {
    const o = b[i];
    if (!r || !o) return r === o;
    return Math.abs(r.x - o.x) < 1 && Math.abs(r.y - o.y) < 1 && Math.abs(r.height - o.height) < 1;
  });
}

/** Animated scrolls can outlast a fixed delay on slow devices, so wait until positions stop moving. */
async function measureWhenSettled(measures: (() => Promise<TutorialRect | null>)[]) {
  let last = await Promise.all(measures.map((measure) => measure()));
  for (let attempt = 0; attempt < STABLE_ATTEMPTS; attempt += 1) {
    await wait(STABLE_POLL_MS);
    const next = await Promise.all(measures.map((measure) => measure()));
    if (sameRects(last, next)) return next;
    last = next;
  }
  return last;
}

function stepBody(step: TutorialStep, rect: TutorialRect | null, meta: Record<string, unknown> | undefined): string {
  if (step.id === 'result') return rect ? resultStepBody(meta?.publicationStatus) : step.fallbackBody ?? step.body;
  if (step.id === 'contribute') return contributeStepBody(rect !== null);
  if (!rect && step.anchors.length > 0) {
    return step.fallbackBody ?? (step.fallback === 'none' ? `${step.body}\n\n${UNAVAILABLE_TARGET}` : step.body);
  }
  return step.body;
}

/**
 * Overlay that runs the tour over the real app. Mounted once at the root, beside the navigator.
 * It renders nothing while inactive or while the OS has interrupted the app.
 */
export default function TutorialHost() {
  const active = useTutorialStore((s) => s.active);
  const stepIndex = useTutorialStore((s) => s.stepIndex);
  const steps = useTutorialStore((s) => s.steps);
  const anchors = useTutorialStore((s) => s.anchors);
  const anchorVersion = useTutorialStore((s) => s.anchorVersion);
  const interrupted = useTutorialStore((s) => s.interruptions.length > 0);
  const pendingAutoStart = useTutorialStore((s) => s.pendingAutoStart);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const [routeName, setRouteName] = useState<string | null>(currentTutorialRouteName());
  const [rect, setRect] = useState<TutorialRect | null>(null);
  const [measuredStepId, setMeasuredStepId] = useState<string | null>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const rootRef = useRef<View>(null);
  const titleRef = useRef<Text>(null);
  const navigatedStepRef = useRef<string | null>(null);
  const measureToken = useRef(0);
  const step = active ? steps[stepIndex] ?? null : null;

  useEffect(() => {
    void primeTutorialResume();
    const unsubscribe = tutorialNavigationRef.addListener('state', () => setRouteName(currentTutorialRouteName()));
    return unsubscribe;
  }, []);

  // OS interruptions: background, permission dialogs, alerts and native sheets take window focus.
  useEffect(() => {
    const change = AppState.addEventListener('change', (next) =>
      setTutorialInterruption('app_state', next !== 'active')
    );
    const subs =
      Platform.OS === 'android'
        ? [
            AppState.addEventListener('blur', () => setTutorialInterruption('window_focus', true)),
            AppState.addEventListener('focus', () => setTutorialInterruption('window_focus', false)),
          ]
        : [];
    return () => {
      change.remove();
      subs.forEach((sub) => sub.remove());
    };
  }, []);

  // First-run auto-offer: only on the settled Scan home, never during an interruption.
  useEffect(() => {
    if (!pendingAutoStart || active || interrupted || routeName !== 'ScanHome') return undefined;
    let cancelled = false;
    void (async () => {
      await afterInteractions();
      await wait(AUTO_START_DELAY_MS);
      if (cancelled) return;
      const state = useTutorialStore.getState();
      if (state.interruptions.length > 0 || currentTutorialRouteName() !== 'ScanHome') return;
      await consumePendingTutorial();
    })();
    return () => {
      cancelled = true;
    };
  }, [pendingAutoStart, active, interrupted, routeName]);

  // A real scan during the Scan step moves the tour on to the real Result.
  const previousRouteRef = useRef<string | null>(routeName);
  useEffect(() => {
    const previous = previousRouteRef.current;
    previousRouteRef.current = routeName;
    if (step?.id === 'scan' && routeName === 'Result' && previous !== 'Result') goToNextTutorialStep();
  }, [step?.id, routeName]);

  useEffect(() => {
    if (!active) navigatedStepRef.current = null;
  }, [active]);

  // Navigate once per step entry, then measure the step's anchors on the settled screen.
  useEffect(() => {
    if (!step || interrupted) return undefined;
    const token = ++measureToken.current;
    let cancelled = false;
    void (async () => {
      const stepKey = `${stepIndex}:${step.id}`;
      if (navigatedStepRef.current !== stepKey) {
        navigatedStepRef.current = stepKey;
        setMeasuredStepId(null);
        setRect(null);
        if (navigateForTutorial(step.route)) await wait(SETTLE_MS);
      }
      await afterInteractions();
      const present = step.anchors.map((id) => useTutorialStore.getState().anchors[id]).filter(Boolean);
      present[0]?.reveal?.();
      if (present[0]?.reveal) await wait(SETTLE_MS);
      const rootPromise = new Promise<{ x: number; y: number }>((resolve) => {
        const node = rootRef.current;
        if (!node) return resolve({ x: 0, y: 0 });
        node.measureInWindow((x, y) => resolve({ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }));
      });
      const [rootOrigin, rects] = await Promise.all([
        rootPromise,
        measureWhenSettled(present.map((entry) => entry.measure)),
      ]);
      if (cancelled || token !== measureToken.current) return;
      const visible = rects.filter((r): r is TutorialRect => r !== null && r.y + r.height > 0 && r.y < height);
      setOrigin(rootOrigin);
      setRect(unionRect(visible));
      setMeasuredStepId(step.id);
    })();
    return () => {
      cancelled = true;
    };
    // anchors is covered by anchorVersion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.id, stepIndex, interrupted, anchorVersion, routeName, width, height]);

  // Android back steps backwards, and skips from the first step. It never reaches the screen underneath.
  useEffect(() => {
    if (!active || interrupted) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (useTutorialStore.getState().stepIndex > 0) goToPreviousTutorialStep();
      else skipTutorial();
      return true;
    });
    return () => sub.remove();
  }, [active, interrupted]);

  // Drop measured geometry while paused so a stale hole or card cannot flash when the modal closes.
  useEffect(() => {
    if (!interrupted) return;
    measureToken.current += 1;
    setRect(null);
    setMeasuredStepId(null);
  }, [interrupted]);

  useEffect(() => {
    if (!step || measuredStepId !== step.id) return;
    const node = titleRef.current ? findNodeHandle(titleRef.current) : null;
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  }, [step, measuredStepId]);

  const localRect = useMemo(
    () => (rect ? { ...rect, x: rect.x - origin.x, y: rect.y - origin.y } : null),
    [rect, origin]
  );

  if (!step || interrupted) return null;

  const ready = measuredStepId === step.id;
  const meta = step.anchors.map((id) => anchors[id]?.meta).find(Boolean);
  const body = stepBody(step, localRect, meta);
  const showIllustration = ready && !localRect && step.fallback !== 'none';
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const spaceAbove = localRect ? localRect.y - insets.top : 0;
  const spaceBelow = localRect ? height - (localRect.y + localRect.height) - insets.bottom : 0;
  const cardAtTop = localRect ? spaceAbove > spaceBelow : false;
  const roomBeside = (localRect ? Math.max(spaceAbove, spaceBelow) : height) - 24;
  // A large target leaves no room beside it; the card then overlaps the target rather than clipping its text.
  const cardMaxHeight = roomBeside >= MIN_CARD_HEIGHT ? Math.min(height * 0.62, roomBeside) : Math.min(height * 0.55, 460);
  const dimColor = darkMode ? 'rgba(0,0,0,0.72)' : 'rgba(12,24,22,0.62)';
  const ink = emerald.ink;
  const cardPosition = !localRect
    ? { top: Math.max(insets.top + 24, height * 0.14) }
    : cardAtTop
      ? { top: insets.top + 12 }
      : { bottom: insets.bottom + 12 };

  return (
    <View ref={rootRef} style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="tutorial-overlay">
      <TutorialSpotlight
        rect={ready ? localRect : null}
        width={width}
        height={height}
        interactive={step.interactive}
        dimColor={dimColor}
        ringColor={resultPresentation.emerald.action.dark}
      />
      <View
        style={[styles.card, cardPosition, { backgroundColor: emerald.card, borderColor: emerald.line, maxHeight: cardMaxHeight }]}
        accessibilityViewIsModal
        testID={`tutorial-step-${step.id}`}
      >
        <View style={styles.progressRow}>
          <Text style={[styles.progressText, { color: emerald.muted }]} maxFontSizeMultiplier={1.4}>
            {`Step ${stepIndex + 1} of ${steps.length}`}
          </Text>
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {steps.map((item, index) => (
              <View
                key={`${item.id}-${index}`}
                style={[
                  styles.dot,
                  { backgroundColor: index === stepIndex ? emerald.action : emerald.line },
                  index === stepIndex ? styles.dotActive : null,
                ]}
              />
            ))}
          </View>
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} bounces={false}>
          <Text ref={titleRef} style={[styles.title, { color: ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
            {step.title}
          </Text>
          <Text style={[styles.body, { color: emerald.muted }]} maxFontSizeMultiplier={1.6}>
            {body}
          </Text>
          {showIllustration ? (
            <TutorialIllustration
              kind={step.fallback}
              tone={{ ink, muted: emerald.muted, line: emerald.line, chip: emerald.chevronCircle, action: emerald.action }}
            />
          ) : null}
        </ScrollView>
        <View style={styles.actions}>
          {!isFirst ? (
            <TouchableOpacity
              onPress={goToPreviousTutorialStep}
              style={[styles.secondary, { borderColor: emerald.line }]}
              accessibilityRole="button"
              accessibilityLabel="Back"
              testID="tutorial-back"
            >
              <Ionicons name="chevron-back" size={18} color={emerald.action} />
              <Text style={[styles.secondaryText, { color: emerald.action }]} maxFontSizeMultiplier={1.4}>Back</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={goToNextTutorialStep}
            style={[styles.primary, { backgroundColor: resultPresentation.emerald.action.light }]}
            accessibilityRole="button"
            accessibilityLabel={step.primaryLabel}
            testID="tutorial-next"
          >
            <Text style={styles.primaryText} maxFontSizeMultiplier={1.4}>{step.primaryLabel}</Text>
            {isLast ? null : <Ionicons name="arrow-forward" size={18} color="#fff" />}
          </TouchableOpacity>
        </View>
        {!isLast ? (
          <TouchableOpacity
            onPress={skipTutorial}
            style={styles.skip}
            accessibilityRole="button"
            accessibilityLabel="Skip tour"
            accessibilityHint="Closes the tour. You can take it again from Account, Help & Support."
            testID="tutorial-skip"
          >
            <Text style={[styles.skipText, { color: emerald.muted }]} maxFontSizeMultiplier={1.4}>Skip tour</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 14,
    right: 14,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 8,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  progressText: { fontSize: 13, fontWeight: '700' },
  dots: { flexDirection: 'row', gap: 5, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotActive: { width: 18 },
  scroll: { flexGrow: 0, marginTop: 8 },
  scrollContent: { gap: 8, paddingBottom: 4 },
  title: { fontSize: 21, fontWeight: '800' },
  body: { fontSize: 15, lineHeight: 22 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    gap: 2,
  },
  secondaryText: { fontSize: 16, fontWeight: '700' },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
});
