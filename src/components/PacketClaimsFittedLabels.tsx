import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export type PacketClaimLabelRow = {
  key: string;
  kind: 'label';
  text: string;
  mark: React.ReactNode | null;
};

export type PacketClaimHeadingRow = {
  key: string;
  kind: 'heading';
  text: string;
  color: string;
};

type Row = PacketClaimLabelRow | PacketClaimHeadingRow;

/**
 * Packet Claims statement rows.
 * Presentation only: logos come from the governed mark resolver; text-only rows
 * use a neutral claim icon and never imply certification.
 */
export default function PacketClaimsFittedLabels({
  rows,
  color,
  chipBackground,
  chipBorder,
  iconColor,
}: {
  rows: Row[];
  color: string;
  chipBackground: string;
  chipBorder: string;
  iconColor: string;
}) {
  return (
    <View style={styles.block}>
      {rows.map((row) =>
        row.kind === 'heading' ? (
          <Text key={row.key} style={[styles.heading, { color: row.color }]}>
            {row.text}
          </Text>
        ) : (
          <View
            key={row.key}
            style={[styles.chip, { backgroundColor: chipBackground, borderColor: chipBorder }]}
            accessibilityRole="text"
            accessibilityLabel={row.text}
          >
            {row.mark ? (
              <View style={styles.mark}>{row.mark}</View>
            ) : (
              <View style={[styles.neutralMark, { backgroundColor: iconColor + '22' }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={iconColor} />
              </View>
            )}
            <Text style={[styles.label, { color }]}>{row.text}</Text>
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignSelf: 'stretch',
    width: '100%',
    gap: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    maxWidth: '100%',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 12,
  },
  mark: {
    marginTop: 1,
    flexShrink: 0,
  },
  neutralMark: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  label: {
    flex: 1,
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    textAlign: 'left',
  },
  heading: {
    alignSelf: 'stretch',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'left',
    marginTop: 4,
  },
});
