import React from 'react';
import { Alert, Linking, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';
import { productIdentity } from '../../config/productIdentity';

export default function HelpSupportScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const supportEmail = productIdentity.supportEmail;

  const openSupportEmail = async () => {
    if (!supportEmail) {
      Alert.alert(t('account.helpSupport'), t('account.helpNoEmailConfigured'));
      return;
    }
    const url = `mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent('Rveel help')}`;
    const can = await Linking.canOpenURL(url);
    if (!can) {
      Alert.alert(t('account.helpSupport'), t('account.helpEmailUnavailable', { email: supportEmail }));
      return;
    }
    await Linking.openURL(url);
  };

  return (
    <AccountScreenShell
      title={t('account.helpSupport')}
      onBack={() => navigation.goBack()}
      testID="account-help-screen"
    >
      <Text style={[styles.lead, { color: emerald.muted }]}>{t('account.helpLead')}</Text>

      <AccountSection title={t('account.helpGuidance')}>
        <AccountRow
          icon="book-outline"
          label={t('account.helpBasics')}
          subtitle={t('account.helpBasicsBody')}
          onPress={() => Alert.alert(t('account.helpBasics'), t('account.helpBasicsBody'))}
          testID="account-help-basics"
        />
        <AccountRow
          icon="scan-outline"
          label={t('account.helpScanning')}
          subtitle={t('account.helpScanningBody')}
          onPress={() => Alert.alert(t('account.helpScanning'), t('account.helpScanningBody'))}
          testID="account-help-scanning"
        />
      </AccountSection>

      <AccountSection title={t('account.helpContact')}>
        {supportEmail ? (
          <AccountRow
            icon="mail-outline"
            label={t('account.emailSupport')}
            subtitle={supportEmail}
            onPress={() => void openSupportEmail()}
            testID="account-help-email"
          />
        ) : (
          <AccountRow
            icon="mail-outline"
            label={t('account.emailSupport')}
            subtitle={t('account.helpNoEmailConfigured')}
            disabled
            testID="account-help-email-unavailable"
          />
        )}
      </AccountSection>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 14, lineHeight: 20, marginBottom: 12, marginHorizontal: 4 },
});
