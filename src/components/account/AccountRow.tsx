import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone } from '../../theme/resultPresentation';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  switchValue?: boolean;
  onSwitchChange?: (v: boolean) => void;
  destructive?: boolean;
  disabled?: boolean;
  isLast?: boolean;
  testID?: string;
};

export default function AccountRow({
  icon,
  label,
  subtitle,
  value,
  onPress,
  switchValue,
  onSwitchChange,
  destructive = false,
  disabled = false,
  testID,
}: Props) {
  const { darkMode, colors } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const ink = destructive ? colors.error : emerald.ink;
  const iconColor = destructive ? colors.error : emerald.action;
  const showSwitch = typeof switchValue === 'boolean' && typeof onSwitchChange === 'function';
  const pressable = Boolean(onPress) && !disabled && !showSwitch;

  return (
    <TouchableOpacity
      style={[styles.row, resultEmeraldCard(!!darkMode), disabled && styles.disabled]}
      onPress={pressable ? onPress : undefined}
      disabled={!pressable}
      activeOpacity={pressable ? 0.7 : 1}
      accessibilityRole={showSwitch ? 'none' : pressable ? 'button' : 'text'}
      testID={testID}
    >
      <View style={styles.left}>
        <Ionicons name={icon} size={22} color={iconColor} style={styles.icon} />
        <View style={styles.copy}>
          <Text style={[styles.label, { color: ink }]}>{label}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: emerald.muted }]}>{subtitle}</Text> : null}
          {value ? <Text style={[styles.value, { color: emerald.muted }]}>{value}</Text> : null}
        </View>
      </View>
      {showSwitch ? (
        <Switch
          value={switchValue}
          onValueChange={onSwitchChange}
          trackColor={{ false: emerald.line, true: emerald.action }}
          thumbColor="#fff"
          disabled={disabled}
        />
      ) : pressable ? (
        <Ionicons name="chevron-forward" size={20} color={emerald.muted} />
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
  disabled: { opacity: 0.55 },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 8 },
  icon: { marginRight: 12 },
  copy: { flex: 1 },
  label: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  value: { fontSize: 13, marginTop: 2 },
});
