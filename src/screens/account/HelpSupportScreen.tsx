import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Platform, Text, View, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import AccountDisclosure from '../../components/account/AccountDisclosure';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';
import { productIdentity } from '../../config/productIdentity';
import { getInstalledAppVersion } from '../../utils/appVersion';
import { getHelpTopics, splitParagraphs, type HelpTopicId } from './helpTopics';
import { isValidSupportEmail, openSupportEmail } from './supportContact';
import { startTutorial } from '../../tutorial/tutorialController';

/** No backend ticketing is authorised: contact is a mailto only when a support inbox is configured. */
export default function HelpSupportScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const supportEmail = isValidSupportEmail(productIdentity.supportEmail) ? productIdentity.supportEmail : null;
  const topics = useMemo(() => getHelpTopics(), []);
  const [expanded, setExpanded] = useState<HelpTopicId | null>(null);
  const opening = useRef(false);

  const toggle = useCallback((id: HelpTopicId) => {
    setExpanded((current) => (current === id ? null : id));
  }, []);

  const handleEmail = useCallback(async () => {
    if (!supportEmail || opening.current) return;
    opening.current = true;
    try {
      const outcome = await openSupportEmail(supportEmail, Linking, {
        appVersion: getInstalledAppVersion(),
        platform: Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : Platform.OS,
      });
      if (outcome === 'no-mail-app') {
        Alert.alert(t('account.helpEmailUnavailableTitle'), t('account.helpEmailUnavailable', { email: supportEmail }), [
          {
            text: t('account.copyEmailAddress'),
            onPress: () => {
              void Clipboard.setStringAsync(supportEmail).then(() => Alert.alert(t('account.emailCopied')));
            },
          },
          { text: t('common.ok'), style: 'cancel' },
        ]);
      }
    } finally {
      opening.current = false;
    }
  }, [supportEmail, t]);

  return (
    <AccountScreenShell
      title={t('account.helpSupport')}
      onBack={() => navigation.goBack()}
      testID="account-help-screen"
    >
      <Text style={[styles.lead, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
        {t('account.helpLead')}
      </Text>

      <AccountSection title={t('account.helpTourSection')} grouped>
        <AccountRow
          icon="compass-outline"
          label={t('account.helpTakeTour')}
          subtitle={t('account.helpTakeTourSubtitle')}
          accessibilityHint={t('account.helpTakeTourHint')}
          onPress={() => startTutorial('replay')}
          testID="account-help-take-tour"
          isLast
        />
      </AccountSection>

      <AccountSection title={t('account.helpTopics')} grouped>
        {topics.map((topic, index) => (
          <AccountDisclosure
            key={topic.id}
            icon={topic.icon}
            title={t(topic.titleKey)}
            paragraphs={splitParagraphs(t(topic.bodyKey))}
            expanded={expanded === topic.id}
            onToggle={() => toggle(topic.id)}
            isLast={index === topics.length - 1}
            testID={`account-help-topic-${topic.id}`}
          />
        ))}
      </AccountSection>

      <AccountSection title={t('account.helpContact')} grouped={!!supportEmail}>
        {supportEmail ? (
          <AccountRow
            icon="mail-outline"
            label={t('account.emailSupport')}
            subtitle={supportEmail}
            accessibilityHint={t('account.emailSupportHint')}
            onPress={() => void handleEmail()}
            testID="account-help-email"
            isLast
          />
        ) : (
          <View style={styles.noContact} testID="account-help-email-unconfigured" accessible accessibilityRole="text">
            <Ionicons name="information-circle-outline" size={20} color={emerald.muted} style={styles.noContactIcon} />
            <Text style={[styles.noContactText, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
              {t('account.helpNoEmailConfigured')}
            </Text>
          </View>
        )}
      </AccountSection>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 14, lineHeight: 20, marginBottom: 16, marginHorizontal: 4 },
  noContact: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 4 },
  noContactIcon: { marginRight: 8, marginTop: 1 },
  noContactText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
