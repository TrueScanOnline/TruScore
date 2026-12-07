import React, { createContext } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../../theme/resultPresentation';

/** True when rows render inside one shared card (divider rows instead of separate cards). */
export const AccountGroupContext = createContext(false);

type Props = {
  title?: string;
  /** Short note under the section. */
  footer?: string;
  /** Opt-in single-card layout. Default (false) keeps the separate-card layout. */
  grouped?: boolean;
  children: React.ReactNode;
  testID?: string;
};

export default function AccountSection({ title, footer, grouped = false, children, testID }: Props) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  return (
    <View style={grouped ? styles.groupedSection : styles.section} testID={testID}>
      {title ? (
        <Text
          style={[styles.title, { color: emerald.muted }]}
          accessibilityRole="header"
          maxFontSizeMultiplier={1.6}
        >
          {title}
        </Text>
      ) : null}
      {grouped ? (
        <View style={resultEmeraldCard(!!darkMode)}>
          {/* Inner clip keeps the iOS card shadow, which overflow:hidden on the outer view would cut off. */}
          <View style={styles.groupClip}>
            <AccountGroupContext.Provider value>{children}</AccountGroupContext.Provider>
          </View>
        </View>
      ) : (
        children
      )}
      {footer ? (
        <Text style={[styles.footer, { color: emerald.muted }]} maxFontSizeMultiplier={1.8}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 22 },
  groupedSection: { marginBottom: 20 },
  title: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginLeft: 4,
  },
  groupClip: { overflow: 'hidden', borderRadius: resultPresentation.emerald.radius.card },
  footer: { fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 4 },
});
