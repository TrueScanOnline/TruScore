import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  Keyboard,
  Modal,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabParamList } from '../src/navigation/AppTabs';
import type { HistoryStackParamList } from '../src/navigation/tabStackParamLists';
import { useScanStore, type ScanHistoryItem } from '../src/store/useScanStore';
import { useFavoritesStore } from '../src/store/useFavoritesStore';
import { useTheme } from '../src/theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../src/theme/resultPresentation';
import HistoryProductRow from '../src/components/history/HistoryProductRow';
import {
  arrangeHistory,
  buildHistoryEntries,
  filterHistoryEntries,
  formatViewedLabel,
  startOfLocalDay,
  type HistoryEntry,
  type HistoryFilter,
  type HistorySection,
  type HistorySort,
} from '../src/history/historyView';

type NavigationProp = NativeStackNavigationProp<HistoryStackParamList>;

export default function HistoryScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();
  const { colors, darkMode } = useTheme();
  const insets = useSafeAreaInsets();
  // Large system text needs the control icons' width for the labels.
  const compactControls = useWindowDimensions().fontScale >= 1.15;
  const tone = resultEmeraldTone(!!darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;

  const recentScans = useScanStore((s) => s.recentScans);
  const historyLoaded = useScanStore((s) => s.historyLoaded);
  const removeHistoryItem = useScanStore((s) => s.removeHistoryItem);
  const clearHistory = useScanStore((s) => s.clearHistory);
  const favorites = useFavoritesStore((s) => s.favorites);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [sort, setSort] = useState<HistorySort>('recent');
  const [menuEntry, setMenuEntry] = useState<HistoryEntry | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const hadItems = useRef(false);
  if (recentScans.length > 0) hadItems.current = true;

  // Date labels follow the device clock: refresh on focus, on return to the app and at local midnight.
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const tomorrow = new Date(startOfLocalDay(Date.now()));
      tomorrow.setDate(tomorrow.getDate() + 1);
      const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, tomorrow.getTime() - Date.now() + 1000));
      return () => clearTimeout(timer);
    }, [])
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => sub.remove();
  }, []);

  const entries = useMemo(() => buildHistoryEntries(recentScans, favorites, now), [recentScans, favorites, now]);
  const visible = useMemo(() => filterHistoryEntries(entries, query, filter), [entries, query, filter]);
  const sections = useMemo(() => arrangeHistory(visible, sort, now), [visible, sort, now]);
  const trimmedQuery = query.trim();
  const narrowed = trimmedQuery.length > 0 || filter === 'favourites';
  const sortLabel = t(sort === 'recent' ? 'history.sortRecent' : 'history.sortName');

  const words = useMemo(
    () => ({ today: t('history.today'), yesterday: t('history.yesterday'), unavailable: t('history.dateUnavailable') }),
    [t]
  );

  const openEntry = useCallback(
    (entry: HistoryEntry) => {
      if (!entry.openBarcode) return;
      Keyboard.dismiss();
      navigation.navigate('Result', { barcode: entry.openBarcode });
    },
    [navigation]
  );

  const openScan = () => {
    const tabNav = navigation.getParent() as BottomTabNavigationProp<TabParamList> | undefined;
    tabNav?.navigate('Scan', { screen: 'ScanHome' });
  };

  const confirmRemove = (entry: HistoryEntry) => {
    setMenuEntry(null);
    const name = entry.name ?? (entry.barcodeText || t('history.nameUnavailable'));
    Alert.alert(t('history.removeTitle'), t('history.removeMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('history.removeConfirm'),
        style: 'destructive',
        onPress: async () => {
          await removeHistoryItem(entry.row as ScanHistoryItem);
          AccessibilityInfo.announceForAccessibility(t('history.removed'));
        },
      },
    ]);
  };

  const confirmClear = () => {
    Keyboard.dismiss();
    Alert.alert(t('history.clearTitle'), t('history.clearMessage', { count: recentScans.length }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('history.clearConfirm'),
        style: 'destructive',
        onPress: async () => {
          await clearHistory();
        },
      },
    ]);
  };

  // ---------------------------------------------------------------------------
  // Pieces
  // ---------------------------------------------------------------------------

  const segmented = <T extends string>(
    label: string,
    options: { value: T; label: string; icon: keyof typeof Ionicons.glyphMap }[],
    selected: T,
    onSelect: (value: T) => void,
    testID: string
  ) => (
    <View
      style={[styles.segmentTrack, { backgroundColor: track, borderColor: tone.line }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      testID={testID}
    >
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            key={option.value}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.segment,
              isSelected && { backgroundColor: tone.card, borderColor: tone.action },
              pressed && !isSelected && styles.pressed,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, selected: isSelected }}
            accessibilityLabel={`${label}: ${option.label}`}
            testID={`${testID}-${option.value}`}
          >
            {compactControls ? null : <Ionicons name={option.icon} size={15} color={isSelected ? tone.action : tone.muted} />}
            <Text
              style={[styles.segmentText, { color: isSelected ? tone.ink : tone.muted }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.4}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const stateCard = (opts: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    body: string;
    action?: { label: string; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; testID: string; primary?: boolean };
    testID: string;
  }) => (
    <View style={styles.stateWrap} testID={opts.testID} accessibilityLiveRegion="polite">
      <View style={[styles.stateIcon, { backgroundColor: tone.chevronCircle }]}>
        <Ionicons name={opts.icon} size={34} color={tone.action} />
      </View>
      <Text style={[styles.stateTitle, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
        {opts.title}
      </Text>
      <Text style={[styles.stateBody, { color: tone.muted }]} maxFontSizeMultiplier={1.8}>
        {opts.body}
      </Text>
      {opts.action ? (
        <TouchableOpacity
          style={[
            styles.stateButton,
            opts.action.primary ? { backgroundColor: filled, borderColor: filled } : { borderColor: tone.action },
          ]}
          onPress={opts.action.onPress}
          accessibilityRole="button"
          testID={opts.action.testID}
        >
          {opts.action.icon ? (
            <Ionicons name={opts.action.icon} size={18} color={opts.action.primary ? '#FFFFFF' : tone.action} />
          ) : null}
          <Text
            style={[styles.stateButtonText, { color: opts.action.primary ? '#FFFFFF' : tone.action }]}
            maxFontSizeMultiplier={1.6}
          >
            {opts.action.label}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  const renderFilteredEmpty = () => {
    if (filter === 'favourites' && !trimmedQuery) {
      return stateCard({
        icon: 'heart-outline',
        title: t('history.noFavouritesTitle'),
        body: t('history.noFavouritesBody'),
        action: { label: t('history.showAll'), onPress: () => setFilter('all'), testID: 'history-show-all' },
        testID: 'history-empty-favourites',
      });
    }
    return stateCard({
      icon: 'search-outline',
      title: t(filter === 'favourites' ? 'history.noFavouriteMatchesTitle' : 'history.noMatchesTitle', { query: trimmedQuery }),
      body: t('history.noMatchesBody'),
      action: { label: t('history.clearSearchAction'), onPress: () => setQuery(''), testID: 'history-clear-search-action' },
      testID: 'history-empty-search',
    });
  };

  const renderSectionHeader = ({ section }: { section: HistorySection }) =>
    section.group === 'all' ? null : (
      <Text
        style={[styles.sectionTitle, { color: tone.muted }]}
        accessibilityRole="header"
        maxFontSizeMultiplier={1.6}
        testID={`history-section-${section.group}`}
      >
        {t(`history.groups.${section.group}`).toUpperCase()}
      </Text>
    );

  const underDateHeading = sort === 'recent';
  const renderItem = ({ item }: { item: HistoryEntry }) => (
    <HistoryProductRow
      entry={item}
      viewedLabel={formatViewedLabel(item.viewedAt, now, words, underDateHeading)}
      viewedA11y={
        item.viewedAt === null
          ? t('history.viewedDateUnavailable')
          : t('history.lastViewed', { when: formatViewedLabel(item.viewedAt, now, words, false) })
      }
      onOpen={openEntry}
      onMore={setMenuEntry}
    />
  );

  // ---------------------------------------------------------------------------
  // Body
  // ---------------------------------------------------------------------------

  const hasHistory = recentScans.length > 0;
  let body: React.ReactNode;
  if (!hasHistory && !historyLoaded) {
    body = (
      <Text style={[styles.loading, { color: tone.muted }]} accessibilityLiveRegion="polite" testID="history-loading">
        {t('history.loading')}
      </Text>
    );
  } else if (!hasHistory) {
    const cleared = hadItems.current;
    body = stateCard({
      icon: cleared ? 'checkmark-circle-outline' : 'time-outline',
      title: t(cleared ? 'history.emptyCleared' : 'history.emptyTitle'),
      body: t(cleared ? 'history.emptyClearedBody' : 'history.emptyBody'),
      action: { label: t('history.startScanning'), onPress: openScan, icon: 'barcode-outline', testID: 'history-scan', primary: true },
      testID: cleared ? 'history-empty-cleared' : 'history-empty',
    });
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={renderFilteredEmpty()}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={9}
        testID="history-list"
      />
    );
  }

  const menuName = menuEntry ? menuEntry.name ?? t('history.nameUnavailable') : '';

  const bottomSheet = (visible: boolean, onClose: () => void, testID: string, content: React.ReactNode) => (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
        <Pressable
          style={[styles.sheet, resultEmeraldCard(!!darkMode), { marginBottom: Math.max(insets.bottom, 8) + 8 }]}
          onPress={() => undefined}
          accessible={false}
          testID={testID}
        >
          {content}
        </Pressable>
      </Pressable>
    </Modal>
  );

  const sheetAction = (opts: {
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    color: string;
    iconColor?: string;
    onPress: () => void;
    testID: string;
  }) => (
    <TouchableOpacity
      style={[styles.sheetAction, { borderTopColor: tone.line }]}
      onPress={opts.onPress}
      accessibilityRole="button"
      testID={opts.testID}
    >
      <Ionicons name={opts.icon} size={20} color={opts.iconColor ?? opts.color} />
      <Text style={[styles.sheetActionText, { color: opts.color }]} maxFontSizeMultiplier={1.6}>
        {opts.label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: page }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: page, borderBottomColor: tone.line }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
            {t('history.title')}
          </Text>
          {hasHistory ? (
            <TouchableOpacity
              onPress={confirmClear}
              style={styles.clearButton}
              accessibilityRole="button"
              accessibilityLabel={t('history.clearAction')}
              testID="history-clear"
            >
              <Text style={[styles.clearButtonText, { color: colors.error }]} maxFontSizeMultiplier={1.4}>
                {t('history.clearAction')}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={[styles.subtitle, { color: tone.muted }]} maxFontSizeMultiplier={1.6}>
          {t('history.subtitle')}
        </Text>

        {hasHistory ? (
          <>
            <View style={[styles.searchField, { backgroundColor: tone.card, borderColor: tone.line }]}>
              <Ionicons name="search-outline" size={20} color={tone.muted} />
              <TextInput
                style={[styles.input, { color: tone.ink }]}
                placeholder={t('history.searchPlaceholder')}
                placeholderTextColor={tone.muted}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => Keyboard.dismiss()}
                returnKeyType="search"
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="never"
                accessibilityLabel={t('history.searchA11y')}
                maxFontSizeMultiplier={1.6}
                testID="history-search"
              />
              {query.length > 0 ? (
                <TouchableOpacity
                  onPress={() => setQuery('')}
                  style={styles.clearSearch}
                  accessibilityRole="button"
                  accessibilityLabel={t('history.clearSearch')}
                  testID="history-search-clear"
                >
                  <Ionicons name="close-circle" size={20} color={tone.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.controls}>
              {segmented<HistoryFilter>(
                t('history.showLabel'),
                [
                  { value: 'all', label: t('history.filterAll'), icon: 'list-outline' },
                  { value: 'favourites', label: t('history.filterFavourites'), icon: 'heart-outline' },
                ],
                filter,
                setFilter,
                'history-filter'
              )}
              <TouchableOpacity
                style={[styles.sortButton, { backgroundColor: track, borderColor: tone.line }]}
                onPress={() => {
                  Keyboard.dismiss();
                  setSortOpen(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('history.sortA11y', { sort: sortLabel })}
                testID="history-sort"
              >
                <Ionicons name="swap-vertical" size={16} color={tone.action} />
                <Text style={[styles.segmentText, { color: tone.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                  {t(sort === 'recent' ? 'history.sortRecentShort' : 'history.sortNameShort')}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
        {hasHistory ? (
          <Text style={[styles.count, { color: tone.muted }]} maxFontSizeMultiplier={1.4} testID="history-count">
            {narrowed
              ? t('history.showingCount', { shown: visible.length, total: recentScans.length })
              : t('history.count', { count: recentScans.length })}
          </Text>
        ) : null}
      </View>

      <View style={styles.flex}>{body}</View>

      {bottomSheet(
        menuEntry !== null,
        () => setMenuEntry(null),
        'history-menu',
        <>
          <Text style={[styles.sheetTitle, { color: tone.ink }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>
            {menuName}
          </Text>
          {menuEntry?.barcodeText ? (
            <Text style={[styles.sheetMeta, { color: tone.muted }]} maxFontSizeMultiplier={1.4}>
              {menuEntry.barcodeText}
            </Text>
          ) : null}
          {menuEntry?.openBarcode
            ? sheetAction({
                icon: 'open-outline',
                label: t('history.menuOpen'),
                color: tone.ink,
                iconColor: tone.action,
                onPress: () => {
                  const entry = menuEntry;
                  setMenuEntry(null);
                  openEntry(entry);
                },
                testID: 'history-menu-open',
              })
            : null}
          {sheetAction({
            icon: 'trash-outline',
            label: t('history.menuRemove'),
            color: colors.error,
            onPress: () => menuEntry && confirmRemove(menuEntry),
            testID: 'history-menu-remove',
          })}
          {sheetAction({ icon: 'close', label: t('common.cancel'), color: tone.muted, onPress: () => setMenuEntry(null), testID: 'history-menu-cancel' })}
        </>
      )}

      {bottomSheet(
        sortOpen,
        () => setSortOpen(false),
        'history-sort-sheet',
        <View accessibilityRole="radiogroup" accessibilityLabel={t('history.sortLabel')}>
          <Text style={[styles.sheetTitle, styles.sheetTitleSpaced, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
            {t('history.sortTitle')}
          </Text>
          {(['recent', 'name'] as HistorySort[]).map((value) => {
            const selected = sort === value;
            return (
              <TouchableOpacity
                key={value}
                style={[styles.sheetAction, { borderTopColor: tone.line }]}
                onPress={() => {
                  setSort(value);
                  setSortOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, selected }}
                testID={`history-sort-${value}`}
              >
                <Ionicons name={value === 'recent' ? 'time-outline' : 'text-outline'} size={20} color={tone.action} />
                <Text style={[styles.sheetActionText, styles.flex, { color: tone.ink }]} maxFontSizeMultiplier={1.6}>
                  {t(value === 'recent' ? 'history.sortRecent' : 'history.sortName')}
                </Text>
                {selected ? <Ionicons name="checkmark-circle" size={22} color={tone.action} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 28, fontWeight: '700' },
  clearButton: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  clearButtonText: { fontSize: 14, fontWeight: '600' },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  count: { fontSize: 13, fontWeight: '600', marginTop: 10, marginLeft: 4 },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 4,
    minHeight: 48,
    gap: 8,
    marginTop: 12,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 10 },
  clearSearch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'stretch', gap: 8, marginTop: 10 },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    minHeight: 46,
    minWidth: 104,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentTrack: {
    flexDirection: 'row',
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    gap: 3,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 40,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: 6,
  },
  pressed: { opacity: 0.7 },
  segmentText: { fontSize: 13, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 32, flexGrow: 1 },
  sectionTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, marginTop: 6, marginBottom: 8, marginLeft: 4 },
  loading: { fontSize: 15, textAlign: 'center', marginTop: 48 },
  stateWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 40 },
  stateIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  stateTitle: { fontSize: 19, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  stateBody: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 20 },
  stateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 22,
    borderRadius: 23,
    borderWidth: 1,
  },
  stateButtonText: { fontSize: 15, fontWeight: '700' },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(8,20,18,0.45)' },
  sheet: {
    marginHorizontal: 8,
    marginBottom: 8,
    paddingTop: 18,
    paddingHorizontal: 16,
  },
  sheetTitle: { fontSize: 17, fontWeight: '700' },
  sheetTitleSpaced: { marginBottom: 10 },
  sheetMeta: { fontSize: 13, marginTop: 2, marginBottom: 10, fontVariant: ['tabular-nums'] },
  sheetAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetActionText: { fontSize: 16, fontWeight: '600' },
});
