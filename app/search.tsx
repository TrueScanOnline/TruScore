import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  FlatList,
  Keyboard,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { CompositeNavigationProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SearchStackParamList } from '../src/navigation/tabStackParamLists';
import type { TabParamList } from '../src/navigation/AppTabs';
import type { RootStackParamList } from './_layout';
import { useScanStore } from '../src/store/useScanStore';
import { useFavoritesStore } from '../src/store/useFavoritesStore';
import { useSubscriptionStore } from '../src/store/useSubscriptionStore';
import { canUseAdvancedSearch } from '../src/utils/premiumFeatures';
import { isMvpSubscriptionAndPaywallEnabled } from '../src/config/mvpRuntimeGates';
import AdvancedSearchFilters from '../src/components/AdvancedSearchFilters';
import SearchPaywallModal from '../src/components/SearchPaywallModal';
import SearchResultCard from '../src/components/search/SearchResultCard';
import {
  activeSearchFilterCount,
  applySearchFilters,
  catalogueTagFilters,
  DEFAULT_SEARCH_FILTERS,
  hasLoadedOnlyFilters,
  LABEL_FILTER_ORDER,
  SEARCH_MARKETS,
  type SearchFilters,
} from '../src/utils/searchFilterUtils';
import { useTheme } from '../src/theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../src/theme/resultPresentation';
import { useProductSearch } from '../src/search/useProductSearch';
import { tagFilterKey, type SearchViewState } from '../src/search/searchController';
import { buildLocalCandidates, matchLocalCandidates, refreshLocalContext } from '../src/search/searchCandidates';
import { classifyBarcodeQuery } from '../src/search/searchBarcode';
import { sanitizeSearchQuery } from '../src/search/searchText';
import type { SearchCandidate } from '../src/search/searchTypes';

type NavigationProp = CompositeNavigationProp<
  NativeStackNavigationProp<SearchStackParamList>,
  CompositeNavigationProp<BottomTabNavigationProp<TabParamList>, NativeStackNavigationProp<RootStackParamList>>
>;

const HOME_LIST_LIMIT = 5;
const FAILURE_STATUSES = ['offline', 'timeout', 'rate_limited', 'unavailable'] as const;
type FailureStatus = (typeof FAILURE_STATUSES)[number];

interface FilterChip {
  key: string;
  label: string;
  remove: (f: SearchFilters) => SearchFilters;
}

export default function SearchScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const tone = resultEmeraldTone(!!darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;

  const [text, setText] = useState('');
  const [filters, setFilters] = useState<SearchFilters>({ ...DEFAULT_SEARCH_FILTERS });
  const [showFilters, setShowFilters] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const recentScans = useScanStore((s) => s.recentScans);
  const favorites = useFavoritesStore((s) => s.favorites);
  const { subscriptionInfo } = useSubscriptionStore();
  // MVP: subscription/paywall deferred. Filters stay available without upgrade prompts.
  const premiumSearch = !isMvpSubscriptionAndPaywallEnabled() || canUseAdvancedSearch(subscriptionInfo);

  const { state, submit, showCached, loadMore, retry, cancel } = useProductSearch();

  const locals = useMemo(() => buildLocalCandidates(recentScans, favorites), [recentScans, favorites]);
  const query = sanitizeSearchQuery(text);
  const typing = classifyBarcodeQuery(query, false);
  const localMatches = useMemo(() => matchLocalCandidates(query, locals), [query, locals]);
  const tagKey = tagFilterKey(catalogueTagFilters(filters));
  const filterCount = activeSearchFilterCount(filters);

  const filterContext = useMemo(
    () => ({
      scannedBarcodes: new Set(recentScans.map((s) => s.barcode)),
      favoriteBarcodes: new Set(favorites.map((f) => f.barcode)),
    }),
    [recentScans, favorites]
  );

  // Remote results are shown only for the exact query and catalogue filters they were requested with.
  const remoteCurrent =
    state.status !== 'idle' &&
    state.query === query &&
    (state.mode === 'barcode' || state.tagKey === tagKey) &&
    (state.mode !== 'browse' || query === '');

  const visibleResults = useMemo(
    () => (remoteCurrent ? applySearchFilters(refreshLocalContext(state.results, locals), filters, filterContext) : []),
    [remoteCurrent, state.results, locals, filters, filterContext]
  );

  const recentItems = useMemo(
    () =>
      locals
        .filter((c) => c.inHistory)
        .sort((a, b) => (b.historyTimestamp ?? 0) - (a.historyTimestamp ?? 0))
        .slice(0, HOME_LIST_LIMIT),
    [locals]
  );
  const favouriteItems = useMemo(() => locals.filter((c) => c.isFavourite).slice(0, HOME_LIST_LIMIT), [locals]);

  const lastAnnounced = useRef<number>(0);
  useEffect(() => {
    if (!remoteCurrent || state.status === 'loading' || lastAnnounced.current === state.requestId) return;
    lastAnnounced.current = state.requestId;
    const message =
      (FAILURE_STATUSES as readonly string[]).includes(state.status)
        ? t(`search.status.${statusKey(state.status as FailureStatus)}Title`)
        : t('search.status.resultsAnnouncement', { count: visibleResults.length });
    AccessibilityInfo.announceForAccessibility(message);
  }, [remoteCurrent, state.status, state.requestId, visibleResults.length, t]);

  const runSearch = useCallback(
    (nextFilters: SearchFilters = filters, nextText: string = text) => {
      void submit({ query: nextText, filters: nextFilters, locals });
    },
    [filters, text, locals, submit]
  );

  const onChangeText = (value: string) => {
    setText(value);
    showCached({ query: value, filters, locals });
  };

  const onSubmit = () => {
    Keyboard.dismiss();
    if (!query && catalogueTagFilters(filters).length === 0) return;
    if (typing.kind === 'text' && query.length > 0 && query.length < 2) return;
    runSearch();
  };

  const onClear = () => {
    setText('');
    cancel();
    inputRef.current?.focus();
  };

  const applyFilters = (next: SearchFilters) => {
    setFilters(next);
    setShowFilters(false);
    if (query || catalogueTagFilters(next).length > 0) runSearch(next);
    else cancel();
  };

  const openResult = useCallback((barcode: string) => navigation.navigate('Result', { barcode }), [navigation]);
  const openScan = () => navigation.navigate('Scan', { screen: 'ScanHome' });

  const openPaywall = useCallback(() => {
    if (!isMvpSubscriptionAndPaywallEnabled()) return;
    setPaywallVisible(true);
  }, []);
  const goToSubscription = useCallback(() => {
    setPaywallVisible(false);
    if (!isMvpSubscriptionAndPaywallEnabled()) return;
    navigation.navigate('Subscription');
  }, [navigation]);

  const chips: FilterChip[] = useMemo(() => {
    const list: FilterChip[] = [];
    if (filters.market) {
      const market = SEARCH_MARKETS.find((m) => m.id === filters.market);
      if (market) list.push({ key: 'market', label: t('search.chips.market', { market: t(`search.markets.${market.id}`) }), remove: (f) => ({ ...f, market: null }) });
    }
    if (filters.nutriscoreGrade) {
      list.push({ key: 'nutriscore', label: t('search.chips.nutriscore', { grade: filters.nutriscoreGrade.toUpperCase() }), remove: (f) => ({ ...f, nutriscoreGrade: null }) });
    }
    if (filters.novaMax) {
      list.push({ key: 'nova', label: t('search.chips.nova', { group: filters.novaMax }), remove: (f) => ({ ...f, novaMax: null }) });
    }
    for (const id of LABEL_FILTER_ORDER) {
      if (filters.labels.includes(id)) {
        list.push({ key: `label-${id}`, label: t(`search.labels.${id}`), remove: (f) => ({ ...f, labels: f.labels.filter((l) => l !== id) }) });
      }
    }
    if (filters.previouslyScannedOnly) {
      list.push({ key: 'scanned', label: t('search.filters.previouslyScanned'), remove: (f) => ({ ...f, previouslyScannedOnly: false }) });
    }
    if (filters.favoritesOnly) {
      list.push({ key: 'favourites', label: t('search.filters.favourites'), remove: (f) => ({ ...f, favoritesOnly: false }) });
    }
    return list;
  }, [filters, t]);

  // ---------------------------------------------------------------------------
  // Pieces
  // ---------------------------------------------------------------------------

  const sectionTitle = (label: string, testID?: string) => (
    <Text style={[styles.sectionTitle, { color: tone.muted }]} accessibilityRole="header" testID={testID} maxFontSizeMultiplier={1.6}>
      {label.toUpperCase()}
    </Text>
  );

  const actionRow = (opts: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle?: string; onPress: () => void; testID: string }) => (
    <TouchableOpacity
      style={[styles.actionRow, resultEmeraldCard(!!darkMode)]}
      onPress={opts.onPress}
      accessibilityRole="button"
      accessibilityLabel={[opts.title, opts.subtitle].filter(Boolean).join('. ')}
      testID={opts.testID}
    >
      <View style={[styles.actionIcon, { backgroundColor: tone.chevronCircle }]}>
        <Ionicons name={opts.icon} size={22} color={tone.action} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.actionTitle, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
          {opts.title}
        </Text>
        {opts.subtitle ? (
          <Text style={[styles.actionSubtitle, { color: tone.muted }]} maxFontSizeMultiplier={1.8}>
            {opts.subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={tone.muted} />
    </TouchableOpacity>
  );

  const notice = (opts: { title: string; body?: string; icon: keyof typeof Ionicons.glyphMap; action?: { label: string; onPress: () => void; testID: string }; testID: string }) => (
    <View style={[styles.notice, resultEmeraldCard(!!darkMode)]} testID={opts.testID} accessibilityLiveRegion="polite">
      <Ionicons name={opts.icon} size={22} color={tone.action} style={styles.noticeIcon} />
      <View style={styles.flex}>
        <Text style={[styles.noticeTitle, { color: tone.ink }]} maxFontSizeMultiplier={1.8}>
          {opts.title}
        </Text>
        {opts.body ? (
          <Text style={[styles.noticeBody, { color: tone.muted }]} maxFontSizeMultiplier={1.8}>
            {opts.body}
          </Text>
        ) : null}
        {opts.action ? (
          <TouchableOpacity
            onPress={opts.action.onPress}
            style={[styles.noticeButton, { borderColor: tone.action }]}
            accessibilityRole="button"
            testID={opts.action.testID}
          >
            <Text style={[styles.noticeButtonText, { color: tone.action }]} maxFontSizeMultiplier={1.6}>
              {opts.action.label}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );

  const deviceList = (items: SearchCandidate[], prefix: string) =>
    items.map((c) => <SearchResultCard key={`${prefix}-${c.key}`} candidate={c} onPress={openResult} testID={`${prefix}-${c.barcode}`} />);

  const failureNotice = (s: SearchViewState) => {
    const status = s.status as FailureStatus;
    const key = statusKey(status);
    return notice({
      title: t(`search.status.${key}Title`),
      body: t(`search.status.${key}Body`, { seconds: Math.max(1, Math.ceil((s.retryAfterMs ?? 30000) / 1000)) }),
      icon: status === 'offline' ? 'cloud-offline-outline' : 'alert-circle-outline',
      action: { label: t('search.status.retry'), onPress: () => void retry(), testID: 'search-retry' },
      testID: `search-status-${status}`,
    });
  };

  // ---------------------------------------------------------------------------
  // Body by state
  // ---------------------------------------------------------------------------

  const renderHome = () => (
    <ScrollView
      key={`home-${recentItems.length}-${favouriteItems.length}`}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      testID="search-home"
    >
      <View style={[styles.intro, resultEmeraldCard(!!darkMode)]}>
        <Text style={[styles.introTitle, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
          {t('search.introTitle')}
        </Text>
        <Text style={[styles.introBody, { color: tone.muted }]} maxFontSizeMultiplier={1.8}>
          {t('search.introBody')}
        </Text>
      </View>
      {actionRow({ icon: 'barcode-outline', title: t('search.scanShortcut'), subtitle: t('search.scanShortcutHint'), onPress: openScan, testID: 'search-scan-shortcut' })}
      {actionRow({ icon: 'options-outline', title: t('search.browseTitle'), subtitle: t('search.browseBody'), onPress: () => setShowFilters(true), testID: 'search-browse-filters' })}

      {sectionTitle(t('search.recentTitle'), 'search-recent-title')}
      {recentItems.length ? deviceList(recentItems, 'search-recent') : <Text style={[styles.emptyLine, { color: tone.muted }]}>{t('search.recentEmpty')}</Text>}

      {sectionTitle(t('search.favouritesTitle'), 'search-favourites-title')}
      {favouriteItems.length ? deviceList(favouriteItems, 'search-favourite') : <Text style={[styles.emptyLine, { color: tone.muted }]}>{t('search.favouritesEmpty')}</Text>}
    </ScrollView>
  );

  const renderTyping = () => {
    let action: React.ReactNode = null;
    if (typing.kind === 'text') {
      action =
        query.length >= 2
          ? actionRow({ icon: 'search', title: t('search.searchCatalogueFor', { query }), subtitle: t('search.searchCatalogueHint'), onPress: onSubmit, testID: 'search-submit-row' })
          : <Text style={[styles.hint, { color: tone.muted }]}>{t('search.tooShort')}</Text>;
    } else if (typing.kind === 'valid') {
      action = actionRow({ icon: 'barcode-outline', title: t('search.lookUpBarcode', { barcode: typing.digits }), subtitle: t('search.lookUpBarcodeHint'), onPress: onSubmit, testID: 'search-barcode-row' });
    } else if (typing.kind === 'incomplete') {
      action = <Text style={[styles.hint, { color: tone.muted }]} testID="search-barcode-incomplete">{t('search.barcodeIncomplete')}</Text>;
    } else {
      action = notice({
        title: t(typing.reason === 'checksum' ? 'search.status.invalidChecksumTitle' : 'search.status.invalidLengthTitle'),
        body: t(typing.reason === 'checksum' ? 'search.status.invalidChecksumBody' : 'search.status.invalidLengthBody', { barcode: typing.digits }),
        icon: 'alert-circle-outline',
        testID: 'search-invalid-barcode',
      });
    }
    return (
      <ScrollView contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" testID="search-typing">
        {action}
        {sectionTitle(t('search.onDevice'))}
        {localMatches.length ? deviceList(localMatches, 'search-local') : <Text style={[styles.emptyLine, { color: tone.muted }]}>{t('search.noDeviceMatches')}</Text>}
      </ScrollView>
    );
  };

  const renderResultsHeader = () => {
    const failed = (FAILURE_STATUSES as readonly string[]).includes(state.status);
    const showCount = state.totalCount !== null && state.mode !== 'barcode' && !failed && state.status !== 'partial';
    return (
      <View>
        {state.status === 'loading' ? (
          <View style={styles.loadingRow} accessibilityLiveRegion="polite" testID="search-loading">
            <ActivityIndicator size="small" color={tone.action} />
            <Text style={[styles.loadingText, { color: tone.muted }]}>{t('search.searchingCatalogue')}</Text>
          </View>
        ) : null}
        {failed ? failureNotice(state) : null}
        {state.status === 'partial'
          ? notice({ title: t('search.status.partialTitle'), body: t('search.status.partialBody'), icon: 'alert-circle-outline', action: { label: t('search.status.retry'), onPress: () => void retry(), testID: 'search-retry' }, testID: 'search-status-partial' })
          : null}
        {state.status === 'invalid_barcode'
          ? notice({
              title: t(state.invalidReason === 'checksum' ? 'search.status.invalidChecksumTitle' : 'search.status.invalidLengthTitle'),
              body: t(state.invalidReason === 'checksum' ? 'search.status.invalidChecksumBody' : 'search.status.invalidLengthBody', { barcode: state.barcode }),
              icon: 'alert-circle-outline',
              testID: 'search-status-invalid-barcode',
            })
          : null}
        {state.status === 'unknown_barcode' && state.barcode
          ? notice({
              title: t('search.status.unknownBarcodeTitle'),
              body: t('search.status.unknownBarcodeBody', { barcode: state.barcode }),
              icon: 'help-circle-outline',
              action: { label: t('search.status.viewProductPage'), onPress: () => openResult(state.barcode!), testID: 'search-unknown-open' },
              testID: 'search-status-unknown-barcode',
            })
          : null}
        {state.status === 'no_matches'
          ? notice({
              title: state.mode === 'browse' ? t('search.status.noBrowseMatchesTitle') : t('search.status.noMatchesTitle', { query: state.query }),
              body: state.mode === 'browse' ? t('search.status.noBrowseMatchesBody') : t('search.status.noMatchesBody'),
              icon: 'search-outline',
              action: { label: t('search.scanShortcut'), onPress: openScan, testID: 'search-no-matches-scan' },
              testID: 'search-status-no-matches',
            })
          : null}
        {visibleResults.length > 0 ? (
          <View style={styles.resultsHeading}>
            <Text style={[styles.resultsTitle, { color: tone.ink }]} accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.6}>
              {state.mode === 'browse'
                ? t('search.browseResults')
                : failed || state.status === 'loading' || state.status === 'unknown_barcode' || state.status === 'invalid_barcode'
                  ? t('search.onDevice')
                  : t('search.resultsFor', { query: state.query })}
            </Text>
            {showCount && !hasLoadedOnlyFilters(filters) ? (
              <Text style={[styles.resultsMeta, { color: tone.muted }]} testID="search-catalogue-count">
                {t('search.catalogueCount', { count: state.totalCount! })}
              </Text>
            ) : null}
            {hasLoadedOnlyFilters(filters) && !failed ? (
              <Text style={[styles.resultsMeta, { color: tone.muted }]} testID="search-loaded-scope">
                {t('search.loadedScope', { shown: visibleResults.length, loaded: state.results.length })}
              </Text>
            ) : null}
            {state.fromCache ? <Text style={[styles.resultsMeta, { color: tone.muted }]}>{t('search.fromCache')}</Text> : null}
          </View>
        ) : null}
        {state.results.length > 0 && visibleResults.length === 0 && state.status !== 'loading'
          ? notice({
              title: t('search.status.filteredEmptyTitle'),
              body: t(state.hasMore ? 'search.status.filteredEmptyBody' : 'search.status.filteredEmptyBodyFinal'),
              icon: 'options-outline',
              action: { label: t('search.status.clearFilters'), onPress: () => applyFilters({ ...DEFAULT_SEARCH_FILTERS, labels: [] }), testID: 'search-clear-filters' },
              testID: 'search-filtered-empty',
            })
          : null}
      </View>
    );
  };

  const renderFooter = () => {
    if (state.loadingMore) {
      return (
        <View style={styles.loadingRow} testID="search-loading-more">
          <ActivityIndicator size="small" color={tone.action} />
          <Text style={[styles.loadingText, { color: tone.muted }]}>{t('search.status.loadingMore')}</Text>
        </View>
      );
    }
    if (state.loadMoreFailed) {
      return (
        <View style={styles.footer}>
          <Text style={[styles.emptyLine, { color: tone.muted }]}>{t('search.status.loadMoreFailed')}</Text>
          <TouchableOpacity style={[styles.footerButton, { borderColor: tone.action }]} onPress={() => void loadMore()} accessibilityRole="button" testID="search-load-more-retry">
            <Text style={[styles.noticeButtonText, { color: tone.action }]}>{t('search.status.retry')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (state.hasMore) {
      return (
        <TouchableOpacity style={[styles.footerButton, styles.footerSpaced, { borderColor: tone.action }]} onPress={() => void loadMore()} accessibilityRole="button" testID="search-load-more">
          <Text style={[styles.noticeButtonText, { color: tone.action }]}>{t('search.status.loadMore')}</Text>
        </TouchableOpacity>
      );
    }
    if (visibleResults.length > 0 && state.mode !== 'barcode' && state.status !== 'loading') {
      return <Text style={[styles.endLine, { color: tone.muted }]}>{t('search.status.endOfResults')}</Text>;
    }
    return null;
  };

  const renderResults = () => (
    <FlatList
      data={visibleResults}
      keyExtractor={(item) => item.key}
      renderItem={({ item }) => <SearchResultCard candidate={item} onPress={openResult} testID={`search-result-${item.barcode}`} />}
      ListHeaderComponent={renderResultsHeader()}
      ListFooterComponent={renderFooter()}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={8}
      windowSize={7}
      testID="search-results"
    />
  );

  let body: React.ReactNode;
  if (remoteCurrent) body = renderResults();
  else if (query) body = renderTyping();
  else body = renderHome();

  return (
    <View style={[styles.container, { backgroundColor: page }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: page, borderBottomColor: tone.line }]}>
        <Text style={[styles.title, { color: tone.ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
          {t('search.title')}
        </Text>
        <View style={[styles.searchField, { backgroundColor: tone.card, borderColor: tone.line }]}>
          <Ionicons name="search-outline" size={22} color={tone.muted} />
          <TextInput
            ref={inputRef}
            style={[styles.input, { color: tone.ink }]}
            placeholder={t('search.placeholder')}
            placeholderTextColor={tone.muted}
            value={text}
            onChangeText={onChangeText}
            onSubmitEditing={onSubmit}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            blurOnSubmit
            accessibilityLabel={t('search.inputA11y')}
            maxFontSizeMultiplier={1.6}
            testID="search-input"
          />
          {state.status === 'loading' && remoteCurrent ? <ActivityIndicator size="small" color={tone.action} style={styles.fieldSpinner} /> : null}
          {text.length > 0 ? (
            <TouchableOpacity onPress={onClear} style={styles.clearButton} accessibilityRole="button" accessibilityLabel={t('search.clear')} testID="search-clear">
              <Ionicons name="close-circle" size={22} color={tone.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.filterBar}>
          <TouchableOpacity
            style={[styles.filterButton, { borderColor: filterCount ? tone.action : tone.line, backgroundColor: tone.card }]}
            onPress={() => setShowFilters(true)}
            accessibilityRole="button"
            accessibilityLabel={filterCount ? t('search.filters.buttonA11y', { count: filterCount }) : t('search.filters.button')}
            testID="search-filters-button"
          >
            <Ionicons name="options-outline" size={18} color={tone.action} />
            <Text style={[styles.filterButtonText, { color: tone.action }]} maxFontSizeMultiplier={1.4}>
              {t('search.filters.button')}
            </Text>
            {filterCount ? (
              <View style={[styles.badge, { backgroundColor: filled }]}>
                <Text style={styles.badgeText} maxFontSizeMultiplier={1.2}>
                  {filterCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
          {chips.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
              {chips.map((chip) => (
                <TouchableOpacity
                  key={chip.key}
                  style={[styles.chip, { borderColor: tone.line, backgroundColor: tone.card }]}
                  onPress={() => applyFilters(chip.remove(filters))}
                  accessibilityRole="button"
                  accessibilityLabel={t('search.filters.chipRemoveA11y', { label: chip.label })}
                  testID={`search-chip-${chip.key}`}
                >
                  <Text style={[styles.chipText, { color: tone.ink }]} maxFontSizeMultiplier={1.4}>
                    {chip.label}
                  </Text>
                  <Ionicons name="close" size={14} color={tone.muted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : null}
        </View>

        {!premiumSearch && (
          <TouchableOpacity style={[styles.upgradeRow, { borderColor: tone.line }]} onPress={() => setShowFilters(true)} accessibilityRole="button">
            <Ionicons name="sparkles-outline" size={20} color={tone.action} />
            <View style={styles.flex}>
              <Text style={[styles.actionTitle, { color: tone.ink }]}>{t('search.listTeaser.title')}</Text>
              <Text style={[styles.actionSubtitle, { color: tone.muted }]} numberOfLines={2}>
                {t('search.listTeaser.subtitle')}
              </Text>
            </View>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.flex}>{body}</View>

      <Modal
        visible={showFilters}
        animationType="slide"
        presentationStyle="pageSheet"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowFilters(false)}
      >
        <SafeAreaProvider>
          <AdvancedSearchFilters
            filters={filters}
            onApply={applyFilters}
            onCancel={() => setShowFilters(false)}
            canUseAdvancedSearch={premiumSearch}
            onRequestUpgrade={openPaywall}
          />
        </SafeAreaProvider>
      </Modal>

      {isMvpSubscriptionAndPaywallEnabled() ? (
        <SearchPaywallModal visible={paywallVisible} onClose={() => setPaywallVisible(false)} onUpgradePress={goToSubscription} />
      ) : null}
    </View>
  );
}

function statusKey(status: FailureStatus): string {
  return status === 'rate_limited' ? 'rateLimited' : status;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 28, fontWeight: '700', marginBottom: 10 },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 6,
    minHeight: 50,
    gap: 8,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 10 },
  fieldSpinner: { marginRight: 4 },
  clearButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  filterBar: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterButtonText: { fontSize: 14, fontWeight: '600' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  chipRow: { gap: 8, paddingRight: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: { fontSize: 13, fontWeight: '500' },
  upgradeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  listContent: { padding: 16, paddingBottom: 32, flexGrow: 1 },
  intro: { padding: 16, marginBottom: 12 },
  introTitle: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  introBody: { fontSize: 14, lineHeight: 20 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10, minHeight: 64 },
  actionIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { fontSize: 15, fontWeight: '600' },
  actionSubtitle: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  sectionTitle: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, marginTop: 14, marginBottom: 8, marginLeft: 4 },
  emptyLine: { fontSize: 14, lineHeight: 20, marginLeft: 4, marginBottom: 6 },
  hint: { fontSize: 14, lineHeight: 20, marginBottom: 6, marginLeft: 4 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4 },
  loadingText: { fontSize: 14 },
  notice: { flexDirection: 'row', gap: 12, padding: 14, marginBottom: 12 },
  noticeIcon: { marginTop: 1 },
  noticeTitle: { fontSize: 15, fontWeight: '700' },
  noticeBody: { fontSize: 14, lineHeight: 20, marginTop: 4 },
  noticeButton: { alignSelf: 'flex-start', marginTop: 10, minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, justifyContent: 'center' },
  noticeButtonText: { fontSize: 14, fontWeight: '700' },
  resultsHeading: { marginBottom: 10, marginTop: 2, paddingHorizontal: 4 },
  resultsTitle: { fontSize: 17, fontWeight: '700' },
  resultsMeta: { fontSize: 13, marginTop: 3, lineHeight: 18 },
  footer: { alignItems: 'center', paddingVertical: 8 },
  footerButton: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 20, borderRadius: 22, borderWidth: 1, justifyContent: 'center', marginTop: 6 },
  footerSpaced: { marginBottom: 8 },
  endLine: { textAlign: 'center', fontSize: 13, marginTop: 8, marginBottom: 8, paddingHorizontal: 16 },
});
