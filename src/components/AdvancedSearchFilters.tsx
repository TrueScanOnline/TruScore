import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../theme/resultPresentation';
import {
  activeSearchFilterCount,
  DEFAULT_SEARCH_FILTERS,
  LABEL_FILTER_ORDER,
  SEARCH_MARKETS,
  type LabelFilterId,
  type NovaMax,
  type NutriscoreGrade,
  type SearchFilters,
} from '../utils/searchFilterUtils';

export type { SearchFilters } from '../utils/searchFilterUtils';

interface AdvancedSearchFiltersProps {
  /** Committed filters. The sheet edits a draft copy until Show results is pressed. */
  filters: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  /** Close without applying (close button and Android back). */
  onCancel: () => void;
  canUseAdvancedSearch: boolean;
  onRequestUpgrade: () => void;
}

const GRADES: NutriscoreGrade[] = ['a', 'b', 'c', 'd', 'e'];
const NOVA: NovaMax[] = [1, 2, 3, 4];

export default function AdvancedSearchFilters({
  filters,
  onApply,
  onCancel,
  canUseAdvancedSearch,
  onRequestUpgrade,
}: AdvancedSearchFiltersProps) {
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const tone = resultEmeraldTone(!!darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<SearchFilters>({ ...filters, labels: [...filters.labels] });
  const draftCount = activeSearchFilterCount(draft);

  const update = <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const toggleLabel = (id: LabelFilterId) =>
    setDraft((d) => ({ ...d, labels: d.labels.includes(id) ? d.labels.filter((l) => l !== id) : [...d.labels, id] }));

  const chip = (selected: boolean) => [
    styles.chip,
    { backgroundColor: selected ? filled : page, borderColor: selected ? filled : tone.line },
  ];
  const chipText = (selected: boolean) => [styles.chipText, { color: selected ? '#FFFFFF' : tone.ink }];

  const sectionTitle = (text: string) => (
    <Text style={[styles.sectionTitle, { color: tone.muted }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
      {text.toUpperCase()}
    </Text>
  );

  const switchRow = (key: string, icon: keyof typeof Ionicons.glyphMap, label: string, value: boolean, onToggle: () => void, isLast = false) => (
    <TouchableOpacity
      key={key}
      style={[styles.switchRow, !isLast && { borderBottomColor: tone.line, borderBottomWidth: StyleSheet.hairlineWidth }]}
      onPress={onToggle}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      testID={`search-filter-${key}`}
    >
      <Ionicons name={icon} size={20} color={tone.action} />
      <Text style={[styles.switchLabel, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: tone.line, true: tone.action }}
        thumbColor={tone.card}
        ios_backgroundColor={tone.line}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </TouchableOpacity>
  );

  const note = (text: string, icon: keyof typeof Ionicons.glyphMap = 'information-circle-outline', testID?: string) => (
    <View style={styles.note} testID={testID}>
      <Ionicons name={icon} size={16} color={tone.muted} style={styles.noteIcon} />
      <Text style={[styles.noteText, { color: tone.muted }]} maxFontSizeMultiplier={1.8}>
        {text}
      </Text>
    </View>
  );

  const labelIcons: Record<LabelFilterId, keyof typeof Ionicons.glyphMap> = {
    organic: 'flower-outline',
    vegan: 'leaf-outline',
    glutenFree: 'nutrition-outline',
    dairyFree: 'water-outline',
    palmOilFree: 'leaf',
  };

  return (
    <View style={[styles.container, { backgroundColor: page }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: tone.line }]}>
        <TouchableOpacity
          onPress={onCancel}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel={t('search.filters.close')}
          testID="search-filters-cancel"
        >
          <Ionicons name="close" size={26} color={tone.ink} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
          {t('search.filters.title')}
        </Text>
        <TouchableOpacity
          onPress={() => setDraft({ ...DEFAULT_SEARCH_FILTERS, labels: [] })}
          style={styles.headerButton}
          disabled={draftCount === 0}
          accessibilityRole="button"
          accessibilityLabel={t('search.filters.resetAll')}
          accessibilityState={{ disabled: draftCount === 0 }}
          testID="search-filters-reset"
        >
          <Text style={[styles.resetText, { color: draftCount ? tone.action : tone.muted }]} maxFontSizeMultiplier={1.4}>
            {t('search.filters.reset')}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        {!canUseAdvancedSearch && (
          <TouchableOpacity
            style={[styles.unlockBanner, { borderColor: tone.line }]}
            onPress={onRequestUpgrade}
            accessibilityRole="button"
          >
            <Ionicons name="star" size={20} color={tone.action} />
            <Text style={[styles.unlockText, { color: tone.ink }]}>{t('search.teaser.unlockBanner')}</Text>
          </TouchableOpacity>
        )}

        {sectionTitle(t('search.filters.productInformation'))}
        <View style={[styles.card, resultEmeraldCard(!!darkMode)]}>
          <Text style={[styles.fieldLabel, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
            {t('search.filters.soldIn')}
          </Text>
          <View style={styles.chipWrap} accessibilityRole="radiogroup" accessibilityLabel={t('search.filters.soldIn')}>
            {SEARCH_MARKETS.map((m) => {
              const selected = draft.market === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={chip(selected)}
                  onPress={() => update('market', selected ? null : m.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, selected }}
                  testID={`search-filter-market-${m.id}`}
                >
                  <Text style={chipText(selected)} maxFontSizeMultiplier={1.6}>
                    {t(`search.markets.${m.id}`)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {note(t('search.filters.soldInNote'))}

          <View style={[styles.divider, { backgroundColor: tone.line }]} />
          <Text style={[styles.fieldLabel, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
            {t('search.filters.nutriscore')}
          </Text>
          <View style={styles.gradeRow} accessibilityRole="radiogroup" accessibilityLabel={t('search.filters.nutriscore')}>
            {GRADES.map((g) => {
              const selected = draft.nutriscoreGrade === g;
              return (
                <TouchableOpacity
                  key={g}
                  style={[chip(selected), styles.gradeChip]}
                  onPress={() => update('nutriscoreGrade', selected ? null : g)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, selected }}
                  accessibilityLabel={t('search.filters.nutriscoreGradeA11y', { grade: g.toUpperCase() })}
                  testID={`search-filter-nutriscore-${g}`}
                >
                  <Text style={[chipText(selected), styles.gradeText]}>{g.toUpperCase()}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: tone.line }]} />
          <Text style={[styles.fieldLabel, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
            {t('search.filters.nova')}
          </Text>
          <View style={styles.chipWrap} accessibilityRole="radiogroup" accessibilityLabel={t('search.filters.nova')}>
            {NOVA.map((n) => {
              const selected = draft.novaMax === n;
              return (
                <TouchableOpacity
                  key={n}
                  style={[chip(selected), styles.novaChip]}
                  onPress={() => update('novaMax', selected ? null : n)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, selected }}
                  testID={`search-filter-nova-${n}`}
                >
                  <Text style={chipText(selected)} maxFontSizeMultiplier={1.6}>
                    {t(`search.filters.novaUpTo${n}`)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {note(t('search.filters.catalogueValuesNote'))}
        </View>

        {sectionTitle(t('search.filters.labelsSection'))}
        <View style={[styles.card, resultEmeraldCard(!!darkMode)]}>
          {LABEL_FILTER_ORDER.map((id, i) =>
            switchRow(`label-${id}`, labelIcons[id], t(`search.labels.${id}`), draft.labels.includes(id), () => toggleLabel(id), i === LABEL_FILTER_ORDER.length - 1)
          )}
          {note(t('search.filters.labelsNote'), 'alert-circle-outline', 'search-filters-labels-note')}
          {note(t('search.filters.certificationsNote'), 'ribbon-outline', 'search-filters-certifications-note')}
        </View>

        {sectionTitle(t('search.filters.yourProducts'))}
        <View style={[styles.card, resultEmeraldCard(!!darkMode)]}>
          {switchRow('previously-scanned', 'time-outline', t('search.filters.previouslyScanned'), draft.previouslyScannedOnly, () =>
            update('previouslyScannedOnly', !draft.previouslyScannedOnly)
          )}
          {switchRow('favourites', 'heart-outline', t('search.filters.favourites'), draft.favoritesOnly, () => update('favoritesOnly', !draft.favoritesOnly), true)}
        </View>

        {sectionTitle(t('search.filters.rveelAssessment'))}
        <View style={[styles.card, resultEmeraldCard(!!darkMode)]}>
          {note(t('search.filters.scoreUnavailable'), 'information-circle-outline', 'search-filters-score-note')}
        </View>
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: tone.line, paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        <TouchableOpacity
          style={[styles.applyButton, { backgroundColor: filled }]}
          onPress={() => onApply(draft)}
          accessibilityRole="button"
          accessibilityLabel={draftCount ? t('search.filters.showResultsCount', { count: draftCount }) : t('search.filters.showResults')}
          testID="search-filters-apply"
        >
          <Text style={styles.applyText} maxFontSizeMultiplier={1.4}>
            {draftCount ? t('search.filters.showResultsCount', { count: draftCount }) : t('search.filters.showResults')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: {
    minWidth: 64,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  headerTitle: { fontSize: 18, fontWeight: '700', flex: 1, textAlign: 'center' },
  resetText: { fontSize: 16, fontWeight: '600' },
  content: { padding: 16, paddingBottom: 32 },
  unlockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  unlockText: { flex: 1, fontSize: 15, fontWeight: '600' },
  sectionTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, marginBottom: 8, marginTop: 6, marginLeft: 4 },
  card: { padding: 14, marginBottom: 18 },
  fieldLabel: { fontSize: 15, fontWeight: '600', marginBottom: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600' },
  gradeRow: { flexDirection: 'row', gap: 8 },
  gradeChip: { flex: 1, paddingHorizontal: 0 },
  gradeText: { fontSize: 16, fontWeight: '700' },
  novaChip: { paddingHorizontal: 12 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
  switchLabel: { flex: 1, fontSize: 15 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10 },
  noteIcon: { marginTop: 2 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  applyButton: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  applyText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
