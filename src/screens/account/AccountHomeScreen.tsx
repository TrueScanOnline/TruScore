import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone } from '../../theme/resultPresentation';
import { useScanStore } from '../../store/useScanStore';
import { useFavoritesStore } from '../../store/useFavoritesStore';
import type { AccountStackParamList } from '../../navigation/tabStackParamLists';
import type { TabParamList } from '../../navigation/AppTabs';
import TutorialAnchor from '../../tutorial/TutorialAnchor';

type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<AccountStackParamList, 'AccountHome'>,
  BottomTabNavigationProp<TabParamList>
>;

/**
 * Consumer Account home — guest-first MVP. No registered consumer account exists,
 * so identity copy must stay guest-only (no device/contributor IDs, email or profile).
 * Membership entry may mount here only once MVP_RUNTIME.subscriptionAndPaywall is enabled by founder directive.
 */
export default function AccountHomeScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const recentCount = useScanStore((s) => s.recentScans.length);
  const favouriteCount = useFavoritesStore((s) => s.favorites.length);

  return (
    <AccountScreenShell title={t('account.title')} testID="account-home-screen">
      <View style={[styles.identityCard, resultEmeraldCard(!!darkMode)]} testID="account-guest-card">
        <View style={[styles.avatarRing, { borderColor: emerald.teaserBorder }]}>
          <View style={[styles.avatar, { backgroundColor: emerald.chevronCircle }]}>
            <Ionicons name="person" size={30} color={emerald.action} />
          </View>
        </View>
        <View style={styles.identityCopy}>
          <Text style={[styles.identityTitle, { color: emerald.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.8}>
            {t('account.welcomeTitle')}
          </Text>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: emerald.action }]} />
            <Text style={[styles.identityGuest, { color: emerald.action }]} maxFontSizeMultiplier={1.8}>
              {t('account.guestStatus')}
            </Text>
          </View>
          <Text style={[styles.identityHint, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
            {t('account.guestDeviceExplanation')}
          </Text>
        </View>
      </View>

      <AccountSection title={t('account.sectionActivity')}>
        <View style={styles.activityRow}>
          <ActivityCard
            icon="time-outline"
            label={t('account.recentProducts')}
            count={recentCount}
            hint={t('account.activityOpensHistory')}
            onPress={() => navigation.navigate('History', { screen: 'HistoryHome' })}
            testID="account-activity-recent"
          />
          <ActivityCard
            icon="heart-outline"
            label={t('account.favourites')}
            count={favouriteCount}
            hint={t('account.activityOpensFavourites')}
            onPress={() => navigation.navigate('Favourites', { screen: 'FavouritesHome' })}
            testID="account-activity-favourites"
          />
        </View>
      </AccountSection>

      <AccountSection title={t('account.sectionYourRveel')} grouped>
        <TutorialAnchor id="account.preferences">
          <AccountRow
            icon="options-outline"
            label={t('account.appPreferences')}
            subtitle={t('account.appPreferencesSubtitle')}
            onPress={() => navigation.navigate('AppPreferences')}
            testID="account-row-preferences"
          />
        </TutorialAnchor>
        <AccountRow
          icon="shield-checkmark-outline"
          label={t('account.privacyData')}
          subtitle={t('account.privacyDataSubtitle')}
          onPress={() => navigation.navigate('PrivacyData')}
          testID="account-row-privacy"
        />
        <AccountRow
          icon="help-circle-outline"
          label={t('account.helpSupport')}
          subtitle={t('account.helpSupportSubtitle')}
          onPress={() => navigation.navigate('HelpSupport')}
          testID="account-row-help"
        />
        <AccountRow
          icon="information-circle-outline"
          label={t('account.aboutRveel')}
          subtitle={t('account.aboutRveelSubtitle')}
          onPress={() => navigation.navigate('AboutRveel')}
          testID="account-row-about"
          isLast
        />
      </AccountSection>
    </AccountScreenShell>
  );
}

function ActivityCard({
  icon,
  label,
  count,
  hint,
  onPress,
  testID,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  count: number;
  hint: string;
  onPress: () => void;
  testID: string;
}) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  return (
    <TouchableOpacity
      style={[styles.activityCard, resultEmeraldCard(!!darkMode)]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count}`}
      accessibilityHint={hint}
      testID={testID}
    >
      <View style={styles.activityTop}>
        <View style={[styles.activityIcon, { backgroundColor: emerald.chevronCircle }]}>
          <Ionicons name={icon} size={18} color={emerald.action} />
        </View>
        <Ionicons name="chevron-forward" size={18} color={emerald.muted} />
      </View>
      <Text style={[styles.activityCount, { color: emerald.ink }]} maxFontSizeMultiplier={1.5} testID={`${testID}-count`}>
        {count}
      </Text>
      <Text style={[styles.activityLabel, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    marginBottom: 20,
  },
  avatarRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCopy: { flex: 1 },
  identityTitle: { fontSize: 20, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, marginBottom: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  identityGuest: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  identityHint: { fontSize: 13, lineHeight: 18 },
  activityRow: { flexDirection: 'row', gap: 12 },
  activityCard: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  activityTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activityIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityCount: { fontSize: 28, fontWeight: '700', marginTop: 10 },
  activityLabel: { fontSize: 14, fontWeight: '600', marginTop: 2 },
});
