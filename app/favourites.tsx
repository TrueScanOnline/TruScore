import React, { useCallback, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  FlatList,
  Image,
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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
  sortFavourites,
  type FavouriteViewFilter,
  type FavouritesSort,
} from '../src/favourites/favouritesModel';

type NavigationProp = NativeStackNavigationProp<FavouritesStackParamList>;

type MenuTarget = {
  item: FavoriteItem;
  mode: 'actions' | 'lists' | 'note';
};

/**
 * Favourites 2.0 — local personal library. No bulk scoring, no remote catalogue search.
 * Cards open the current Result. Lists, notes and Shopping stay on this device.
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

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FavouriteViewFilter>('all');
  const [sort, setSort] = useState<FavouritesSort>('recent');
  const [sortOpen, setSortOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [menu, setMenu] = useState<MenuTarget | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [listNameDraft, setListNameDraft] = useState('');
  const [listEditor, setListEditor] = useState<null | { mode: 'create' } | { mode: 'rename'; listId: string }>(null);

  const customLists = useMemo(() => lists.filter((list) => list.kind === 'custom'), [lists]);
  const visible = useMemo(
    () => sortFavourites(filterFavourites(favorites, query, filter), sort),
    [favorites, query, filter, sort]
  );
  const trimmedQuery = query.trim();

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

  const renderCard = ({ item }: { item: FavoriteItem }) => {
    const name = item.product?.product_name?.trim() || t('favorites.nameUnavailable');
    const brand = (item.brand || item.product?.brands || '').trim();
    const inShopping = item.listIds.includes(SHOPPING_LIST_ID) || item.shoppingChecked;
    const showCheck = filter === 'shopping' || inShopping;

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
          <View style={[styles.thumb, { backgroundColor: emerald.chevronCircle }]}>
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
            <Text style={[styles.meta, { color: emerald.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {item.barcode}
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

  if (!favoritesLoaded) {
    return (
      <View style={[styles.container, { backgroundColor: page, paddingTop: insets.top }]}>
        <View style={styles.center}>
          <Text style={{ color: emerald.muted }}>{t('common.loading')}</Text>
        </View>
      </View>
    );
  }

  const empty = emptyCopy();
  const sortLabel =
    sort === 'recent' ? t('favorites.sortRecent') : sort === 'name' ? t('favorites.sortName') : t('favorites.sortBrand');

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
            onPress={() => setSortOpen(true)}
            style={[styles.sortButton, { borderColor: emerald.line }]}
            accessibilityRole="button"
            accessibilityLabel={t('favorites.sortA11y', { sort: sortLabel })}
            testID="favs-sort"
          >
            <Ionicons name="swap-vertical-outline" size={16} color={emerald.action} />
            <Text style={[styles.sortText, { color: emerald.action }]} maxFontSizeMultiplier={1.3}>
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

      {/* Sort sheet */}
      <Modal visible={sortOpen} transparent animationType="fade" onRequestClose={() => setSortOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSortOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: emerald.card }]}>
            {(
              [
                ['recent', t('favorites.sortRecent')],
                ['name', t('favorites.sortName')],
                ['brand', t('favorites.sortBrand')],
              ] as const
            ).map(([value, label]) => (
              <TouchableOpacity
                key={value}
                style={styles.sheetRow}
                onPress={() => {
                  setSort(value);
                  setSortOpen(false);
                }}
              >
                <Text style={{ color: emerald.ink, fontSize: 17, fontWeight: sort === value ? '700' : '500' }}>{label}</Text>
                {sort === value ? <Ionicons name="checkmark" size={20} color={emerald.action} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>

      {/* Manage sheet */}
      <Modal visible={manageOpen} transparent animationType="fade" onRequestClose={() => setManageOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setManageOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: emerald.card }]}>
            <Text style={[styles.sheetTitle, { color: emerald.ink }]}>{t('favorites.manageTitle')}</Text>
            <TouchableOpacity
              style={styles.sheetRow}
              onPress={() => {
                setManageOpen(false);
                setListNameDraft('');
                setListEditor({ mode: 'create' });
              }}
            >
              <Text style={{ color: emerald.ink, fontSize: 17 }}>{t('favorites.newList')}</Text>
            </TouchableOpacity>
            {filter !== 'all' && filter !== 'shopping' ? (
              <TouchableOpacity
                style={styles.sheetRow}
                onPress={() => {
                  const list = customLists.find((row) => row.id === filter);
                  setManageOpen(false);
                  if (list) confirmDeleteList(list.id, list.name);
                }}
              >
                <Text style={{ color: '#c0392b', fontSize: 17 }}>{t('favorites.deleteList')}</Text>
              </TouchableOpacity>
            ) : null}
            {favorites.length > 0 ? (
              <TouchableOpacity style={styles.sheetRow} onPress={confirmClearAll} testID="favs-clear-all">
                <Text style={{ color: '#c0392b', fontSize: 17 }}>{t('favorites.clearAll')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </Pressable>
      </Modal>

      {/* Item menu / lists / note */}
      <Modal visible={menu != null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setMenu(null)}>
          <View style={[styles.sheet, { backgroundColor: emerald.card }]} onStartShouldSetResponder={() => true}>
            {menu?.mode === 'actions' ? (
              <>
                <Text style={[styles.sheetTitle, { color: emerald.ink }]} numberOfLines={2}>
                  {menu.item.product?.product_name || menu.item.barcode}
                </Text>
                <TouchableOpacity style={styles.sheetRow} onPress={() => setMenu({ item: menu.item, mode: 'lists' })}>
                  <Text style={{ color: emerald.ink, fontSize: 17 }}>{t('favorites.manageLists')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.sheetRow}
                  onPress={() => {
                    setNoteDraft(menu.item.note);
                    setMenu({ item: menu.item, mode: 'note' });
                  }}
                >
                  <Text style={{ color: emerald.ink, fontSize: 17 }}>{t('favorites.editNote')}</Text>
                </TouchableOpacity>
                {menu.item.listIds.includes(SHOPPING_LIST_ID) ? (
                  <TouchableOpacity
                    style={styles.sheetRow}
                    onPress={async () => {
                      const item = menu.item;
                      setMenu(null);
                      const result = await removeFromList(item.barcode, SHOPPING_LIST_ID);
                      if (!result.ok) Alert.alert(t('common.error'), t('favorites.saveFailed'));
                    }}
                  >
                    <Text style={{ color: emerald.ink, fontSize: 17 }}>{t('favorites.removeFromShopping')}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.sheetRow}
                    onPress={async () => {
                      const item = menu.item;
                      setMenu(null);
                      const result = await addToList(item.barcode, SHOPPING_LIST_ID);
                      if (!result.ok) Alert.alert(t('common.error'), t('favorites.saveFailed'));
                    }}
                  >
                    <Text style={{ color: emerald.ink, fontSize: 17 }}>{t('favorites.addToShopping')}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.sheetRow} onPress={() => confirmRemove(menu.item)}>
                  <Text style={{ color: '#c0392b', fontSize: 17 }}>{t('favorites.removeFromFavourites')}</Text>
                </TouchableOpacity>
              </>
            ) : null}

            {menu?.mode === 'lists' ? (
              <>
                <Text style={[styles.sheetTitle, { color: emerald.ink }]}>{t('favorites.manageLists')}</Text>
                <TouchableOpacity style={styles.sheetRow} onPress={() => setMenu({ item: menu.item, mode: 'actions' })}>
                  <Text style={{ color: emerald.action }}>{t('common.back', 'Back')}</Text>
                </TouchableOpacity>
                {[...lists].map((list) => {
                  const selected = menu.item.listIds.includes(list.id);
                  return (
                    <TouchableOpacity
                      key={list.id}
                      style={styles.sheetRow}
                      onPress={async () => {
                        const result = selected
                          ? await removeFromList(menu.item.barcode, list.id)
                          : await addToList(menu.item.barcode, list.id);
                        if (!result.ok) {
                          Alert.alert(t('common.error'), t('favorites.saveFailed'));
                          return;
                        }
                        const latest = useFavoritesStore.getState().favorites.find((row) => row.barcode === menu.item.barcode);
                        if (latest) setMenu({ item: latest, mode: 'lists' });
                      }}
                    >
                      <Text style={{ color: emerald.ink, fontSize: 17, flex: 1 }}>{list.name}</Text>
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={selected ? filled : emerald.muted}
                      />
                    </TouchableOpacity>
                  );
                })}
              </>
            ) : null}

            {menu?.mode === 'note' ? (
              <>
                <Text style={[styles.sheetTitle, { color: emerald.ink }]}>{t('favorites.editNote')}</Text>
                <Text style={{ color: emerald.muted, marginBottom: 8 }}>{t('favorites.noteDeviceOnly')}</Text>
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
                <TouchableOpacity
                  style={[styles.primaryButton, { backgroundColor: filled, marginTop: 12 }]}
                  onPress={async () => {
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
          </View>
        </Pressable>
      </Modal>

      {/* Create / rename list */}
      <Modal visible={listEditor != null} transparent animationType="fade" onRequestClose={() => setListEditor(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setListEditor(null)}>
          <View style={[styles.sheet, { backgroundColor: emerald.card }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.sheetTitle, { color: emerald.ink }]}>
              {listEditor?.mode === 'rename' ? t('favorites.renameList') : t('favorites.newList')}
            </Text>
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
            <TouchableOpacity style={[styles.primaryButton, { backgroundColor: filled, marginTop: 12 }]} onPress={() => void submitListEditor()}>
              <Text style={styles.primaryButtonText}>{t('common.save', 'Save')}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </View>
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
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sortButton: {
    minHeight: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sortText: { fontSize: 14, fontWeight: '700' },
  listContent: { paddingHorizontal: 16, paddingTop: 8, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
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
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { ...StyleSheet.absoluteFillObject, opacity: 0 },
  thumbImageLoaded: { opacity: 1 },
  cardBody: { flex: 1, gap: 2 },
  name: { fontSize: 16, fontWeight: '700' },
  brand: { fontSize: 13 },
  meta: { fontSize: 12 },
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', marginBottom: 8 },
  sheetRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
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
