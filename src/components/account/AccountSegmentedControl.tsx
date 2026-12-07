import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { resultEmeraldTone, resultPresentation } from '../../theme/resultPresentation';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  caption?: string;
  testID?: string;
};

type Props<T extends string> = {
  options: SegmentOption<T>[];
  selected: T;
  onSelect: (value: T) => void;
  accessibilityLabel: string;
  testID?: string;
};

export default function AccountSegmentedControl<T extends string>({
  options,
  selected,
  onSelect,
  accessibilityLabel,
  testID,
}: Props<T>) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];

  return (
    <View
      style={[styles.track, { backgroundColor: track, borderColor: emerald.line }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (!isSelected) onSelect(option.value);
            }}
            style={({ pressed }) => [
              styles.segment,
              isSelected && { backgroundColor: emerald.card, borderColor: emerald.action },
              pressed && !isSelected && styles.pressed,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, selected: isSelected }}
            accessibilityLabel={option.caption ? `${option.label}, ${option.caption}` : option.label}
            testID={option.testID}
          >
            <View style={styles.labelRow}>
              {isSelected ? (
                <Ionicons name="checkmark-circle" size={16} color={emerald.action} style={styles.check} />
              ) : null}
              <Text
                style={[styles.label, { color: isSelected ? emerald.ink : emerald.muted }]}
                maxFontSizeMultiplier={1.8}
              >
                {option.label}
              </Text>
            </View>
            {option.caption ? (
              <Text style={[styles.caption, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
                {option.caption}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 52,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  check: { marginRight: 5 },
  label: { fontSize: 15, fontWeight: '700' },
  caption: { fontSize: 12, marginTop: 2, textAlign: 'center' },
});
