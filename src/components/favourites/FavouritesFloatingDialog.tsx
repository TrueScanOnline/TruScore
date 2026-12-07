/**
 * Favourites floating dialog — centred card, never a bottom sheet.
 * GREEN presentation only. Uses stock RN Modal + KeyboardAvoidingView.
 */
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resultEmeraldTone } from '../../theme/resultPresentation';

export type FavouritesFloatingDialogProps = {
  visible: boolean;
  title: string;
  onRequestClose: () => void;
  /** When false, backdrop taps do not dismiss (e.g. unsaved note). */
  dismissOnBackdrop?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
  maxHeightRatio?: number;
  contentStyle?: StyleProp<ViewStyle>;
  emerald: ReturnType<typeof resultEmeraldTone>;
  darkMode: boolean;
};

export function FavouritesFloatingDialog({
  visible,
  title,
  onRequestClose,
  dismissOnBackdrop = true,
  children,
  footer,
  testID,
  maxHeightRatio = 0.82,
  contentStyle,
  emerald,
  darkMode,
}: FavouritesFloatingDialogProps) {
  const insets = useSafeAreaInsets();
  const scale = useRef(new Animated.Value(0.96)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const maxCardHeight = Math.round(Dimensions.get('window').height * maxHeightRatio);

  useEffect(() => {
    if (!visible) return;
    scale.setValue(0.96);
    opacity.setValue(0);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 7, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [visible, opacity, scale]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onRequestClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: darkMode ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,20,0.42)' }]}
          onPress={() => {
            if (dismissOnBackdrop) onRequestClose();
          }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss dialog"
          testID={testID ? `${testID}-backdrop` : undefined}
        >
          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            style={styles.centerWrap}
            accessible={false}
          >
            <Animated.View
              style={[
                styles.card,
                {
                  backgroundColor: emerald.card,
                  maxHeight: maxCardHeight,
                  opacity,
                  transform: [{ scale }],
                  shadowColor: '#0B1F17',
                },
                contentStyle,
              ]}
              onStartShouldSetResponder={() => true}
              testID={testID}
            >
              <View style={styles.header}>
                <Text
                  style={[styles.title, { color: emerald.ink }]}
                  maxFontSizeMultiplier={1.5}
                  accessibilityRole="header"
                >
                  {title}
                </Text>
                <TouchableOpacity
                  onPress={onRequestClose}
                  style={[styles.close, { borderColor: emerald.line }]}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  testID={testID ? `${testID}-close` : 'favs-dialog-close'}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={18} color={emerald.action} />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator
                bounces={false}
                nestedScrollEnabled
              >
                {children}
              </ScrollView>

              {footer ? <View style={[styles.footer, { borderTopColor: emerald.line }]}>{footer}</View> : null}
            </Animated.View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  centerWrap: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'stretch',
  },
  card: {
    borderRadius: 20,
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 14,
    width: '100%',
    overflow: 'hidden',
    elevation: 8,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flexGrow: 1, flexShrink: 1 },
  scrollContent: { paddingBottom: 8, gap: 2 },
  footer: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
});
