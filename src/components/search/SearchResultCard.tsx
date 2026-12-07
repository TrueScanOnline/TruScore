import React, { memo, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme';
import { resultEmeraldCard, resultEmeraldTone } from '../../theme/resultPresentation';
import type { SearchCandidate } from '../../search/searchTypes';

interface SearchResultCardProps {
  candidate: SearchCandidate;
  onPress: (barcode: string) => void;
  testID?: string;
}

/** Names the source that supplied this row's name, brand and image. */
function sourceLabelKey(candidate: SearchCandidate): string {
  if (candidate.source === 'usda_branded') return 'search.source.usda';
  if (candidate.source === 'openfoodfacts') return 'search.source.openFoodFacts';
  return 'search.source.device';
}

/**
 * Compact Search row. The only score it can show is a settled published Overall
 * (`candidate.publishedScore`); otherwise it states neutrally that opening the
 * product shows the current Rveel assessment.
 */
function SearchResultCard({ candidate, onPress, testID }: SearchResultCardProps) {
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const tone = resultEmeraldTone(!!darkMode);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const showImage = !!candidate.imageUrl && !imageFailed;
  const name = candidate.name ?? t('search.nameNotListed');
  const source = t(sourceLabelKey(candidate));
  const scoreText = candidate.publishedScore !== null ? t('search.publishedScore', { score: candidate.publishedScore }) : null;
  const assessmentText = scoreText ?? t('search.openToViewAssessment');

  const context = [candidate.isFavourite ? t('search.context.favourite') : null, candidate.inHistory ? t('search.context.recent') : null];
  const a11yLabel = [name, candidate.brand, t('search.barcodeA11y', { barcode: candidate.barcode.split('').join(' ') }), source, ...context, assessmentText]
    .filter(Boolean)
    .join('. ');

  return (
    <TouchableOpacity
      style={[styles.card, resultEmeraldCard(!!darkMode)]}
      onPress={() => onPress(candidate.barcode)}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={t('search.openResultHint')}
      testID={testID}
    >
      <View style={[styles.thumb, { backgroundColor: tone.chevronCircle }]}>
        {!imageLoaded ? <Ionicons name="nutrition-outline" size={26} color={tone.action} /> : null}
        {showImage ? (
          <Image
            source={{ uri: candidate.imageUrl! }}
            style={[styles.thumbImage, imageLoaded ? styles.thumbImageLoaded : null]}
            resizeMode="contain"
            onLoad={() => setImageLoaded(true)}
            onError={() => setImageFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={[styles.name, { color: candidate.name ? tone.ink : tone.muted }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
          {name}
        </Text>
        {candidate.brand ? (
          <Text style={[styles.brand, { color: tone.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
            {candidate.brand}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <Text style={[styles.barcode, { color: tone.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {candidate.barcode}
          </Text>
          <View style={[styles.sourcePill, { borderColor: tone.line }]}>
            <Text style={[styles.sourceText, { color: tone.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {source}
            </Text>
          </View>
          {candidate.isFavourite ? <Ionicons name="heart" size={13} color={tone.action} /> : null}
          {candidate.inHistory ? <Ionicons name="time-outline" size={13} color={tone.muted} /> : null}
        </View>
        <Text style={[styles.assessment, { color: scoreText ? tone.action : tone.muted }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
          {assessmentText}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={tone.muted} />
    </TouchableOpacity>
  );
}

export default memo(SearchResultCard);

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 10,
    marginBottom: 10,
    gap: 12,
    minHeight: 88,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    position: 'absolute',
    width: 64,
    height: 64,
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
  brand: {
    fontSize: 14,
    marginTop: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  barcode: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  sourcePill: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
    flexShrink: 1,
  },
  sourceText: {
    fontSize: 11,
  },
  assessment: {
    fontSize: 12,
    marginTop: 4,
    fontWeight: '500',
  },
});
