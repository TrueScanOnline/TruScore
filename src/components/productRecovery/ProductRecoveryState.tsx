import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { resultEmeraldTone, resultPresentation } from '../../theme/resultPresentation';
import {
  OPEN_FOOD_FACTS_EXTERNAL_NOTE,
  PRODUCT_RECOVERY_ACTION_LABELS,
  productRecoveryCopy,
  type ProductRecoveryAction,
  type ProductRecoveryKind,
} from './productRecoveryCopy';

type Props = {
  kind: ProductRecoveryKind;
  barcode: unknown;
  offline: boolean;
  darkMode: boolean;
  busy?: boolean;
  onAction: (action: ProductRecoveryAction) => void;
};

export default function ProductRecoveryState({ kind, barcode, offline, darkMode, busy = false, onAction }: Props) {
  const copy = productRecoveryCopy(kind, { barcode, offline });
  const tone = resultEmeraldTone(darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;
  const barcodeLabel = typeof barcode === 'string' && barcode.length > 0 ? barcode : '(missing)';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: page }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} testID={`product-recovery-${kind}`}>
        <View style={[styles.iconCircle, { backgroundColor: tone.card, borderColor: tone.line }]}>
          <Ionicons name={copy.icon} size={40} color={tone.action} />
        </View>
        <Text style={[styles.title, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
          {copy.title}
        </Text>
        <Text style={[styles.body, { color: tone.muted }]} maxFontSizeMultiplier={1.6}>
          {copy.body}
        </Text>
        {copy.showBarcode ? (
          <View style={[styles.barcodePill, { borderColor: tone.line, backgroundColor: tone.card }]}>
            <Ionicons name="barcode-outline" size={18} color={tone.muted} />
            <Text
              style={[styles.barcodeText, { color: tone.ink }]}
              accessibilityLabel={`Barcode ${barcodeLabel}`}
              maxFontSizeMultiplier={1.6}
            >
              {barcodeLabel}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.primary, { backgroundColor: filled, opacity: busy ? 0.6 : 1 }]}
          onPress={() => onAction(copy.primary)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID={`product-recovery-${copy.primary}`}
        >
          <Text style={styles.primaryText} maxFontSizeMultiplier={1.6}>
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
            <Text style={[styles.secondaryText, { color: tone.action }]} maxFontSizeMultiplier={1.6}>
              {PRODUCT_RECOVERY_ACTION_LABELS[action]}
            </Text>
          </TouchableOpacity>
        ))}

        {copy.offerOpenFoodFacts ? (
          <View style={[styles.external, { borderColor: tone.line }]}>
            <TouchableOpacity
              style={styles.externalLink}
              onPress={() => onAction('open_food_facts')}
              accessibilityRole="link"
              accessibilityHint={OPEN_FOOD_FACTS_EXTERNAL_NOTE}
              testID="product-recovery-open_food_facts"
            >
              <Ionicons name="open-outline" size={18} color={tone.action} />
              <Text style={[styles.externalText, { color: tone.action }]} maxFontSizeMultiplier={1.6}>
                {PRODUCT_RECOVERY_ACTION_LABELS.open_food_facts}
              </Text>
            </TouchableOpacity>
            <Text style={[styles.externalNote, { color: tone.muted }]} maxFontSizeMultiplier={1.6}>
              {OPEN_FOOD_FACTS_EXTERNAL_NOTE}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 28, paddingVertical: 32 },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  body: { fontSize: 16, lineHeight: 22, textAlign: 'center', marginBottom: 18 },
  barcodePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 24,
  },
  barcodeText: { fontSize: 15, fontWeight: '600', letterSpacing: 0.5 },
  primary: {
    alignSelf: 'stretch',
    minHeight: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    alignSelf: 'stretch',
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  secondaryText: { fontSize: 16, fontWeight: '600' },
  external: { alignSelf: 'stretch', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 16, alignItems: 'center' },
  externalLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 8 },
  externalText: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  externalNote: { fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 4 },
});
