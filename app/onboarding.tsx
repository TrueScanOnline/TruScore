import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, BackHandler } from 'react-native';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { useTheme } from '../src/theme';
import { resultEmeraldTone, resultPresentation } from '../src/theme/resultPresentation';
import { RveelLockup } from '../src/components/brand/RveelLockup';
import { RootStackParamList } from './_layout';
import OnboardingLegalAcceptanceStep from '../src/components/productLegal/OnboardingLegalAcceptanceStep';
import { requestFirstRunTutorial } from '../src/tutorial/tutorialController';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

/** Skip sits in normal flow below the safe-area inset; absolute positioning ignores that inset. */
const SKIP_ROW_HEIGHT = 48;

const WELCOME_POINTS = [
  { key: 'scan', icon: 'barcode-outline' as const, textKey: 'onboarding.welcomePointScan' },
  { key: 'score', icon: 'leaf-outline' as const, textKey: 'onboarding.welcomePointScore' },
  { key: 'privacy', icon: 'lock-closed-outline' as const, textKey: 'onboarding.welcomePointPrivacy' },
];

/**
 * First-run entry: Welcome → mandatory legal acknowledgements → Main (Scan) → interactive tour.
 * Skipping the welcome only skips the welcome. Onboarding is never completed without a
 * persisted legal acceptance (`completeFirstRunWithLegalAcceptance`).
 */
export default function OnboardingScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const [phase, setPhase] = useState<'welcome' | 'legal'>('welcome');

  useEffect(() => {
    if (phase !== 'legal') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPhase('welcome');
      return true;
    });
    return () => sub.remove();
  }, [phase]);

  const enterApp = () => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'Main', params: { screen: 'Scan', params: { screen: 'ScanHome' } } }],
      })
    );
  };

  const leaveWelcome = async () => {
    if (phase !== 'welcome') return;
    const { legalDisclaimersAcceptedAt, setHasCompletedOnboarding } = useSettingsStore.getState();
    if (!legalDisclaimersAcceptedAt) {
      setPhase('legal');
      return;
    }
    // A persisted acceptance already exists (e.g. onboarding flag was reset); do not ask again.
    await setHasCompletedOnboarding(true);
    requestFirstRunTutorial();
    enterApp();
  };

  const handleSkip = () => void leaveWelcome();

  const handleLegalContinue = async (): Promise<boolean> => {
    const result = await useSettingsStore
      .getState()
      .completeFirstRunWithLegalAcceptance(new Date().toISOString());
    if (!result.ok) return false;
    requestFirstRunTutorial();
    enterApp();
    return true;
  };

  if (phase === 'legal') {
    return (
      <OnboardingLegalAcceptanceStep onContinue={handleLegalContinue} onBack={() => setPhase('welcome')} />
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: page }]} edges={['top', 'bottom']}>
      <View style={styles.skipRow}>
        <TouchableOpacity
          style={styles.skipButton}
          onPress={handleSkip}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={t('onboarding.skipIntro')}
          accessibilityHint={t('onboarding.skipIntroHint')}
          testID="onboarding-skip-intro"
        >
          <Text style={[styles.skipButtonText, { color: emerald.muted }]}>{t('onboarding.skipIntro')}</Text>
        </TouchableOpacity>
      </View>

      {/* Welcome */}
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.welcome}>
        <View style={[styles.lockupDisc, { backgroundColor: resultPresentation.emerald.action.light }]}>
          <RveelLockup tone="light" height={44} />
        </View>
        <Text style={[styles.title, { color: emerald.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
          {t('onboarding.title')}
        </Text>
        <Text style={[styles.description, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
          {t('onboarding.welcomeLead')}
        </Text>
        <View style={styles.points}>
          {WELCOME_POINTS.map((point) => (
            <View key={point.key} style={[styles.point, { borderColor: emerald.line, backgroundColor: emerald.card }]}>
              <View style={[styles.pointIcon, { backgroundColor: emerald.chevronCircle }]}>
                <Ionicons name={point.icon} size={22} color={emerald.action} />
              </View>
              <Text style={[styles.pointText, { color: emerald.ink }]} maxFontSizeMultiplier={1.8}>
                {t(point.textKey)}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={styles.navigationContainer}>
        <TouchableOpacity
          style={[styles.nextButton, { backgroundColor: resultPresentation.emerald.action.light }]}
          onPress={() => void leaveWelcome()}
          accessibilityRole="button"
          accessibilityLabel={t('onboarding.getStarted')}
          testID="onboarding-get-started"
        >
          <Text style={styles.nextButtonText} maxFontSizeMultiplier={1.5}>
            {t('onboarding.getStarted')}
          </Text>
          <Ionicons name="arrow-forward" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={[styles.legalNote, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
          {t('onboarding.welcomeLegalNote')}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  skipRow: {
    height: SKIP_ROW_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  skipButton: {
    minHeight: SKIP_ROW_HEIGHT,
    minWidth: SKIP_ROW_HEIGHT,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  skipButtonText: {
    fontSize: 16,
    fontWeight: '500',
  },
  scrollView: {
    flex: 1,
  },
  welcome: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  lockupDisc: {
    paddingHorizontal: 28,
    paddingVertical: 22,
    borderRadius: 28,
  },
  title: {
    fontSize: 30,
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 28,
    marginBottom: 12,
  },
  description: {
    fontSize: 17,
    textAlign: 'center',
    lineHeight: 25,
    maxWidth: 340,
  },
  points: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 28,
  },
  point: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pointIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
  },
  navigationContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 10,
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    minHeight: 52,
    borderRadius: 26,
    gap: 8,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  legalNote: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
