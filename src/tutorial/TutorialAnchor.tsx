import React, { useCallback, useEffect, useRef } from 'react';
import { View, type ScrollView, type StyleProp, type ViewStyle, type LayoutChangeEvent } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { registerTutorialAnchor, type TutorialRect } from './tutorialController';

type Props = {
  id: string;
  children: React.ReactNode;
  /** When false the anchor is not offered to the tour (e.g. the real control is not available). */
  enabled?: boolean;
  /** Scroll container whose content holds this anchor directly, so the tour can bring it on screen. */
  scrollRef?: React.RefObject<ScrollView | null>;
  /** Scroll the container to the top instead of to this anchor's own offset. */
  revealToTop?: boolean;
  meta?: Record<string, unknown>;
  style?: StyleProp<ViewStyle>;
};

/**
 * Wraps a real component so the tour can measure and spotlight it. Pure layout: it does not
 * change what the child renders or does, and registers only while its screen is focused.
 */
export default function TutorialAnchor({ id, children, enabled = true, scrollRef, revealToTop, meta, style }: Props) {
  const ref = useRef<View>(null);
  const layoutY = useRef<number | null>(null);
  const focused = useIsFocused();
  const metaKey = JSON.stringify(meta ?? null);

  const measure = useCallback(
    () =>
      new Promise<TutorialRect | null>((resolve) => {
        const node = ref.current;
        if (!node) {
          resolve(null);
          return;
        }
        node.measureInWindow((x, y, width, height) => {
          if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
            resolve(null);
            return;
          }
          resolve({ x, y, width, height });
        });
      }),
    []
  );

  useEffect(() => {
    if (!enabled || !focused) return undefined;
    return registerTutorialAnchor(id, {
      measure,
      reveal: scrollRef
        ? () => {
            const y = revealToTop ? 0 : Math.max(0, (layoutY.current ?? 0) - 96);
            scrollRef.current?.scrollTo({ y, animated: true });
          }
        : undefined,
      meta: meta ? { ...meta } : undefined,
    });
    // metaKey stands in for meta identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled, focused, measure, scrollRef, revealToTop, metaKey]);

  const onLayout = (event: LayoutChangeEvent) => {
    layoutY.current = event.nativeEvent.layout.y;
  };

  return (
    <View ref={ref} collapsable={false} onLayout={onLayout} style={style}>
      {children}
    </View>
  );
}
