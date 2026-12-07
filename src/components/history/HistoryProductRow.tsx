import React, { memo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone } from '../../theme/resultPresentation';
import type { HistoryEntry } from '../../history/historyView';

interface HistoryProductRowProps {
  entry: HistoryEntry;
  viewedLabel: string;
  viewedA11y: string;
  onOpen: (entry: HistoryEntry) => void;
  onMore: (entry: HistoryEntry) => void;
}

/**
 * One recently viewed product. History stores no assessment, so the row shows identity,
 * barcode, date and favourite status only; opening it shows the current assessment.
 */
function HistoryProductRow({ entry, viewedLabel, viewedA11y, onOpen, onMore }: HistoryProductRowProps) {
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const tone = resultEmeraldTone(!!darkMode);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const showImage = !!entry.imageUrl && !imageFailed;
  const openable = entry.openBarcode !== null;
  const name = entry.name ?? t('history.nameUnavailable');
  const barcode = entry.barcodeText || t('history.barcodeUnavailable');

  const a11yLabel = [
    t('history.rowA11y', {
      name,
      barcode: entry.barcodeText ? entry.barcodeText.split('').join(' ') : t('history.barcodeUnavailable'),
      viewed: viewedA11y,
    }),
    entry.isFavourite ? t('history.favourite') : null,
    openable ? null : t('history.cannotOpen'),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View style={[styles.card, resultEmeraldCard(!!darkMode)]} testID={`history-row-${entry.barcodeText || entry.key}`}>
      <TouchableOpacity
        style={styles.main}
        onPress={() => (openable ? onOpen(entry) : onMore(entry))}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        accessibilityHint={openable ? t('history.rowOpenHint') : undefined}
        testID={`history-open-${entry.barcodeText || entry.key}`}
      >
        <View style={[styles.thumb, { backgroundColor: tone.chevronCircle }]}>
          {!imageLoaded ? (
            <Ionicons name={openable ? 'barcode-outline' : 'alert-circle-outline'} size={26} color={tone.action} />
          ) : null}
          {showImage ? (
            <Image
              source={{ uri: entry.imageUrl! }}
              style={[styles.thumbImage, imageLoaded ? styles.thumbImageLoaded : null]}
              resizeMode="contain"
              onLoad={() => setImageLoaded(true)}
              onError={() => setImageFailed(true)}
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </View>
        <View style={styles.body}>
          <Text
            style={[styles.name, { color: entry.name ? tone.ink : tone.muted }, entry.name ? null : styles.nameMissing]}
            numberOfLines={2}
            maxFontSizeMultiplier={1.6}
          >
            {name}
          </Text>
          <View style={styles.metaRow}>
            <Text style={[styles.barcode, { color: tone.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {barcode}
            </Text>
            {entry.isFavourite ? (
              <View style={[styles.favPill, { borderColor: tone.line }]}>
                <Ionicons name="heart" size={12} color={tone.action} />
                <Text style={[styles.favText, { color: tone.action }]} maxFontSizeMultiplier={1.3}>
                  {t('history.favouriteBadge')}
                </Text>
              </View>
            ) : null}
          </View>
          {openable ? (
            <View style={styles.metaRow}>
              <Ionicons name="time-outline" size={13} color={tone.muted} />
              <Text style={[styles.viewed, { color: tone.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {viewedLabel}
              </Text>
            </View>
          ) : (
            <Text style={[styles.viewed, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
              {t('history.cannotOpen')}
            </Text>
          )}
        </View>
        {openable ? <Ionicons name="chevron-forward" size={20} color={tone.muted} /> : null}
      </TouchableOpacity>
      <View style={[styles.divider, { backgroundColor: tone.line }]} />
      <TouchableOpacity
        style={styles.more}
        onPress={() => onMore(entry)}
        accessibilityRole="button"
        accessibilityLabel={t('history.moreActions', { name })}
        testID={`history-more-${entry.barcodeText || entry.key}`}
      >
        <Ionicons name="ellipsis-vertical" size={20} color={tone.muted} />
      </TouchableOpacity>
    </View>
  );
}

export default memo(HistoryProductRow);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: 10,
    minHeight: 84,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 12,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    position: 'absolute',
    width: 56,
    height: 56,
  },
  thumbImageLoaded: {
    backgroundColor: '#FFFFFF',
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 21,
  },
  nameMissing: {
    fontStyle: 'italic',
    fontWeight: '500',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  barcode: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  favPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  favText: {
    fontSize: 11,
    fontWeight: '600',
  },
  viewed: {
    fontSize: 12,
    flexShrink: 1,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  more: {
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
