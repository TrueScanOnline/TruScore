import React from 'react';
import { Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import { useSettingsStore } from '../../store/useSettingsStore';

export default function AppPreferencesScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { darkMode, language, units, setDarkMode, setUnits } = useSettingsStore();

  const unitsLabel = units === 'metric' ? t('settings.metric') : t('settings.imperial');

  const handleUnits = () => {
    Alert.alert(t('settings.units'), t('settings.units'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('settings.metric'), onPress: () => setUnits('metric') },
      { text: t('settings.imperial'), onPress: () => setUnits('imperial') },
    ]);
  };

  return (
    <AccountScreenShell
      title={t('account.appPreferences')}
      onBack={() => navigation.goBack()}
      testID="account-preferences-screen"
    >
      <AccountSection title={t('settings.appearance')}>
        <AccountRow
          icon="moon-outline"
          label={t('settings.darkMode')}
          subtitle={t('account.darkModeSubtitle')}
          switchValue={!!darkMode}
          onSwitchChange={setDarkMode}
          testID="account-pref-dark-mode"
        />
      </AccountSection>

      <AccountSection title={t('settings.languageRegion')}>
        <AccountRow
          icon="language-outline"
          label={t('settings.language')}
          subtitle={t('account.languageEnglishOnly')}
          value={language === 'en' ? 'English' : 'English'}
          testID="account-pref-language"
        />
        <AccountRow
          icon="resize-outline"
          label={t('settings.units')}
          subtitle={t('account.unitsSubtitle')}
          value={unitsLabel}
          onPress={handleUnits}
          testID="account-pref-units"
        />
      </AccountSection>

      {/* Analytics preference remains in the store but is not shown as a tracking control
          because no collection pipeline currently reads analyticsEnabled. */}
    </AccountScreenShell>
  );
}
