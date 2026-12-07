import React from 'react';
import { Alert, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';
import { productIdentity } from '../../config/productIdentity';
import { getInstalledAppVersion } from '../../utils/appVersion';

/**
 * About — truthful product identity only.
 * Do not present broken truescan.app legal URLs as working destinations (TLS unavailable).
 * Substantive Privacy/Terms programme is deferred.
 */
export default function AboutRveelScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const version = getInstalledAppVersion();

  return (
    <AccountScreenShell
      title={t('account.aboutRveel')}
      onBack={() => navigation.goBack()}
      testID="account-about-screen"
    >
      <Text style={[styles.brand, { color: emerald.ink }]}>{productIdentity.displayName}</Text>
      <Text style={[styles.lead, { color: emerald.muted }]}>{t('account.aboutLead')}</Text>

      <AccountSection title={t('settings.about')}>
        <AccountRow
          icon="information-circle-outline"
          label={t('settings.version')}
          value={version}
          testID="account-about-version"
        />
        <AccountRow
          icon="code-outline"
          label={t('settings.openSource')}
          subtitle={t('account.openSourceSubtitle')}
          onPress={() => Alert.alert(t('settings.openSource'), t('settings.openSourceMessage'))}
          testID="account-about-opensource"
        />
        <AccountRow
          icon="document-text-outline"
          label={t('account.legalDocuments')}
          subtitle={t('account.legalDocumentsDeferred')}
          disabled
          testID="account-about-legal-deferred"
        />
      </AccountSection>

      <Text style={[styles.footer, { color: emerald.muted }]}>{t('settings.footer')}</Text>
      <Text style={[styles.footer, { color: emerald.muted }]}>{t('settings.footerSubtext')}</Text>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  brand: { fontSize: 26, fontWeight: '800', marginBottom: 6, marginHorizontal: 4 },
  lead: { fontSize: 14, lineHeight: 20, marginBottom: 18, marginHorizontal: 4 },
  footer: { fontSize: 12, textAlign: 'center', marginTop: 6 },
});
