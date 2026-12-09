/**
 * Post-receipt submission preview — candidate / user-supplied only.
 * Candidate preview only — no scored Result chrome.
 */

import React from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  resultEmeraldCard,
  resultEmeraldTone,
  resultPresentation,
} from '../../theme/resultPresentation';
import type {
  ProductIntakeDraft,
  ProductIntakeHandoffStatusView,
  ProductIntakeStatus,
} from '../../productIntake/types';
import { PRODUCT_INTAKE_RECEIVED_COPY } from '../../productIntake/celebration';
import {
  productIntakeConsumerStatus,
  productIntakeConsumerStatusLabel,
} from '../../productIntake/publicationStatus';

type Props = {
  draft: ProductIntakeDraft;
  status: ProductIntakeStatus;
  receiptId: string;
  darkMode: boolean;
  onScanAgain: () => void;
  onCheckAgain: () => void;
  checkAgainBusy?: boolean;
  handoff?: ProductIntakeHandoffStatusView | null;
};

function handoffSummary(handoff: ProductIntakeHandoffStatusView | null | undefined): string | null {
  if (!handoff) {
    return 'Received as a segregated candidate only — not admitted to Evidence Authority and not published to OFF.';
  }
  const isolated =
    handoff.eaStatus === 'skipped_architecture_recovery' ||
    handoff.offFieldsStatus === 'skipped_architecture_recovery' ||
    handoff.offImageStatus === 'skipped_architecture_recovery';
  if (isolated) {
    return 'Segregated candidate receipt retained. Automatic Evidence Authority admission and OFF publication remain isolated under original architecture.';
  }
  const parts = [
    `Evidence Authority: ${handoff.eaStatus}`,
    `OFF fields: ${handoff.offFieldsStatus}`,
    `OFF photo: ${handoff.offImageStatus}`,
  ];
  return parts.join(' · ');
}

function statusLabel(status: ProductIntakeStatus, lifecycleStatus?: string): string {
  return productIntakeConsumerStatusLabel(productIntakeConsumerStatus(lifecycleStatus ?? status));
}

export default function ProductIntakeSubmissionPreview({
  draft,
  status,
  receiptId,
  darkMode,
  onScanAgain,
  onCheckAgain,
  checkAgainBusy = false,
  handoff = null,
}: Props) {
  const tone = resultEmeraldTone(darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;
  const front = draft.photos.find(p => p.kind === 'front_of_pack');

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: page }]}
      edges={['top', 'bottom']}
      testID="product-intake-preview"
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, resultEmeraldCard(darkMode)]}>
          <View style={[styles.badge, { backgroundColor: track, borderColor: tone.line }]}>
            <Ionicons name="shield-checkmark-outline" size={16} color={tone.action} />
            <Text style={[styles.badgeText, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
              Unverified product · user-submitted
            </Text>
          </View>
          <Text
            style={[styles.title, { color: tone.ink }]}
            accessibilityRole="header"
            maxFontSizeMultiplier={1.5}
          >
            {PRODUCT_INTAKE_RECEIVED_COPY.title}
          </Text>
          <Text style={[styles.productName, { color: tone.ink }]} maxFontSizeMultiplier={1.5}>
            {draft.productName.trim() || 'Submitted product'}
          </Text>
          <Text style={[styles.body, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
            {PRODUCT_INTAKE_RECEIVED_COPY.body} This is not a scored Product Result. No Rveel Score
            is shown for unverified candidates.
          </Text>

          {front?.localUri ? (
            <Image
              source={{ uri: front.localUri }}
              style={styles.photo}
              accessibilityLabel="Submitted front-of-pack photo"
            />
          ) : null}

          <Row label="Product name" value={draft.productName || '—'} tone={tone} track={track} />
          <Row
            label="Brand"
            value={draft.brandUnknown ? 'Unknown / not visible' : draft.brand || '—'}
            tone={tone}
            track={track}
          />
          <Row label="Barcode" value={draft.barcode} tone={tone} track={track} />
          <Row label="Receipt" value={receiptId} tone={tone} track={track} />
          <Row
            label="Status"
            value={statusLabel(status, draft.serverLifecycleStatus)}
            tone={tone}
            track={track}
          />
          {handoffSummary(handoff) ? (
            <Row
              label="Shared processing"
              value={handoffSummary(handoff) || ''}
              tone={tone}
              track={track}
            />
          ) : null}

          {draft.ingredientsText ? (
            <Row label="Ingredients" value={draft.ingredientsText} tone={tone} track={track} />
          ) : null}
          {draft.nutritionText ? (
            <Row label="Nutrition" value={draft.nutritionText} tone={tone} track={track} />
          ) : null}
          {draft.originsText ? (
            <Row label="Origins" value={draft.originsText} tone={tone} track={track} />
          ) : null}
          {draft.claimsText ? (
            <Row label="Claims" value={draft.claimsText} tone={tone} track={track} />
          ) : null}
          {draft.certificationsText ? (
            <Row
              label="Certifications"
              value={draft.certificationsText}
              tone={tone}
              track={track}
            />
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.primary, { backgroundColor: filled, opacity: checkAgainBusy ? 0.6 : 1 }]}
          onPress={onCheckAgain}
          disabled={checkAgainBusy}
          accessibilityRole="button"
          testID="product-intake-check-again"
        >
          <Text style={styles.primaryText} maxFontSizeMultiplier={1.5}>
            Check product again
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.secondary, { borderColor: tone.line, backgroundColor: tone.card }]}
          onPress={onScanAgain}
          accessibilityRole="button"
          testID="product-intake-return-scan"
        >
          <Text style={[styles.secondaryText, { color: tone.action }]} maxFontSizeMultiplier={1.5}>
            Return to Scan
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  label,
  value,
  tone,
  track,
}: {
  label: string;
  value: string;
  tone: ReturnType<typeof resultEmeraldTone>;
  track: string;
}) {
  return (
    <View style={[styles.row, { backgroundColor: track, borderColor: tone.line }]}>
      <Text style={[styles.rowLabel, { color: tone.muted }]} maxFontSizeMultiplier={1.35}>
        {label}
      </Text>
      <Text style={[styles.rowValue, { color: tone.ink }]} maxFontSizeMultiplier={1.4}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'android' ? 28 : 20,
    gap: 12,
  },
  card: { padding: 16, gap: 10 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badgeText: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '800' },
  productName: { fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15, lineHeight: 21 },
  photo: { width: '100%', height: 180, borderRadius: 14, marginVertical: 4 },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowLabel: { fontSize: 12, fontWeight: '700', marginBottom: 2 },
  rowValue: { fontSize: 15, lineHeight: 20 },
  primary: {
    minHeight: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 16, fontWeight: '700' },
});
