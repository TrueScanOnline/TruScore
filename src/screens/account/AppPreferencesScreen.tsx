import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import AccountSegmentedControl from '../../components/account/AccountSegmentedControl';
import { useSettingsStore } from '../../store/useSettingsStore';
import TutorialAnchor from '../../tutorial/TutorialAnchor';

type Units = 'metric' | 'imperial';

/**
 * English is the only MVP locale (MVP_ENABLED_UI_LOCALES); Language is display-only, not a selector.
 * Analytics preference stays in the store but is not shown: no collection pipeline reads analyticsEnabled.
 */
export default function AppPreferencesScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const darkMode = useSettingsStore((s) => s.darkMode);
  const units = useSettingsStore((s) => s.units);
  const setDarkMode = useSettingsStore((s) => s.setDarkMode);
  const setUnits = useSettingsStore((s) => s.setUnits);

  return (
    <AccountScreenShell
      title={t('account.appPreferences')}
      onBack={() => navigation.goBack()}
      testID="account-preferences-screen"
    >
      <TutorialAnchor id="preferences.appearance">
        <AccountSection title={t('account.appearance')} grouped>
          <AccountRow
            icon="moon-outline"
            label={t('account.darkMode')}
            subtitle={t('account.darkModeSubtitle')}
            switchValue={!!darkMode}
            onSwitchChange={(v) => void setDarkMode(v)}
            testID="account-pref-dark-mode"
            isLast
          />
        </AccountSection>
      </TutorialAnchor>

      <TutorialAnchor id="preferences.units">
        <AccountSection title={t('account.languageUnits')} grouped footer={t('account.unitsFooter')}>
          <AccountRow
            icon="language-outline"
            label={t('account.language')}
            detail={t('account.languageEnglish')}
            testID="account-pref-language"
          />
          <AccountRow icon="resize-outline" label={t('account.units')} testID="account-pref-units" isLast />
          <View style={styles.unitsControl}>
            <AccountSegmentedControl<Units>
              accessibilityLabel={t('account.units')}
              selected={units}
              onSelect={(value) => void setUnits(value)}
              options={[
                {
                  value: 'metric',
                  label: t('account.unitsMetric'),
                  caption: t('account.unitsMetricCaption'),
                  testID: 'account-pref-units-metric',
                },
                {
                  value: 'imperial',
                  label: t('account.unitsImperial'),
                  caption: t('account.unitsImperialCaption'),
                  testID: 'account-pref-units-imperial',
                },
              ]}
              testID="account-pref-units-control"
            />
          </View>
        </AccountSection>
      </TutorialAnchor>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  unitsControl: { paddingHorizontal: 14, paddingBottom: 14, marginTop: -4 },
});
