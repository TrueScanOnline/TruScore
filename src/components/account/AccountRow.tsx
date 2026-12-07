import React, { useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone } from '../../theme/resultPresentation';
import { AccountGroupContext } from './AccountSection';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle?: string;
  /** Secondary line under the label (separate-card layout). */
  value?: string;
  /** Short value shown on the right, e.g. "English". */
  detail?: string;
  onPress?: () => void;
  switchValue?: boolean;
  onSwitchChange?: (v: boolean) => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Grouped layout: omits the divider under the final row. */
  isLast?: boolean;
  accessibilityHint?: string;
  testID?: string;
};

export default function AccountRow({
  icon,
  label,
  subtitle,
  value,
  detail,
  onPress,
  switchValue,
  onSwitchChange,
  destructive = false,
  disabled = false,
  isLast = false,
  accessibilityHint,
  testID,
}: Props) {
  const grouped = useContext(AccountGroupContext);
  const { darkMode, colors } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const ink = destructive ? colors.error : emerald.ink;
  const iconColor = destructive ? colors.error : emerald.action;
  const showSwitch = typeof switchValue === 'boolean' && typeof onSwitchChange === 'function';
  const pressable = Boolean(onPress) && !disabled && !showSwitch;
  const switchPressable = showSwitch && !disabled;

  const a11yLabel = [label, detail, value, subtitle].filter(Boolean).join('. ');
  const handlePress = switchPressable ? () => onSwitchChange!(!switchValue) : pressable ? onPress : undefined;

  return (
    <TouchableOpacity
      style={[
        grouped ? styles.groupedRow : [styles.row, resultEmeraldCard(!!darkMode)],
        disabled && styles.disabled,
      ]}
      onPress={handlePress}
      disabled={!handlePress}
      activeOpacity={handlePress ? 0.7 : 1}
      accessibilityRole={showSwitch ? 'switch' : pressable ? 'button' : 'text'}
      accessibilityLabel={a11yLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: disabled || undefined,
        ...(showSwitch ? { checked: !!switchValue } : null),
      }}
      testID={testID}
    >
      <View style={styles.left}>
        {grouped ? (
          <View style={[styles.iconTile, { backgroundColor: emerald.chevronCircle }]}>
            <Ionicons name={icon} size={19} color={iconColor} />
          </View>
        ) : (
          <Ionicons name={icon} size={22} color={iconColor} style={styles.icon} />
        )}
        <View style={styles.copy}>
          <Text style={[styles.label, { color: ink }]} maxFontSizeMultiplier={2}>
            {label}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
              {subtitle}
            </Text>
          ) : null}
          {value ? (
            <Text style={[styles.value, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
              {value}
            </Text>
          ) : null}
        </View>
      </View>
      {detail ? (
        <Text style={[styles.detail, { color: emerald.muted }]} maxFontSizeMultiplier={2}>
          {detail}
        </Text>
      ) : null}
      {showSwitch ? (
        <Switch
          value={switchValue}
          onValueChange={onSwitchChange}
          trackColor={{ false: emerald.line, true: emerald.action }}
          thumbColor="#fff"
          ios_backgroundColor={emerald.line}
          disabled={disabled}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : pressable ? (
        <Ionicons name="chevron-forward" size={20} color={emerald.muted} />
      ) : null}
      {grouped && !isLast ? (
        <View style={[styles.divider, { backgroundColor: emerald.line }]} />
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 8,
    minHeight: 56,
  },
  groupedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 60,
  },
  disabled: { opacity: 0.55 },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 8 },
  icon: { marginRight: 12 },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  copy: { flex: 1 },
  label: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  value: { fontSize: 13, marginTop: 2 },
  detail: { fontSize: 15, fontWeight: '500', marginLeft: 8, flexShrink: 0, maxWidth: '45%', textAlign: 'right' },
  divider: {
    position: 'absolute',
    left: 60,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
