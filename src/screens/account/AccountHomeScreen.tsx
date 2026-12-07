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
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../../theme/resultPresentation';
import { useScanStore } from '../../store/useScanStore';
import { useFavoritesStore } from '../../store/useFavoritesStore';
import type { AccountStackParamList } from '../../navigation/tabStackParamLists';
import type { TabParamList } from '../../navigation/AppTabs';

type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<AccountStackParamList, 'AccountHome'>,
  BottomTabNavigationProp<TabParamList>
>;

/**
 * Consumer Account home — guest-first MVP.
 * GREEN presentation only. No auth, paywall, or historical Account merge.
 */
export default function AccountHomeScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const { recentScans } = useScanStore();
  const { favorites } = useFavoritesStore();

  return (
    <AccountScreenShell title={t('account.title')} testID="account-home-screen">
      <AccountSection title={t('account.sectionYourRveel')}>
        <View style={[styles.identityCard, resultEmeraldCard(!!darkMode)]} testID="account-guest-card">
          <View style={[styles.avatar, { backgroundColor: resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'] }]}>
            <Ionicons name="person-outline" size={32} color={emerald.action} />
          </View>
          <View style={styles.identityCopy}>
            <Text style={[styles.identityTitle, { color: emerald.ink }]}>{t('account.yourRveel')}</Text>
            <Text style={[styles.identityGuest, { color: emerald.action }]}>{t('account.usingAsGuest')}</Text>
            <Text style={[styles.identityHint, { color: emerald.muted }]}>
              {t('account.guestDeviceExplanation')}
            </Text>
          </View>
        </View>
      </AccountSection>

      <AccountSection title={t('account.sectionActivity')}>
        <View style={styles.activityRow}>
          <TouchableOpacity
            style={[styles.activityCard, resultEmeraldCard(!!darkMode)]}
            onPress={() => navigation.navigate('History', { screen: 'HistoryHome' })}
            accessibilityRole="button"
            testID="account-activity-scans"
          >
            <Ionicons name="time-outline" size={22} color={emerald.action} />
            <Text style={[styles.activityLabel, { color: emerald.muted }]}>{t('account.scans')}</Text>
            <Text style={[styles.activityCount, { color: emerald.ink }]}>{recentScans.length}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.activityCard, resultEmeraldCard(!!darkMode)]}
            onPress={() => navigation.navigate('Favourites', { screen: 'FavouritesHome' })}
            accessibilityRole="button"
            testID="account-activity-favourites"
          >
            <Ionicons name="heart-outline" size={22} color={emerald.action} />
            <Text style={[styles.activityLabel, { color: emerald.muted }]}>{t('account.favourites')}</Text>
            <Text style={[styles.activityCount, { color: emerald.ink }]}>{favorites.length}</Text>
          </TouchableOpacity>
        </View>
      </AccountSection>

      <AccountSection title={t('account.sectionPreferencesControl')}>
        <AccountRow
          icon="options-outline"
          label={t('account.appPreferences')}
          subtitle={t('account.appPreferencesSubtitle')}
          onPress={() => navigation.navigate('AppPreferences')}
          testID="account-row-preferences"
        />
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

      {/* Future Membership integration point — intentionally no consumer controls while gated. */}
      <View style={styles.membershipReserve} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={[styles.membershipNote, { color: emerald.muted }]} testID="account-membership-dormant">
          {t('account.membershipReserveNote')}
        </Text>
      </View>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  identityCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 16,
    marginBottom: 4,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  identityCopy: { flex: 1 },
  identityTitle: { fontSize: 20, fontWeight: '700', marginBottom: 4 },
  identityGuest: { fontSize: 14, fontWeight: '600', marginBottom: 6 },
  identityHint: { fontSize: 13, lineHeight: 18 },
  activityRow: { flexDirection: 'row', gap: 10 },
  activityCard: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: 14,
    minHeight: 96,
  },
  activityLabel: { fontSize: 13, fontWeight: '600', marginTop: 10 },
  activityCount: { fontSize: 28, fontWeight: '700', marginTop: 4 },
  membershipReserve: { paddingTop: 8, paddingHorizontal: 4 },
  membershipNote: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
