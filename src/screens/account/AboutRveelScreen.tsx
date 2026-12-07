import React, { useState } from 'react';
import { Image, Text, View, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AccountScreenShell from '../../components/account/AccountScreenShell';
import AccountSection from '../../components/account/AccountSection';
import AccountRow from '../../components/account/AccountRow';
import AccountDisclosure from '../../components/account/AccountDisclosure';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone, resultPillarSurface, type ResultPillarKey } from '../../theme/resultPresentation';
import { consumerPillarLabel } from '../../lib/scoreHighlights/consumerPillarLabels';
import { productIdentity } from '../../config/productIdentity';
import { getAppVersionInfo } from '../../utils/appVersion';
import { splitParagraphs } from './helpTopics';

const appIcon = require('../../../assets/icon.png');

const PILLARS: { key: ResultPillarKey; descriptionKey: string }[] = [
  { key: 'Body', descriptionKey: 'account.pillarBody' },
  { key: 'Planet', descriptionKey: 'account.pillarPlanet' },
  { key: 'Ethics', descriptionKey: 'account.pillarClaims' },
  { key: 'Open', descriptionKey: 'account.pillarTransparency' },
];

const SOURCES: { icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; titleKey: string; bodyKey: string }[] = [
  { icon: 'database-outline', titleKey: 'account.sourceCatalogue', bodyKey: 'account.sourceCatalogueBody' },
  { icon: 'package-variant-closed', titleKey: 'account.sourcePackaging', bodyKey: 'account.sourcePackagingBody' },
  { icon: 'account-group-outline', titleKey: 'account.sourceCommunity', bodyKey: 'account.sourceCommunityBody' },
  { icon: 'chart-donut', titleKey: 'account.sourceRveel', bodyKey: 'account.sourceRveelBody' },
];

/**
 * Product identity and acknowledgements only.
 * Policy URLs in productIdentity stay unlinked until verified policy destinations exist
 * (truescan.app TLS is unusable); legal rows mount here only after that.
 */
export default function AboutRveelScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const version = getAppVersionInfo();
  const [openAck, setOpenAck] = useState<'software' | 'data' | null>(null);

  return (
    <AccountScreenShell
      title={t('account.aboutRveel')}
      onBack={() => navigation.goBack()}
      testID="account-about-screen"
    >
      <View style={[styles.brandCard, resultEmeraldCard(!!darkMode)]} testID="account-about-brand">
        <Image source={appIcon} style={styles.brandIcon} accessibilityIgnoresInvertColors accessible={false} />
        <View style={styles.brandCopy}>
          <Text style={[styles.brandName, { color: emerald.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
            {productIdentity.displayName}
          </Text>
          <Text style={[styles.tagline, { color: emerald.action }]} maxFontSizeMultiplier={1.8}>
            {t('account.aboutTagline')}
          </Text>
        </View>
      </View>
      <Text style={[styles.lead, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
        {t('account.aboutLead')}
      </Text>

      <AccountSection title={t('account.howRveelWorks')} grouped footer={t('account.howRveelWorksFooter')}>
        {PILLARS.map((pillar, index) => {
          const surface = resultPillarSurface(pillar.key, !!darkMode);
          const label = consumerPillarLabel(pillar.key);
          const description = t(pillar.descriptionKey);
          return (
            <View
              key={pillar.key}
              style={styles.infoRow}
              accessible
              accessibilityLabel={`${label}. ${description}`}
              testID={`account-about-pillar-${label.toLowerCase()}`}
            >
              <View style={[styles.infoIcon, { backgroundColor: surface.tint }]}>
                <MaterialCommunityIcons name={surface.glyph} size={19} color={surface.icon} />
              </View>
              <View style={styles.infoCopy}>
                <Text style={[styles.infoTitle, { color: emerald.ink }]} maxFontSizeMultiplier={2}>
                  {label}
                </Text>
                <Text style={[styles.infoBody, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
                  {description}
                </Text>
              </View>
              {index < PILLARS.length - 1 ? <View style={[styles.divider, { backgroundColor: emerald.line }]} /> : null}
            </View>
          );
        })}
      </AccountSection>

      <AccountSection title={t('account.sourcesTitle')} grouped footer={t('account.sourcesFooter')}>
        {SOURCES.map((source, index) => (
          <View
            key={source.titleKey}
            style={styles.infoRow}
            accessible
            accessibilityLabel={`${t(source.titleKey)}. ${t(source.bodyKey)}`}
            testID={`account-about-source-${index}`}
          >
            <View style={[styles.infoIcon, { backgroundColor: emerald.chevronCircle }]}>
              <MaterialCommunityIcons name={source.icon} size={19} color={emerald.action} />
            </View>
            <View style={styles.infoCopy}>
              <Text style={[styles.infoTitle, { color: emerald.ink }]} maxFontSizeMultiplier={2}>
                {t(source.titleKey)}
              </Text>
              <Text style={[styles.infoBody, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
                {t(source.bodyKey)}
              </Text>
            </View>
            {index < SOURCES.length - 1 ? <View style={[styles.divider, { backgroundColor: emerald.line }]} /> : null}
          </View>
        ))}
      </AccountSection>

      <AccountSection title={t('account.appInfo')} grouped>
        <AccountRow
          icon="phone-portrait-outline"
          label={t('account.version')}
          detail={version.display}
          subtitle={version.runtime === 'expoGo' ? t('account.versionExpoGo') : undefined}
          testID="account-about-version"
          isLast
        />
      </AccountSection>

      <AccountSection title={t('account.acknowledgements')} grouped>
        <AccountDisclosure
          icon="code-slash-outline"
          title={t('account.openSourceTitle')}
          paragraphs={splitParagraphs(t('account.openSourceBody'))}
          expanded={openAck === 'software'}
          onToggle={() => setOpenAck((c) => (c === 'software' ? null : 'software'))}
          testID="account-about-opensource"
        />
        <AccountDisclosure
          icon="server-outline"
          title={t('account.dataAcknowledgementTitle')}
          paragraphs={splitParagraphs(t('account.dataAcknowledgementBody'))}
          expanded={openAck === 'data'}
          onToggle={() => setOpenAck((c) => (c === 'data' ? null : 'data'))}
          testID="account-about-data-ack"
          isLast
        />
      </AccountSection>
    </AccountScreenShell>
  );
}

const styles = StyleSheet.create({
  brandCard: { flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 12 },
  brandIcon: { width: 56, height: 56, borderRadius: 14, marginRight: 14 },
  brandCopy: { flex: 1 },
  brandName: { fontSize: 24, fontWeight: '800' },
  tagline: { fontSize: 14, fontWeight: '600', marginTop: 2 },
  lead: { fontSize: 14, lineHeight: 21, marginBottom: 18, marginHorizontal: 4 },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 12, paddingHorizontal: 14 },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  infoCopy: { flex: 1 },
  infoTitle: { fontSize: 15, fontWeight: '700' },
  infoBody: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  divider: { position: 'absolute', left: 60, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
});
