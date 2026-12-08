import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { productIdentity } from '../../config/productIdentity';
import { isNativeProductIntakeEnabled } from '../../config/nativeProductIntakeGate';
import { probeNativeProductIntakeAvailable } from '../../productIntake/intakeClient';
import { isValidLookupBarcode } from './productRecoveryCopy';
import NativeProductIntakeModal from '../productIntake/NativeProductIntakeModal';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../../theme/resultPresentation';
import {
  CONTRIBUTION_ADD_PRODUCT_LABEL,
  CONTRIBUTION_CARD_BODY,
  CONTRIBUTION_CARD_TITLE,
  CONTRIBUTION_CHANNEL_PREPARING,
  CONTRIBUTION_DETAILS_HINT,
  CONTRIBUTION_EMAIL_HINT,
  CONTRIBUTION_SEND_LABEL,
  EXPLORE_CARD_BODY,
  EXPLORE_CARD_TITLE,
  FUTURE_NATIVE_PRODUCT_INTAKE_POINT,
  PRODUCT_RECOVERY_ACTION_LABELS,
  productRecoveryCopy,
  type ProductRecoveryAction,
  type ProductRecoveryKind,
} from './productRecoveryCopy';
import { isValidSupportEmail, openProductDetailsEmail } from './productRecoveryContact';

type Props = {
  kind: ProductRecoveryKind;
  barcode: unknown;
  offline: boolean;
  darkMode: boolean;
  busy?: boolean;
  onAction: (action: ProductRecoveryAction) => void;
  /** Optional: reload Result after intake (Check product again). */
  onCheckProductAgain?: (barcode: string) => void;
};

/**
 * No Product Found 2.0 / 3.0 — welcoming recovery presentation.
 * GREEN presentation. Does not invent scores, admit evidence, or open external product databases.
 * Native intake CTA appears only when the client gate is ON and the intake destination reports enabled.
 */
export default function ProductRecoveryState({
  kind,
  barcode,
  offline,
  darkMode,
  busy = false,
  onAction,
  onCheckProductAgain,
}: Props) {
  const copy = productRecoveryCopy(kind, { barcode, offline });
  const tone = resultEmeraldTone(darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;
  const barcodeLabel = typeof barcode === 'string' && barcode.length > 0 ? barcode : '(missing)';
  const supportEmail = isValidSupportEmail(productIdentity.supportEmail) ? productIdentity.supportEmail : null;
  const [note, setNote] = useState('');
  const openingMail = useRef(false);
  const [intakeAvailable, setIntakeAvailable] = useState(false);
  const [intakeOpen, setIntakeOpen] = useState(false);
  const canOfferIntake =
    copy.showContributionExplore &&
    isNativeProductIntakeEnabled() &&
    isValidLookupBarcode(barcode) &&
    intakeAvailable;

  useEffect(() => {
    let cancelled = false;
    if (!copy.showContributionExplore || !isNativeProductIntakeEnabled() || !isValidLookupBarcode(barcode)) {
      setIntakeAvailable(false);
      return;
    }
    void probeNativeProductIntakeAvailable().then((ok) => {
      if (!cancelled) setIntakeAvailable(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [copy.showContributionExplore, barcode]);

  // Seam retained for tests / docs — activated only via canOfferIntake.
  void FUTURE_NATIVE_PRODUCT_INTAKE_POINT;

  const handleSendDetails = async () => {
    if (!supportEmail || openingMail.current || busy) return;
    openingMail.current = true;
    try {
      const outcome = await openProductDetailsEmail(supportEmail, Linking, {
        barcode: barcodeLabel === '(missing)' ? '' : barcodeLabel,
        note,
      });
      if (outcome === 'opened') {
        return;
      }
      if (outcome === 'no-mail-app') {
        Alert.alert(
          'Email app unavailable',
          `No mail app could be opened. You can still write to ${supportEmail} with barcode ${barcodeLabel}.`,
          [{ text: 'OK' }]
        );
        return;
      }
    } finally {
      openingMail.current = false;
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: page }]} edges={['top', 'bottom']} testID={`product-recovery-${kind}`}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.heroCard, resultEmeraldCard(darkMode)]}>
          <View style={[styles.illustration, { backgroundColor: tone.chevronCircle, borderColor: tone.line }]}>
            <Ionicons name={copy.icon} size={36} color={tone.action} />
            {kind === 'absent' ? (
              <View style={[styles.illustrationBadge, { backgroundColor: filled }]}>
                <Ionicons name="help" size={14} color="#fff" />
              </View>
            ) : null}
          </View>
          <Text style={[styles.title, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
            {copy.title}
          </Text>
          <Text style={[styles.body, { color: tone.muted }]} maxFontSizeMultiplier={1.5}>
            {copy.body}
          </Text>
          {copy.showBarcode ? (
            <View style={[styles.barcodePill, { borderColor: tone.line, backgroundColor: track }]}>
              <Ionicons name="barcode-outline" size={18} color={tone.muted} />
              <Text
                style={[styles.barcodeText, { color: tone.ink }]}
                accessibilityLabel={`Barcode ${barcodeLabel}`}
                maxFontSizeMultiplier={1.5}
              >
                {barcodeLabel}
              </Text>
            </View>
          ) : null}

          {!copy.showContributionExplore ? (
            <>
              <TouchableOpacity
                style={[styles.primary, { backgroundColor: filled, opacity: busy ? 0.6 : 1 }]}
                onPress={() => onAction(copy.primary)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID={`product-recovery-${copy.primary}`}
              >
                <Text style={styles.primaryText} maxFontSizeMultiplier={1.5}>
                  {PRODUCT_RECOVERY_ACTION_LABELS[copy.primary]}
                </Text>
              </TouchableOpacity>
              {copy.secondary.map((action) => (
                <TouchableOpacity
                  key={action}
                  style={[styles.secondary, { borderColor: tone.line, backgroundColor: tone.card }]}
                  onPress={() => onAction(action)}
                  accessibilityRole="button"
                  testID={`product-recovery-${action}`}
                >
                  <Text style={[styles.secondaryText, { color: tone.action }]} maxFontSizeMultiplier={1.5}>
                    {PRODUCT_RECOVERY_ACTION_LABELS[action]}
                  </Text>
                </TouchableOpacity>
              ))}
            </>
          ) : null}
        </View>

        {copy.showContributionExplore ? (
          <>
            <View style={[styles.sectionCard, resultEmeraldCard(darkMode)]} testID="product-recovery-contribution-card">
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIcon, { backgroundColor: tone.chevronCircle }]}>
                  <Ionicons name="heart-outline" size={20} color={tone.action} />
                </View>
                <Text style={[styles.sectionTitle, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>
                  {CONTRIBUTION_CARD_TITLE}
                </Text>
              </View>
              <Text style={[styles.sectionBody, { color: tone.muted }]} maxFontSizeMultiplier={1.45}>
                {CONTRIBUTION_CARD_BODY}
              </Text>
              <Text style={[styles.sectionHint, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
                {CONTRIBUTION_DETAILS_HINT}
              </Text>

              {canOfferIntake ? (
                <TouchableOpacity
                  style={[styles.primary, { backgroundColor: filled, marginTop: 10 }]}
                  onPress={() => setIntakeOpen(true)}
                  accessibilityRole="button"
                  testID="product-recovery-add_this_product"
                >
                  <Ionicons name="add-circle-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryText} maxFontSizeMultiplier={1.5}>
                    {CONTRIBUTION_ADD_PRODUCT_LABEL}
                  </Text>
                </TouchableOpacity>
              ) : supportEmail && !isNativeProductIntakeEnabled() ? (
                <>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="Optional note (name, brand, packaging details)"
                    placeholderTextColor={tone.muted}
                    style={[styles.noteInput, { color: tone.ink, borderColor: tone.line, backgroundColor: track }]}
                    multiline
                    maxLength={400}
                    maxFontSizeMultiplier={1.4}
                    testID="product-recovery-contribution-note"
                  />
                  <TouchableOpacity
                    style={[styles.primary, { backgroundColor: filled, marginTop: 10 }]}
                    onPress={() => void handleSendDetails()}
                    accessibilityRole="button"
                    accessibilityHint={CONTRIBUTION_EMAIL_HINT}
                    testID="product-recovery-send_details"
                  >
                    <Ionicons name="mail-outline" size={18} color="#fff" style={{ marginRight: 8 }} />
                    <Text style={styles.primaryText} maxFontSizeMultiplier={1.5}>
                      {CONTRIBUTION_SEND_LABEL}
                    </Text>
                  </TouchableOpacity>
                  <Text style={[styles.sectionHint, { color: tone.muted, marginTop: 8 }]} maxFontSizeMultiplier={1.35}>
                    {CONTRIBUTION_EMAIL_HINT}
                  </Text>
                </>
              ) : (
                <View style={[styles.preparingBox, { backgroundColor: track, borderColor: tone.line }]} testID="product-recovery-contribution-preparing">
                  <Ionicons name="time-outline" size={18} color={tone.action} />
                  <Text style={[styles.preparingText, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
                    {CONTRIBUTION_CHANNEL_PREPARING}
                  </Text>
                </View>
              )}
            </View>

            <View style={[styles.sectionCard, resultEmeraldCard(darkMode)]} testID="product-recovery-explore-card">
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIcon, { backgroundColor: tone.chevronCircle }]}>
                  <Ionicons name="compass-outline" size={20} color={tone.action} />
                </View>
                <Text style={[styles.sectionTitle, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>
                  {EXPLORE_CARD_TITLE}
                </Text>
              </View>
              <Text style={[styles.sectionBody, { color: tone.muted }]} maxFontSizeMultiplier={1.45}>
                {EXPLORE_CARD_BODY}
              </Text>
              <TouchableOpacity
                style={[styles.primary, { backgroundColor: filled, opacity: busy ? 0.6 : 1 }]}
                onPress={() => onAction('scan_another')}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                testID="product-recovery-scan_another"
              >
                <Text style={styles.primaryText} maxFontSizeMultiplier={1.5}>
                  {PRODUCT_RECOVERY_ACTION_LABELS.scan_another}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondary, { borderColor: tone.line, backgroundColor: tone.card }]}
                onPress={() => onAction('search')}
                accessibilityRole="button"
                testID="product-recovery-search"
              >
                <Text style={[styles.secondaryText, { color: tone.action }]} maxFontSizeMultiplier={1.5}>
                  {PRODUCT_RECOVERY_ACTION_LABELS.search}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </ScrollView>

      {canOfferIntake && typeof barcode === 'string' ? (
        <NativeProductIntakeModal
          visible={intakeOpen}
          barcode={barcode}
          darkMode={darkMode}
          onClose={() => setIntakeOpen(false)}
          onReturnToScan={() => {
            setIntakeOpen(false);
            onAction('scan_another');
          }}
          onCheckProductAgain={(code) => {
            setIntakeOpen(false);
            if (onCheckProductAgain) onCheckProductAgain(code);
            else onAction('try_again');
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    gap: 14,
  },
  heroCard: {
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 20,
    alignItems: 'center',
  },
  illustration: {
    width: 88,
    height: 88,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  illustrationBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 24, fontWeight: '800', textAlign: 'center', marginBottom: 10, lineHeight: 30 },
  body: { fontSize: 16, lineHeight: 23, textAlign: 'center', marginBottom: 16 },
  barcodePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 8,
  },
  barcodeText: { fontSize: 15, fontWeight: '700', letterSpacing: 0.4 },
  sectionCard: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { flex: 1, fontSize: 18, fontWeight: '800' },
  sectionBody: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
  sectionHint: { fontSize: 13, lineHeight: 18, marginBottom: 4 },
  noteInput: {
    minHeight: 72,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
    textAlignVertical: 'top',
    fontSize: 15,
  },
  preparingBox: {
    marginTop: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  preparingText: { flex: 1, fontSize: 13, lineHeight: 18 },
  primary: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginBottom: 10,
    flexDirection: 'row',
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  secondaryText: { fontSize: 16, fontWeight: '700' },
});
