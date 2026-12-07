import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  FlatList,
  Image,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabParamList } from '../src/navigation/AppTabs';
import type { FavouritesStackParamList } from '../src/navigation/tabStackParamLists';
import { useFavoritesStore, type FavoriteItem } from '../src/store/useFavoritesStore';
import { useTheme } from '../src/theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../src/theme/resultPresentation';
import {
  SHOPPING_LIST_ID,
  countInList,
  filterFavourites,
  type FavouriteViewFilter,
} from '../src/favourites/favouritesModel';
import {
  DEFAULT_FAVOURITES_SORT,
  FAVOURITES_SORT_PREFERENCE_KEY,
  defaultDirection,
  isScoreOrGradeMetric,
  metricCoverage,
  parseFavouritesSortConfig,
  sortFavouritesByConfig,
  type FavouritesSortConfig,
  type FavouritesSortMetric,
} from '../src/favourites/favouritesSort';
import { favouritesOverallAssessmentDisplay } from '../src/favourites/favouritesPublication';
import {
  applyFavouritesOverlay,
  imageEnrichmentPatches,
  loadFavouritesCacheOverlays,
  type FavouritesCacheOverlay,
} from '../src/favourites/favouritesDisplayEnrichment';
import { FavouritesFloatingDialog } from '../src/components/favourites/FavouritesFloatingDialog';

type NavigationProp = NativeStackNavigationProp<FavouritesStackParamList>;

type MenuTarget = {
  item: FavoriteItem;
  mode: 'actions' | 'lists' | 'note';
};

type SortDraft = FavouritesSortConfig;

/**
 * Favourites 2.1 — floating dialogs, advanced publication-safe sorting, image + score cards.
 * No bulk scoring, no remote catalogue search. Cards open the current Result.
 */
export default function FavouritesScreen() {
  const navigation = useNavigation<NavigationProp>();
  const { t } = useTranslation();
  const { darkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const emerald = resultEmeraldTone(!!darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;

  const favorites = useFavoritesStore((s) => s.favorites);
  const lists = useFavoritesStore((s) => s.lists);
  const favoritesLoaded = useFavoritesStore((s) => s.favoritesLoaded);
  const loadError = useFavoritesStore((s) => s.loadError);
  const removeFavorite = useFavoritesStore((s) => s.removeFavorite);
  const clearFavorites = useFavoritesStore((s) => s.clearFavorites);
  const createList = useFavoritesStore((s) => s.createList);
  const renameList = useFavoritesStore((s) => s.renameList);
  const deleteList = useFavoritesStore((s) => s.deleteList);
  const addToList = useFavoritesStore((s) => s.addToList);
  const removeFromList = useFavoritesStore((s) => s.removeFromList);
  const setShoppingChecked = useFavoritesStore((s) => s.setShoppingChecked);
  const setNote = useFavoritesStore((s) => s.setNote);
  const enrichImageUrls = useFavoritesStore((s) => s.enrichImageUrls);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FavouriteViewFilter>('all');
  const [sort, setSort] = useState<FavouritesSortConfig>(DEFAULT_FAVOURITES_SORT);
  const [sortReady, setSortReady] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [sortDraft, setSortDraft] = useState<SortDraft>(DEFAULT_FAVOURITES_SORT);
  const [manageOpen, setManageOpen] = useState(false);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [listNameDraft, setListNameDraft] = useState('');
  const [listEditor, setListEditor] = useState<null | { mode: 'create' } | { mode: 'rename'; listId: string }>(null);
  const [overlays, setOverlays] = useState<Map<string, FavouritesCacheOverlay>>(new Map());

  const customLists = useMemo(() => lists.filter((list) => list.kind === 'custom'), [lists]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(FAVOURITES_SORT_PREFERENCE_KEY);
        if (cancelled) return;
        if (raw) {
          const parsed = parseFavouritesSortConfig(JSON.parse(raw));
          setSort(parsed);
          setSortDraft(parsed);
        }
      } catch {
        // Keep default.
      } finally {
        if (!cancelled) setSortReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!favoritesLoaded) return;
    let cancelled = false;
    const barcodes = favorites.map((item) => item.barcode);
    (async () => {
      const next = await loadFavouritesCacheOverlays(barcodes);
      if (cancelled) return;
      setOverlays(next);
      const patches = imageEnrichmentPatches(favorites, next);
      if (patches.length) void enrichImageUrls(patches);
    })();
    return () => {
      cancelled = true;
    };
  }, [favoritesLoaded, favorites, enrichImageUrls]);

  const enrichedFavorites = useMemo(
    () => favorites.map((item) => applyFavouritesOverlay(item, overlays.get(item.barcode))),
    [favorites, overlays]
  );

  const filtered = useMemo(
    () => filterFavourites(enrichedFavorites, query, filter),
    [enrichedFavorites, query, filter]
  );

  const visible = useMemo(() => sortFavouritesByConfig(filtered, sort), [filtered, sort]);
  const trimmedQuery = query.trim();

  const persistSort = async (next: FavouritesSortConfig) => {
    setSort(next);
    try {
      await AsyncStorage.setItem(FAVOURITES_SORT_PREFERENCE_KEY, JSON.stringify(next));
    } catch {
      // Preference is lightweight UI state; failure must not block Favs.
    }
  };

  const openScan = () => {
    const tabNav = navigation.getParent() as BottomTabNavigationProp<TabParamList> | undefined;
    tabNav?.navigate('Scan', { screen: 'ScanHome' });
  };
  const openSearch = () => {
    const tabNav = navigation.getParent() as BottomTabNavigationProp<TabParamList> | undefined;
    tabNav?.navigate('Search', { screen: 'SearchHome' });
  };

  const openItem = useCallback(
    (item: FavoriteItem) => {
      Keyboard.dismiss();
      navigation.navigate('Result', { barcode: item.barcode });
    },
    [navigation]
  );

  const closeMenuSafely = () => {
    if (menu?.mode === 'note' && noteDraft.trim() !== (menu.item.note || '').trim()) {
      Alert.alert(t('favorites.unsavedNoteTitle'), t('favorites.unsavedNoteMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('favorites.discardChanges'),
          style: 'destructive',
          onPress: () => setMenu(null),
        },
      ]);
      return;
    }
    setMenu(null);
  };

  const closeListEditorSafely = () => {
    if (listNameDraft.trim().length > 0) {
      Alert.alert(t('favorites.unsavedListTitle'), t('favorites.unsavedListMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('favorites.discardChanges'),
          style: 'destructive',
          onPress: () => {
            setListEditor(null);
            setListNameDraft('');
          },
        },
      ]);
      return;
    }
    setListEditor(null);
  };

  const confirmRemove = (item: FavoriteItem) => {
    setMenu(null);
    const name = item.product?.product_name || item.barcode;
    Alert.alert(t('favorites.removeTitle'), t('favorites.removeMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.remove'),
        style: 'destructive',
        onPress: async () => {
          const result = await removeFavorite(item.barcode);
          if (!result.ok) {
            Alert.alert(t('common.error'), t('favorites.saveFailed'));
            return;
          }
          AccessibilityInfo.announceForAccessibility(t('favorites.removed'));
        },
      },
    ]);
  };

  const confirmClearAll = () => {
    setManageOpen(false);
    Alert.alert(t('favorites.clearAllTitle'), t('favorites.clearAllMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.clear'),
        style: 'destructive',
        onPress: async () => {
          const result = await clearFavorites();
          if (!result.ok) {
            Alert.alert(t('common.error'), t('favorites.clearFailed'));
            return;
          }
          setFilter('all');
        },
      },
    ]);
  };

  const confirmDeleteList = (listId: string, name: string) => {
    Alert.alert(t('favorites.deleteListTitle'), t('favorites.deleteListMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete', 'Delete'),
        style: 'destructive',
        onPress: async () => {
          const result = await deleteList(listId);
          if (!result.ok) {
            Alert.alert(t('common.error'), t('favorites.saveFailed'));
            return;
          }
          if (filter === listId) setFilter('all');
        },
      },
    ]);
  };

  const submitListEditor = async () => {
    if (!listEditor) return;
    if (listEditor.mode === 'create') {
      const result = await createList(listNameDraft);
      if (!result.ok) {
        Alert.alert(
          t('common.error'),
          result.reason === 'duplicate'
            ? t('favorites.listNameDuplicate')
            : result.reason === 'limit'
              ? t('favorites.listLimit')
              : t('favorites.listNameInvalid')
        );
        return;
      }
      if (result.listId) setFilter(result.listId);
    } else {
      const result = await renameList(listEditor.listId, listNameDraft);
      if (!result.ok) {
        Alert.alert(
          t('common.error'),
          result.reason === 'duplicate' ? t('favorites.listNameDuplicate') : t('favorites.listNameInvalid')
        );
        return;
      }
    }
    setListEditor(null);
    setListNameDraft('');
  };

  const emptyCopy = () => {
    if (loadError) {
      return {
        title: t('favorites.unavailableTitle'),
        body: t('favorites.unavailableMessage'),
        action: null as null | { label: string; onPress: () => void },
      };
    }
    if (favorites.length === 0) {
      return {
        title: t('favorites.empty'),
        body: t('favorites.emptyMessage'),
        action: { label: t('favorites.startScanning'), onPress: openScan },
      };
    }
    if (trimmedQuery) {
      return {
        title: t('favorites.noMatchesTitle'),
        body: t('favorites.noMatchesMessage'),
        action: { label: t('favorites.clearSearch'), onPress: () => setQuery('') },
      };
    }
    if (filter === 'shopping') {
      return {
        title: t('favorites.emptyShoppingTitle'),
        body: t('favorites.emptyShoppingMessage'),
        action: { label: t('favorites.viewAll'), onPress: () => setFilter('all') },
      };
    }
    if (filter !== 'all') {
      return {
        title: t('favorites.emptyListTitle'),
        body: t('favorites.emptyListMessage'),
        action: { label: t('favorites.viewAll'), onPress: () => setFilter('all') },
      };
    }
    return {
      title: t('favorites.empty'),
      body: t('favorites.emptyMessage'),
      action: { label: t('favorites.startScanning'), onPress: openScan },
    };
  };

  const sortLabel = sortMetricLabel(t, sort.metric, sort.direction);

  const renderCard = ({ item }: { item: FavoriteItem }) => {
    const name = item.product?.product_name?.trim() || t('favorites.nameUnavailable');
    const brand = (item.brand || item.product?.brands || '').trim();
    const inShopping = item.listIds.includes(SHOPPING_LIST_ID) || item.shoppingChecked;
    const showCheck = filter === 'shopping' || inShopping;
    const assessment = favouritesOverallAssessmentDisplay(item.product);
    const secondLine = `${item.barcode} · ${assessment.label}`;

    return (
      <View style={[styles.card, resultEmeraldCard(!!darkMode)]} testID={`favs-row-${item.barcode}`}>
        <TouchableOpacity
          style={styles.cardMain}
          onPress={() => openItem(item)}
          accessibilityRole="button"
          accessibilityLabel={t('favorites.openResultA11y', { name })}
          testID={`favs-open-${item.barcode}`}
        >
          {showCheck ? (
            <TouchableOpacity
              onPress={() => void setShoppingChecked(item.barcode, !item.shoppingChecked)}
              style={[styles.checkButton, { borderColor: emerald.line, backgroundColor: track }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.shoppingChecked }}
              accessibilityLabel={t('favorites.shoppingCheckedA11y')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID={`favs-shop-check-${item.barcode}`}
            >
              <Ionicons
                name={item.shoppingChecked ? 'checkmark-circle' : 'ellipse-outline'}
                size={26}
                color={item.shoppingChecked ? filled : emerald.muted}
              />
            </TouchableOpacity>
          ) : null}
          <View style={[styles.thumb, { backgroundColor: emerald.chevronCircle, borderColor: emerald.line }]}>
            {item.imageUrl ? (
              <FavouriteThumb uri={item.imageUrl} toneAction={emerald.action} />
            ) : (
              <Ionicons name="cube-outline" size={26} color={emerald.action} />
            )}
          </View>
          <View style={styles.cardBody}>
            <Text
              style={[styles.name, { color: item.product?.product_name ? emerald.ink : emerald.muted }]}
              numberOfLines={2}
              maxFontSizeMultiplier={1.6}
            >
              {name}
            </Text>
            {brand ? (
              <Text style={[styles.brand, { color: emerald.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {brand}
              </Text>
            ) : null}
            <Text style={[styles.meta, { color: emerald.muted }]} maxFontSizeMultiplier={1.4}>
              {secondLine}
            </Text>
            {item.note ? (
              <Text style={[styles.notePreview, { color: emerald.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                {item.note}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            setNoteDraft(item.note);
            setMenu({ item, mode: 'actions' });
          }}
          style={styles.moreButton}
          accessibilityRole="button"
          accessibilityLabel={t('favorites.moreA11y')}
          testID={`favs-more-${item.barcode}`}
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={emerald.action} />
        </TouchableOpacity>
      </View>
    );
  };

  if (!favoritesLoaded || !sortReady) {
    return (
      <View style={[styles.container, { backgroundColor: page, paddingTop: insets.top }]}>
        <View style={styles.center}>
          <Text style={{ color: emerald.muted }}>{t('common.loading')}</Text>
        </View>
      </View>
    );
  }

  const empty = emptyCopy();

  return (
    <View style={[styles.container, { backgroundColor: page, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: emerald.ink }]} maxFontSizeMultiplier={1.5}>
              {t('favorites.titleShort')}
            </Text>
            <Text style={[styles.subtitle, { color: emerald.muted }]} maxFontSizeMultiplier={1.4}>
              {t('favorites.subtitle')}
            </Text>
            <Text style={[styles.count, { color: emerald.muted }]} maxFontSizeMultiplier={1.3}>
              {t('favorites.count', { count: favorites.length })}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setManageOpen(true)}
            style={[styles.iconButton, { borderColor: emerald.line }]}
            accessibilityRole="button"
            accessibilityLabel={t('favorites.manageA11y')}
            testID="favs-manage"
          >
            <Ionicons name="options-outline" size={20} color={emerald.action} />
          </TouchableOpacity>
        </View>

        <View style={[styles.searchBox, { backgroundColor: track, borderColor: emerald.line }]}>
          <Ionicons name="search" size={18} color={emerald.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('favorites.searchPlaceholder')}
            placeholderTextColor={emerald.muted}
            style={[styles.searchInput, { color: emerald.ink }]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxFontSizeMultiplier={1.4}
            testID="favs-search"
          />
          {trimmedQuery ? (
            <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={t('favorites.clearSearch')}>
              <Ionicons name="close-circle" size={18} color={emerald.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label={t('favorites.filterAll')}
            count={favorites.length}
            selected={filter === 'all'}
            onPress={() => setFilter('all')}
            emerald={emerald}
            filled={filled}
            testID="favs-filter-all"
          />
          <Chip
            label={t('favorites.filterShopping')}
            count={countInList(favorites, SHOPPING_LIST_ID)}
            selected={filter === 'shopping'}
            onPress={() => setFilter('shopping')}
            emerald={emerald}
            filled={filled}
            testID="favs-filter-shopping"
          />
          {customLists.map((list) => (
            <Chip
              key={list.id}
              label={list.name}
              count={countInList(favorites, list.id)}
              selected={filter === list.id}
              onPress={() => setFilter(list.id)}
              emerald={emerald}
              filled={filled}
              testID={`favs-filter-${list.id}`}
            />
          ))}
          <TouchableOpacity
            onPress={() => {
              setListNameDraft('');
              setListEditor({ mode: 'create' });
            }}
            style={[styles.chip, styles.chipNew, { borderColor: emerald.line }]}
            accessibilityRole="button"
            accessibilityLabel={t('favorites.newList')}
            testID="favs-new-list"
          >
            <Ionicons name="add" size={16} color={emerald.action} />
            <Text style={[styles.chipText, { color: emerald.action }]}>{t('favorites.newList')}</Text>
          </TouchableOpacity>
        </ScrollView>

        <View style={styles.sortRow}>
          <TouchableOpacity
            onPress={() => {
              setSortDraft(sort);
              setSortOpen(true);
            }}
            style={[styles.sortButton, { borderColor: emerald.line }]}
            accessibilityRole="button"
            accessibilityLabel={t('favorites.sortA11y', { sort: sortLabel })}
            testID="favs-sort"
          >
            <Ionicons name="swap-vertical-outline" size={16} color={emerald.action} />
            <Text style={[styles.sortText, { color: emerald.action }]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
              {sortLabel}
            </Text>
          </TouchableOpacity>
          {filter !== 'all' && filter !== 'shopping' ? (
            <TouchableOpacity
              onPress={() => {
                const list = customLists.find((row) => row.id === filter);
                if (!list) return;
                setListNameDraft(list.name);
                setListEditor({ mode: 'rename', listId: list.id });
              }}
              accessibilityRole="button"
              accessibilityLabel={t('favorites.renameList')}
            >
              <Text style={{ color: emerald.action, fontWeight: '600' }}>{t('favorites.renameList')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {visible.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name={loadError ? 'alert-circle-outline' : 'heart-outline'} size={64} color={emerald.muted} />
          <Text style={[styles.emptyTitle, { color: emerald.ink }]}>{empty.title}</Text>
          <Text style={[styles.emptyBody, { color: emerald.muted }]}>{empty.body}</Text>
          {empty.action ? (
            <TouchableOpacity style={[styles.primaryButton, { backgroundColor: filled }]} onPress={empty.action.onPress}>
              <Text style={styles.primaryButtonText}>{empty.action.label}</Text>
            </TouchableOpacity>
          ) : null}
          {favorites.length === 0 && !loadError ? (
            <TouchableOpacity onPress={openSearch} style={{ marginTop: 12 }}>
              <Text style={{ color: emerald.action, fontWeight: '600' }}>{t('favorites.searchCatalogue')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.barcode}
          renderItem={renderCard}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={12}
          windowSize={9}
          testID="favs-list"
        />
      )}

      <SortDialog
        visible={sortOpen}
        draft={sortDraft}
        setDraft={setSortDraft}
        items={filtered}
        shopping={filter === 'shopping'}
        emerald={emerald}
        darkMode={!!darkMode}
        filled={filled}
        track={track}
        onCancel={() => setSortOpen(false)}
        onApply={async () => {
          await persistSort(sortDraft);
          setSortOpen(false);
        }}
        t={t}
      />

      <FavouritesFloatingDialog
        visible={manageOpen}
        title={t('favorites.manageTitle')}
        onRequestClose={() => setManageOpen(false)}
        emerald={emerald}
        darkMode={!!darkMode}
        testID="favs-manage-dialog"
      >
        <DialogRow
          icon="add-circle-outline"
          label={t('favorites.newList')}
          color={emerald.ink}
          iconColor={emerald.action}
          onPress={() => {
            setManageOpen(false);
            setListNameDraft('');
            setListEditor({ mode: 'create' });
          }}
        />
        {filter !== 'all' && filter !== 'shopping' ? (
          <DialogRow
            icon="trash-outline"
            label={t('favorites.deleteList')}
            color="#c0392b"
            iconColor="#c0392b"
            onPress={() => {
              const list = customLists.find((row) => row.id === filter);
              setManageOpen(false);
              if (list) confirmDeleteList(list.id, list.name);
            }}
          />
        ) : null}
        {favorites.length > 0 ? (
          <DialogRow
            icon="heart-dislike-outline"
            label={t('favorites.clearAll')}
            color="#c0392b"
            iconColor="#c0392b"
            onPress={confirmClearAll}
            testID="favs-clear-all"
          />
        ) : null}
      </FavouritesFloatingDialog>

      <FavouritesFloatingDialog
        visible={menu != null}
        title={
          menu?.mode === 'lists'
            ? t('favorites.manageLists')
            : menu?.mode === 'note'
              ? t('favorites.editNote')
              : menu?.item.product?.product_name || menu?.item.barcode || t('favorites.manageTitle')
        }
        onRequestClose={closeMenuSafely}
        dismissOnBackdrop={!(menu?.mode === 'note' && noteDraft.trim() !== (menu.item.note || '').trim())}
        emerald={emerald}
        darkMode={!!darkMode}
        testID="favs-item-dialog"
        footer={
          menu?.mode === 'note' ? (
            <>
              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: filled }]}
                onPress={async () => {
                  if (!menu) return;
                  const result = await setNote(menu.item.barcode, noteDraft);
                  if (!result.ok) {
                    Alert.alert(t('common.error'), t('favorites.saveFailed'));
                    return;
                  }
                  setMenu(null);
                }}
              >
                <Text style={styles.primaryButtonText}>{t('common.save', 'Save')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryButton, { borderColor: emerald.line }]} onPress={closeMenuSafely}>
                <Text style={{ color: emerald.action, fontWeight: '700' }}>{t('common.cancel')}</Text>
              </TouchableOpacity>
            </>
          ) : undefined
        }
      >
        {menu?.mode === 'actions' ? (
          <>
            <DialogRow
              icon="list-outline"
              label={t('favorites.manageLists')}
              color={emerald.ink}
              iconColor={emerald.action}
              onPress={() => setMenu({ item: menu.item, mode: 'lists' })}
            />
            <DialogRow
              icon="create-outline"
              label={t('favorites.editNote')}
              color={emerald.ink}
              iconColor={emerald.action}
              onPress={() => {
                setNoteDraft(menu.item.note);
                setMenu({ item: menu.item, mode: 'note' });
              }}
            />
            {menu.item.listIds.includes(SHOPPING_LIST_ID) ? (
              <DialogRow
                icon="cart-outline"
                label={t('favorites.removeFromShopping')}
                color={emerald.ink}
                iconColor={emerald.action}
                onPress={async () => {
                  const item = menu.item;
                  setMenu(null);
                  const result = await removeFromList(item.barcode, SHOPPING_LIST_ID);
                  if (!result.ok) Alert.alert(t('common.error'), t('favorites.saveFailed'));
                }}
              />
            ) : (
              <DialogRow
                icon="cart-outline"
                label={t('favorites.addToShopping')}
                color={emerald.ink}
                iconColor={emerald.action}
                onPress={async () => {
                  const item = menu.item;
                  setMenu(null);
                  const result = await addToList(item.barcode, SHOPPING_LIST_ID);
                  if (!result.ok) Alert.alert(t('common.error'), t('favorites.saveFailed'));
                }}
              />
            )}
            <DialogRow
              icon="trash-outline"
              label={t('favorites.removeFromFavourites')}
              color="#c0392b"
              iconColor="#c0392b"
              onPress={() => confirmRemove(menu.item)}
            />
          </>
        ) : null}

        {menu?.mode === 'lists' ? (
          <>
            <DialogRow
              icon="arrow-back-outline"
              label={t('common.back', 'Back')}
              color={emerald.action}
              iconColor={emerald.action}
              onPress={() => setMenu({ item: menu.item, mode: 'actions' })}
            />
            {[...lists].map((list) => {
              const selected = menu.item.listIds.includes(list.id);
              return (
                <DialogRow
                  key={list.id}
                  icon={selected ? 'checkmark-circle' : 'ellipse-outline'}
                  label={list.name}
                  color={emerald.ink}
                  iconColor={selected ? filled : emerald.muted}
                  onPress={async () => {
                    const result = selected
                      ? await removeFromList(menu.item.barcode, list.id)
                      : await addToList(menu.item.barcode, list.id);
                    if (!result.ok) {
                      Alert.alert(t('common.error'), t('favorites.saveFailed'));
                      return;
                    }
                    const latest = useFavoritesStore.getState().favorites.find((row) => row.barcode === menu.item.barcode);
                    if (latest) setMenu({ item: applyFavouritesOverlay(latest, overlays.get(latest.barcode)), mode: 'lists' });
                  }}
                />
              );
            })}
          </>
        ) : null}

        {menu?.mode === 'note' ? (
          <>
            <Text style={{ color: emerald.muted, marginBottom: 8 }} maxFontSizeMultiplier={1.4}>
              {t('favorites.noteDeviceOnly')}
            </Text>
            <TextInput
              value={noteDraft}
              onChangeText={setNoteDraft}
              placeholder={t('favorites.notePlaceholder')}
              placeholderTextColor={emerald.muted}
              style={[styles.noteInput, { color: emerald.ink, borderColor: emerald.line, backgroundColor: track }]}
              multiline
              maxLength={280}
              maxFontSizeMultiplier={1.4}
              testID="favs-note-input"
            />
            {menu.item.note ? (
              <TouchableOpacity
                style={{ marginTop: 12, alignItems: 'center' }}
                onPress={async () => {
                  const result = await setNote(menu.item.barcode, '');
                  if (!result.ok) {
                    Alert.alert(t('common.error'), t('favorites.saveFailed'));
                    return;
                  }
                  setMenu(null);
                }}
              >
                <Text style={{ color: '#c0392b', fontWeight: '600' }}>{t('favorites.deleteNote')}</Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : null}
      </FavouritesFloatingDialog>

      <FavouritesFloatingDialog
        visible={listEditor != null}
        title={listEditor?.mode === 'rename' ? t('favorites.renameList') : t('favorites.newList')}
        onRequestClose={closeListEditorSafely}
        dismissOnBackdrop={listNameDraft.trim().length === 0}
        emerald={emerald}
        darkMode={!!darkMode}
        testID="favs-list-editor-dialog"
        footer={
          <>
            <TouchableOpacity style={[styles.primaryButton, { backgroundColor: filled }]} onPress={() => void submitListEditor()}>
              <Text style={styles.primaryButtonText}>{t('common.save', 'Save')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secondaryButton, { borderColor: emerald.line }]} onPress={closeListEditorSafely}>
              <Text style={{ color: emerald.action, fontWeight: '700' }}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </>
        }
      >
        <TextInput
          value={listNameDraft}
          onChangeText={setListNameDraft}
          placeholder={t('favorites.listNamePlaceholder')}
          placeholderTextColor={emerald.muted}
          style={[styles.noteInput, { color: emerald.ink, borderColor: emerald.line, backgroundColor: track, minHeight: 48 }]}
          maxLength={40}
          autoFocus
          testID="favs-list-name-input"
        />
      </FavouritesFloatingDialog>
    </View>
  );
}

function SortDialog({
  visible,
  draft,
  setDraft,
  items,
  shopping,
  emerald,
  darkMode,
  filled,
  track,
  onCancel,
  onApply,
  t,
}: {
  visible: boolean;
  draft: SortDraft;
  setDraft: (next: SortDraft) => void;
  items: FavoriteItem[];
  shopping: boolean;
  emerald: ReturnType<typeof resultEmeraldTone>;
  darkMode: boolean;
  filled: string;
  track: string;
  onCancel: () => void;
  onApply: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const selectMetric = (metric: FavouritesSortMetric) => {
    setDraft({ metric, direction: defaultDirection(metric) });
  };

  const coverage = metricCoverage(items, draft.metric);
  const unavailable = isScoreOrGradeMetric(draft.metric) && coverage.available === 0 && items.length > 0;

  return (
    <FavouritesFloatingDialog
      visible={visible}
      title={t('favorites.sortDialogTitle')}
      onRequestClose={onCancel}
      emerald={emerald}
      darkMode={darkMode}
      testID="favs-sort-dialog"
      footer={
        <>
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: filled, opacity: unavailable ? 0.45 : 1 }]}
            disabled={unavailable}
            onPress={onApply}
            testID="favs-sort-apply"
          >
            <Text style={styles.primaryButtonText}>{t('favorites.applySorting')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secondaryButton, { borderColor: emerald.line }]} onPress={onCancel} testID="favs-sort-cancel">
            <Text style={{ color: emerald.action, fontWeight: '700' }}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </>
      }
    >
      <Text style={{ color: emerald.muted, marginBottom: 10, lineHeight: 18 }} maxFontSizeMultiplier={1.4}>
        {t('favorites.sortUnknownHint')}
      </Text>

      <SortSection title={t('favorites.sortDirection')} emerald={emerald}>
        <View style={styles.directionRow}>
          {directionChoices(draft.metric, t).map((choice) => {
            const selected = draft.direction === choice.direction;
            return (
              <TouchableOpacity
                key={choice.direction}
                style={[
                  styles.directionChip,
                  {
                    borderColor: selected ? filled : emerald.line,
                    backgroundColor: selected ? filled : track,
                  },
                ]}
                onPress={() => setDraft({ ...draft, direction: choice.direction })}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                testID={`favs-sort-dir-${choice.direction}`}
              >
                <Text style={{ color: selected ? '#fff' : emerald.ink, fontWeight: '700', fontSize: 13 }}>
                  {choice.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SortSection>

      <SortSection title={t('favorites.sortGroupPersonal')} emerald={emerald}>
        <SortOption
          label={t('favorites.sortRecentlySaved')}
          selected={draft.metric === 'recently_saved'}
          onPress={() => selectMetric('recently_saved')}
          emerald={emerald}
          filled={filled}
          track={track}
        />
        <SortOption
          label={t('favorites.sortDateSavedOldest')}
          selected={draft.metric === 'date_saved'}
          onPress={() => selectMetric('date_saved')}
          emerald={emerald}
          filled={filled}
          track={track}
        />
        <SortOption
          label={t('favorites.sortProductName')}
          selected={draft.metric === 'product_name'}
          onPress={() => selectMetric('product_name')}
          emerald={emerald}
          filled={filled}
          track={track}
        />
        <SortOption
          label={t('favorites.sortBrand')}
          selected={draft.metric === 'brand'}
          onPress={() => selectMetric('brand')}
          emerald={emerald}
          filled={filled}
          track={track}
        />
      </SortSection>

      <SortSection title={t('favorites.sortGroupRveel')} emerald={emerald}>
        {(
          [
            ['overall_score', t('favorites.sortOverall')],
            ['body_pillar', t('favorites.sortBody')],
            ['planet_pillar', t('favorites.sortPlanet')],
            ['claims_pillar', t('favorites.sortClaims')],
            ['transparency_pillar', t('favorites.sortTransparency')],
          ] as const
        ).map(([metric, label]) => {
          const cover = metricCoverage(items, metric);
          const disabled = cover.available === 0 && items.length > 0;
          return (
            <SortOption
              key={metric}
              label={label}
              selected={draft.metric === metric}
              disabled={disabled}
              hint={
                disabled
                  ? t('favorites.sortUnavailable')
                  : t('favorites.sortCoverage', { available: cover.available, total: cover.total })
              }
              onPress={() => selectMetric(metric)}
              emerald={emerald}
              filled={filled}
              track={track}
            />
          );
        })}
      </SortSection>

      <SortSection title={t('favorites.sortGroupProductInfo')} emerald={emerald}>
        {(
          [
            ['nutriscore', t('favorites.sortNutriscore')],
            ['nova', t('favorites.sortNova')],
            ['ecoscore', t('favorites.sortEcoscore')],
          ] as const
        ).map(([metric, label]) => {
          const cover = metricCoverage(items, metric);
          const disabled = cover.available === 0 && items.length > 0;
          return (
            <SortOption
              key={metric}
              label={label}
              selected={draft.metric === metric}
              disabled={disabled}
              hint={
                disabled
                  ? t('favorites.sortUnavailableCatalogue')
                  : t('favorites.sortCoverage', { available: cover.available, total: cover.total })
              }
              onPress={() => selectMetric(metric)}
              emerald={emerald}
              filled={filled}
              track={track}
            />
          );
        })}
      </SortSection>

      {shopping ? (
        <SortSection title={t('favorites.sortGroupShopping')} emerald={emerald}>
          <SortOption
            label={t('favorites.sortShopping')}
            selected={draft.metric === 'shopping_status'}
            onPress={() => selectMetric('shopping_status')}
            emerald={emerald}
            filled={filled}
            track={track}
          />
        </SortSection>
      ) : null}

      {unavailable ? (
        <Text style={{ color: '#c0392b', marginTop: 8, lineHeight: 18 }} maxFontSizeMultiplier={1.4}>
          {t('favorites.sortCannotApply')}
        </Text>
      ) : isScoreOrGradeMetric(draft.metric) ? (
        <Text style={{ color: emerald.muted, marginTop: 8, lineHeight: 18 }} maxFontSizeMultiplier={1.4}>
          {t('favorites.sortCoverage', { available: coverage.available, total: coverage.total })}
        </Text>
      ) : null}
    </FavouritesFloatingDialog>
  );
}

function SortSection({
  title,
  emerald,
  children,
}: {
  title: string;
  emerald: ReturnType<typeof resultEmeraldTone>;
  children: React.ReactNode;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={[styles.sectionTitle, { color: emerald.action }]} maxFontSizeMultiplier={1.3}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function SortOption({
  label,
  selected,
  onPress,
  emerald,
  filled,
  track,
  disabled,
  hint,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  emerald: ReturnType<typeof resultEmeraldTone>;
  filled: string;
  track: string;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.sortOption,
        {
          borderColor: selected ? filled : emerald.line,
          backgroundColor: selected ? track : 'transparent',
          opacity: disabled ? 0.45 : 1,
        },
      ]}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: !!disabled }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: emerald.ink, fontWeight: selected ? '700' : '500', fontSize: 15 }}>{label}</Text>
        {hint ? (
          <Text style={{ color: emerald.muted, fontSize: 12, marginTop: 2 }} maxFontSizeMultiplier={1.3}>
            {hint}
          </Text>
        ) : null}
      </View>
      {selected ? <Ionicons name="checkmark-circle" size={20} color={filled} /> : null}
    </TouchableOpacity>
  );
}

function DialogRow({
  icon,
  label,
  color,
  iconColor,
  onPress,
  testID,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  iconColor: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <TouchableOpacity style={styles.dialogRow} onPress={onPress} accessibilityRole="button" testID={testID}>
      <Ionicons name={icon} size={20} color={iconColor} />
      <Text style={{ color, fontSize: 16, fontWeight: '600', flex: 1 }}>{label}</Text>
    </TouchableOpacity>
  );
}

function Chip({
  label,
  count,
  selected,
  onPress,
  emerald,
  filled,
  testID,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
  emerald: ReturnType<typeof resultEmeraldTone>;
  filled: string;
  testID: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[
        styles.chip,
        {
          borderColor: selected ? filled : emerald.line,
          backgroundColor: selected ? filled : 'transparent',
        },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      testID={testID}
    >
      <Text style={[styles.chipText, { color: selected ? '#fff' : emerald.ink }]} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
      <Text style={[styles.chipCount, { color: selected ? 'rgba(255,255,255,0.85)' : emerald.muted }]}>{count}</Text>
    </TouchableOpacity>
  );
}

function FavouriteThumb({ uri, toneAction }: { uri: string; toneAction: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  if (failed) return <Ionicons name="cube-outline" size={26} color={toneAction} />;
  return (
    <>
      {!loaded ? <Ionicons name="cube-outline" size={26} color={toneAction} /> : null}
      <Image
        source={{ uri }}
        style={[styles.thumbImage, loaded ? styles.thumbImageLoaded : null]}
        resizeMode="contain"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
      />
    </>
  );
}

function sortMetricLabel(
  t: (key: string, opts?: Record<string, unknown>) => string,
  metric: FavouritesSortMetric,
  direction: FavouritesSortConfig['direction']
): string {
  switch (metric) {
    case 'recently_saved':
      return t('favorites.sortRecentlySaved');
    case 'date_saved':
      return t('favorites.sortDateSavedOldest');
    case 'product_name':
      return direction === 'asc' ? t('favorites.sortNameAsc') : t('favorites.sortNameDesc');
    case 'brand':
      return direction === 'asc' ? t('favorites.sortBrandAsc') : t('favorites.sortBrandDesc');
    case 'shopping_status':
      return direction === 'asc' ? t('favorites.sortShoppingUnchecked') : t('favorites.sortShoppingChecked');
    case 'overall_score':
      return direction === 'desc' ? t('favorites.sortOverallHigh') : t('favorites.sortOverallLow');
    case 'body_pillar':
      return direction === 'desc' ? t('favorites.sortBodyHigh') : t('favorites.sortBodyLow');
    case 'planet_pillar':
      return direction === 'desc' ? t('favorites.sortPlanetHigh') : t('favorites.sortPlanetLow');
    case 'claims_pillar':
      return direction === 'desc' ? t('favorites.sortClaimsHigh') : t('favorites.sortClaimsLow');
    case 'transparency_pillar':
      return direction === 'desc' ? t('favorites.sortTransparencyHigh') : t('favorites.sortTransparencyLow');
    case 'nutriscore':
      return direction === 'asc' ? t('favorites.sortNutriscoreAsc') : t('favorites.sortNutriscoreDesc');
    case 'nova':
      return direction === 'asc' ? t('favorites.sortNovaAsc') : t('favorites.sortNovaDesc');
    case 'ecoscore':
      return direction === 'asc' ? t('favorites.sortEcoscoreAsc') : t('favorites.sortEcoscoreDesc');
    default:
      return t('favorites.sortRecentlySaved');
  }
}

function directionChoices(
  metric: FavouritesSortMetric,
  t: (key: string, opts?: Record<string, unknown>) => string
): Array<{ direction: FavouritesSortConfig['direction']; label: string }> {
  switch (metric) {
    case 'recently_saved':
      return [{ direction: 'desc', label: t('favorites.dirNewest') }];
    case 'date_saved':
      return [{ direction: 'asc', label: t('favorites.dirOldest') }];
    case 'product_name':
    case 'brand':
      return [
        { direction: 'asc', label: t('favorites.dirAZ') },
        { direction: 'desc', label: t('favorites.dirZA') },
      ];
    case 'shopping_status':
      return [
        { direction: 'asc', label: t('favorites.dirUncheckedFirst') },
        { direction: 'desc', label: t('favorites.dirCheckedFirst') },
      ];
    case 'overall_score':
    case 'body_pillar':
    case 'planet_pillar':
    case 'claims_pillar':
    case 'transparency_pillar':
      return [
        { direction: 'desc', label: t('favorites.dirHighest') },
        { direction: 'asc', label: t('favorites.dirLowest') },
      ];
    case 'nutriscore':
    case 'ecoscore':
      return [
        { direction: 'asc', label: t('favorites.dirGradeAE') },
        { direction: 'desc', label: t('favorites.dirGradeEA') },
      ];
    case 'nova':
      return [
        { direction: 'asc', label: t('favorites.dirNova14') },
        { direction: 'desc', label: t('favorites.dirNova41') },
      ];
    default:
      return [{ direction: 'desc', label: t('favorites.dirNewest') }];
  }
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 8, gap: 10 },
  headerTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 2, lineHeight: 20 },
  count: { fontSize: 13, marginTop: 4, fontWeight: '600' },
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 10 },
  chips: { gap: 8, paddingVertical: 2, alignItems: 'center' },
  chip: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipNew: { borderStyle: 'dashed' },
  chipText: { fontSize: 14, fontWeight: '700' },
  chipCount: { fontSize: 12, fontWeight: '600' },
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sortButton: {
    minHeight: 36,
    maxWidth: '78%',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sortText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  listContent: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  cardMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { ...StyleSheet.absoluteFillObject, opacity: 0 },
  thumbImageLoaded: { opacity: 1 },
  cardBody: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '700' },
  brand: { fontSize: 13 },
  meta: { fontSize: 12, lineHeight: 16 },
  notePreview: { fontSize: 12, fontStyle: 'italic', marginTop: 2 },
  moreButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  emptyTitle: { fontSize: 20, fontWeight: '700', marginTop: 14, textAlign: 'center' },
  emptyBody: { fontSize: 14, marginTop: 8, textAlign: 'center', lineHeight: 20, marginBottom: 18 },
  primaryButton: {
    minHeight: 48,
    borderRadius: 24,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondaryButton: {
    minHeight: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  sectionTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4, marginBottom: 6, textTransform: 'uppercase' },
  sortOption: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  directionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  directionChip: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 96,
    textAlignVertical: 'top',
    fontSize: 16,
  },
});
