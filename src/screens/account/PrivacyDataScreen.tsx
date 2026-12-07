import React, { useEffect, useState } from 'react';
import { Alert, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';
import { useScanStore } from '../../store/useScanStore';
import { useFavoritesStore } from '../../store/useFavoritesStore';
import { clearCache, getCacheSize } from '../../services/cacheService';
import type { AccountStackParamList } from '../../navigation/tabStackParamLists';
import type { TabParamList } from '../../navigation/AppTabs';

type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<AccountStackParamList, 'PrivacyData'>,
  BottomTabNavigationProp<TabParamList>
>;

/**
 * Local device data only. Must never clear EA credentials / outbox / contribution identity.
 * Clears use existing store/cache APIs exclusively.
 */
export default function PrivacyDataScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const { recentScans, clearHistory } = useScanStore();
  const { favorites, clearFavorites } = useFavoritesStore();
  const [cacheSize, setCacheSize] = useState(0);

  useEffect(() => {
    void getCacheSize().then(setCacheSize);
  }, []);

  const confirmClearHistory = () => {
    Alert.alert(t('settings.clearHistory'), t('history.clearHistoryMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clear'),
        style: 'destructive',
        onPress: async () => {
          await clearHistory();
          Alert.alert(t('common.success'), t('common.success'));
        },
      },
    ]);
  };

  const confirmClearFavorites = () => {
    Alert.alert(t('favorites.clearAllTitle'), t('favorites.clearAllMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clear'),
        style: 'destructive',
        onPress: async () => {
          const result = await clearFavorites();
          if (!result.ok) {
            Alert.alert(
              t('common.error', 'Something went wrong'),
              t(
                'favorites.clearFailed',
                "Favourites couldn't be fully cleared on this device. Please try again."
              )
            );
            return;
          }
          Alert.alert(t('common.success'), t('common.success'));
        },
      },
    ]);
  };

  const confirmClearCache = () => {
    Alert.alert(t('settings.clearCache'), t('settings.clearCacheMessage', { count: cacheSize }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clear'),
        style: 'destructive',
        onPress: async () => {
          await clearCache();
          const size = await getCacheSize();
          setCacheSize(size);
          Alert.alert(t('common.success'), t('common.success'));
        },
      },
    ]);
  };

  return (
    <AccountScreenShell
      title={t('account.privacyData')}
      onBack={() => navigation.goBack()}
      testID="account-privacy-screen"
    >
      <Text style={[styles.note, { color: emerald.muted }]}>{t('account.privacyLocalOnlyNote')}</Text>

      <AccountSection title={t('settings.data')}>
        <AccountRow
          icon="time-outline"
          label={t('settings.scanHistory')}
          value={t('settings.scans', { count: recentScans.length })}
          onPress={() => navigation.navigate('History', { screen: 'HistoryHome' })}
          testID="account-privacy-history"
        />
        <AccountRow
          icon="heart-outline"
          label={t('favorites.title')}
          value={t('favorites.count', { count: favorites.length })}
          onPress={() => navigation.navigate('Favourites', { screen: 'FavouritesHome' })}
          testID="account-privacy-favourites"
        />
        <AccountRow
          icon="folder-outline"
          label={t('settings.cachedProducts')}
          value={t('settings.products', { count: cacheSize })}
          testID="account-privacy-cache-count"
        />
      </AccountSection>

      <AccountSection title={t('account.localClearSection')}>
        <AccountRow
          icon="trash-outline"
          label={t('settings.clearHistory')}
          subtitle={t('account.clearHistorySubtitle')}
          onPress={confirmClearHistory}
          destructive
          testID="account-privacy-clear-history"
        />
        <AccountRow
          icon="heart-dislike-outline"
          label={t('favorites.clearAll')}
          subtitle={t('account.clearFavouritesSubtitle')}
          onPress={confirmClearFavorites}
          destructive
          testID="account-privacy-clear-favourites"
        />
        <AccountRow
          icon="refresh-outline"
          label={t('settings.clearCache')}
          subtitle={t('account.clearCacheSubtitle')}
          onPress={confirmClearCache}
          destructive
          testID="account-privacy-clear-cache"
        />
      </AccountSection>

      <Text style={[styles.note, { color: emerald.muted }]} testID="account-privacy-ea-safeguard">
        {t('account.contributorIdentityPreservedNote')}
      </Text>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 13, lineHeight: 19, marginBottom: 14, marginHorizontal: 4 },
});
