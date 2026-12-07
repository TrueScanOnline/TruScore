import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { TutorialRect } from './tutorialController';

type Props = {
  rect: TutorialRect | null;
  /** Window size of the overlay. */
  width: number;
  height: number;
  /** Touches inside the hole reach the real control only when true. */
  interactive: boolean;
  dimColor: string;
  ringColor: string;
};

const PADDING = 8;

/** Pure: padded hole clamped to the overlay. */
export function spotlightHole(rect: TutorialRect, width: number, height: number): TutorialRect {
  const x = Math.max(0, rect.x - PADDING);
  const y = Math.max(0, rect.y - PADDING);
  const right = Math.min(width, rect.x + rect.width + PADDING);
  const bottom = Math.min(height, rect.y + rect.height + PADDING);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

/** Pure: bounding box of every measurable anchor in a step. */
export function unionRect(rects: readonly TutorialRect[]): TutorialRect | null {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const block = { onStartShouldSetResponder: () => true } as const;

/**
 * Dims everything except the highlighted target. The dim panels always absorb touches so the
 * tour cannot be used to reach other controls; the hole is passive unless `interactive`.
 */
export default function TutorialSpotlight({ rect, width, height, interactive, dimColor, ringColor }: Props) {
  if (!rect) {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: dimColor }]} {...block} />;
  }
  const hole = spotlightHole(rect, width, height);
  return (
    <>
      <View style={[styles.panel, { left: 0, top: 0, width, height: hole.y, backgroundColor: dimColor }]} {...block} />
      <View
        style={[styles.panel, { left: 0, top: hole.y + hole.height, width, bottom: 0, backgroundColor: dimColor }]}
        {...block}
      />
      <View style={[styles.panel, { left: 0, top: hole.y, width: hole.x, height: hole.height, backgroundColor: dimColor }]} {...block} />
      <View
        style={[styles.panel, { left: hole.x + hole.width, top: hole.y, right: 0, height: hole.height, backgroundColor: dimColor }]}
        {...block}
      />
      <View
        pointerEvents={interactive ? 'none' : 'auto'}
        {...(interactive ? {} : block)}
        style={[
          styles.panel,
          styles.ring,
          { left: hole.x, top: hole.y, width: hole.width, height: hole.height, borderColor: ringColor },
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute' },
  ring: { borderWidth: 3, borderRadius: 16 },
});
