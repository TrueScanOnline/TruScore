import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';
import { resultEmeraldTone } from '../../theme/resultPresentation';

export default function AccountSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: emerald.muted }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 22 },
  title: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginLeft: 4,
  },
});
