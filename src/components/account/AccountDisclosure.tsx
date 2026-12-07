import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  /** Paragraphs; lines starting with "• " render as bullet items. */
  paragraphs: string[];
  expanded: boolean;
  onToggle: () => void;
  isLast?: boolean;
  testID?: string;
};

/** Expandable row for use inside a grouped AccountSection. */
export default function AccountDisclosure({ icon, title, paragraphs, expanded, onToggle, isLast = false, testID }: Props) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);

  return (
    <View testID={testID}>
      <TouchableOpacity
        style={styles.header}
        onPress={onToggle}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded }}
        testID={testID ? `${testID}-toggle` : undefined}
      >
        <View style={[styles.iconTile, { backgroundColor: emerald.chevronCircle }]}>
          <Ionicons name={icon} size={19} color={emerald.action} />
        </View>
        <Text style={[styles.title, { color: emerald.ink }]} maxFontSizeMultiplier={2}>
          {title}
        </Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={emerald.muted} />
      </TouchableOpacity>
      {expanded ? (
        <View style={styles.body} testID={testID ? `${testID}-body` : undefined}>
          {paragraphs.map((p, i) =>
            p.startsWith('• ') ? (
              <View key={i} style={styles.bulletRow}>
                <Text style={[styles.bullet, { color: emerald.action }]}>•</Text>
                <Text style={[styles.paragraph, styles.bulletText, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
                  {p.slice(2)}
                </Text>
              </View>
            ) : (
              <Text key={i} style={[styles.paragraph, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
                {p}
              </Text>
            )
          )}
        </View>
      ) : null}
      {!isLast ? <View style={[styles.divider, { backgroundColor: emerald.line }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 60,
  },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  title: { flex: 1, fontSize: 16, fontWeight: '600', paddingRight: 8 },
  body: { paddingLeft: 60, paddingRight: 16, paddingBottom: 14 },
  paragraph: { fontSize: 14, lineHeight: 21, marginBottom: 8 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bullet: { fontSize: 14, lineHeight: 21, width: 14, fontWeight: '700' },
  bulletText: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
});
