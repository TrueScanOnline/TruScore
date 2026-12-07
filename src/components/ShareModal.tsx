// Share Modal — SH-13 Prepare → Review & Share

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Platform,
  TextInput,
  KeyboardAvoidingView,
  ActivityIndicator,
  Share,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import Toast from 'react-native-toast-message';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { resultEmeraldTone, resultPresentation, type ResultPillarKey } from '../theme/resultPresentation';
import { publishedOverallVisualScore } from '../utils/truScorePresentation';
import { getNutritionShareBurnData } from '../utils/nutritionShareCopy';
import { buildShareUrl, formatShareLinkLabel, getShareWebOrigin, type ShareLinkSource } from '../utils/shareUrl';
import { ShareableItem } from '../features/sharing/types';
import { buildReceiverCaption } from '../features/sharing/receiverCaption';
import { ProductWithTrustScore } from '../types/product';
import { TruScoreResult } from '../lib/truscoreEngine';
import { resolveShareBreakdownForOverall, resolveShareOverallScore, shareImageScoreState } from '../utils/shareScoreSemantics';
import { consumerPillarLabel } from '../lib/scoreHighlights';
import { logger } from '../utils/logger';
import { ShareProductStoryCard, type ShareCardLayoutVariant } from './ShareProductStoryCard';
import { sharePathSummary } from './sharePathSummary';
import {
  highlightShareRows,
  nutritionShareRows,
  originShareRows,
  packetClaimsShareRows,
} from './shareCardRows';
import { shareStoryHeading } from './shareStoryHeading';
import { armShareImageGate, releaseShareImageGate, waitForShareImageGate, type ShareImageGate } from './shareImageCaptureGate';
import type { AdditiveSharePayload } from '../features/sharing/additivesShareContent';
import {
  appendShareRepresentationRecord,
  buildShareRepresentationRecord,
  formatCardCreatedOnLabel,
} from '../features/sharing/shareRepresentationRecord';
import { newShareSessionId, recordShare2Event } from '../utils/shareFunnelTelemetry';
import {
  buildPreparedSharePayload,
  buildPublicationFingerprint,
  buildPublicOgPreviewUrl,
  firstBrandLabel,
  preparedPayloadIsReady,
  publicationFingerprintMatches,
  resolveShareProductImageUrl,
  type PreparedShareMethod,
  type PreparedSharePayload,
} from '../features/sharing/preparedSharePayload';
import {
  handoffIncludesDeliveredUrl,
  imageOnlyShareAsyncOutcome,
} from '../features/sharing/shareHandoffSemantics';

const SHARE_IMAGE_TIMEOUT_MS = 4000;

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface ShareModalProps {
  visible: boolean;
  onClose: () => void;
  product: ProductWithTrustScore;
  truScore?: TruScoreResult | null;
  shareType?: ShareableItem;
  highlightEntries?: Array<{ pillar: ResultPillarKey; text: string }>;
  country?: string;
  initialCustomMessage?: string;
  publicationSettled?: boolean;
  additiveShare?: AdditiveSharePayload | null;
}

type ShareStep = 'prepare' | 'review';

export default function ShareModal({
  visible,
  onClose,
  product,
  truScore,
  shareType = 'truScore',
  highlightEntries,
  country,
  initialCustomMessage,
  publicationSettled,
  additiveShare = null,
}: ShareModalProps) {
  const { colors, darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [step, setStep] = useState<ShareStep>('prepare');
  const [shareMethod, setShareMethod] = useState<PreparedShareMethod>('image');
  const [sharing, setSharing] = useState(false);
  const [preparingReview, setPreparingReview] = useState(false);
  const [noteExpanded, setNoteExpanded] = useState(false);
  const [customMessage, setCustomMessage] = useState('');
  const [imageLayoutVariant, setImageLayoutVariant] = useState<ShareCardLayoutVariant>('default');
  const [prepared, setPrepared] = useState<PreparedSharePayload | null>(null);
  const [showFullLink, setShowFullLink] = useState(false);
  const [showFullImage, setShowFullImage] = useState(false);
  const [shareSessionId, setShareSessionId] = useState(() => newShareSessionId());
  const shareSessionIdRef = useRef(shareSessionId);
  shareSessionIdRef.current = shareSessionId;
  const cardCreatedOnLabel = useMemo(() => formatCardCreatedOnLabel(), [shareSessionId]);
  const storyCardRef = useRef<View>(null);
  const imageSettleRef = useRef<ShareImageGate | null>(null);
  const shareVisibleRef = useRef(false);
  const shareTokenRef = useRef(0);
  const [fallbackToken, setFallbackToken] = useState<number | null>(null);
  const handoffLockRef = useRef(false);

  const productImageUrl = resolveShareProductImageUrl(product);
  const imageKey = productImageUrl || '';
  const openingShare = visible && !shareVisibleRef.current;
  shareVisibleRef.current = visible;
  if (!imageSettleRef.current || openingShare || imageSettleRef.current.url !== imageKey) {
    shareTokenRef.current += 1;
    imageSettleRef.current = armShareImageGate(imageKey, shareTokenRef.current);
  }
  const settleToken = imageSettleRef.current.token;
  const imageFallback = fallbackToken === settleToken;
  const markImageSettled = (token: number, url: string) => {
    releaseShareImageGate(imageSettleRef.current, token, url);
  };
  const waitForShareImage = async () => {
    const gate = imageSettleRef.current;
    if (!gate) return;
    const outcome = await waitForShareImageGate(gate, SHARE_IMAGE_TIMEOUT_MS);
    if (outcome === 'timeout' && imageSettleRef.current === gate && !gate.settled) {
      setFallbackToken(gate.token);
      await gate.promise;
    }
    await nextPaint();
  };

  const isAdditivesContext = shareType === 'additives' || shareType === 'additive';
  const modalHeaderTitle = isAdditivesContext
    ? shareType === 'additive'
      ? t('shareModal.headerTitleDiscovery')
      : t('shareModal.headerTitleAdditives')
    : t('shareModal.headerTitle');

  useEffect(() => {
    if (!visible) return;
    setCustomMessage((initialCustomMessage ?? '').trim());
    setStep('prepare');
    setShareMethod('image');
    setImageLayoutVariant('default');
    setPrepared(null);
    setShowFullLink(false);
    setShowFullImage(false);
    setNoteExpanded(Boolean((initialCustomMessage ?? '').trim()));
    setPreparingReview(false);
    handoffLockRef.current = false;
    const sid = newShareSessionId();
    setShareSessionId(sid);
    void recordShare2Event({
      event: 'share_preview_opened',
      share_id: sid,
      barcode: product.barcode,
      share_context: shareType,
    });
  }, [visible, initialCustomMessage, product.barcode, shareType]);

  const invalidatePrepared = () => {
    setPrepared(null);
  };

  const buildActionShareUrl = (source: ShareLinkSource) =>
    buildShareUrl(product.barcode, {
      context: shareType,
      source,
      ref: shareSessionIdRef.current,
    });

  const nutritionBurnData = useMemo(
    () => (shareType === 'nutrition' ? getNutritionShareBurnData(product.nutriments) : null),
    [shareType, product.nutriments, product.barcode]
  );

  const productDisplayName = product.product_name || product.product_name_en || t('shareModal.productFallback');
  const brandLabel = firstBrandLabel(product.brands);
  const publishedScore = truScore ? publishedOverallVisualScore(truScore, { publicationSettled }) : null;
  const ratedScoreColor =
    publishedScore == null
      ? undefined
      : publishedScore >= 80
        ? colors.trust.excellent
        : publishedScore >= 60
          ? colors.trust.good
          : publishedScore >= 40
            ? colors.trust.fair
            : colors.trust.poor;
  const storyHeading = shareStoryHeading(shareType);
  const storyNote = customMessage.trim();
  const scoreState = shareImageScoreState(truScore, { publicationSettled });
  const publicationFingerprint = buildPublicationFingerprint({
    publicationSettled,
    scoreCaption: scoreState.caption,
    scoreValueText: scoreState.neutral ? null : scoreState.valueText,
  });

  const storyPillars = useMemo(() => {
    const overall = resolveShareOverallScore(truScore, { publicationSettled });
    const breakdown = resolveShareBreakdownForOverall(overall, truScore, { publicationSettled });
    if (!breakdown) return null;
    const paint = resultPresentation.emerald.pillars;
    return (['Body', 'Planet', 'Ethics', 'Open'] as const).map((key) => {
      const role = paint[key];
      return {
        label: consumerPillarLabel(key),
        value: `${breakdown[key]}/25`,
        glyph: role.glyph,
        iconColor: darkMode ? resultPresentation.emerald.discIconOnDark : role.icon,
        tileColor: darkMode ? role.dark[1] : role.light[1],
      };
    });
  }, [truScore, publicationSettled, darkMode]);

  const pathSummary = useMemo(() => {
    return sharePathSummary({
      shareType,
      product,
      country,
      scoreCaption: scoreState.caption,
      scoreValue: scoreState.neutral ? null : scoreState.valueText,
      pillars: storyPillars,
      insightLines: (truScore?.insights || []).map((item) => item.reason),
      highlightLines: (highlightEntries || []).map((entry) => entry.text),
      additiveShare,
    });
  }, [shareType, product, country, scoreState, storyPillars, highlightEntries, additiveShare, truScore?.insights]);

  const detailRows = useMemo(() => {
    if (shareType === 'highlights') return highlightShareRows(highlightEntries || [], !!darkMode);
    if (shareType === 'nutrition') return nutritionShareRows(product, !!darkMode);
    if (shareType === 'countryOfManufacture') return originShareRows(product, country);
    if (shareType === 'packetClaims') return packetClaimsShareRows(product);
    return null;
  }, [shareType, product, country, darkMode, highlightEntries]);

  const storyDetails = useMemo(() => {
    if (
      shareType === 'truScore' ||
      shareType === 'negativeTruScore' ||
      shareType === 'productInfo' ||
      shareType === 'additives' ||
      shareType === 'additive'
    ) {
      return [];
    }
    return pathSummary
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .slice(0, 12)
      .map((line) => (line.length > 180 ? `${line.slice(0, 177)}…` : line));
  }, [shareType, pathSummary]);

  const showOverallPillars =
    !isAdditivesContext &&
    (shareType === 'truScore' || shareType === 'negativeTruScore' || shareType === 'productInfo');

  const storyCardProps = {
    productName: productDisplayName,
    imageUrl: imageKey || null,
    barcode: product.barcode,
    scoreState,
    shareType,
    brandColor: resultPresentation.emerald.action.light,
    scoreColor: ratedScoreColor,
    surfaceColor: emerald.card,
    textColor: emerald.ink,
    textSecondary: emerald.muted,
    panelColor: emerald.chevronCircle,
    contextTitle: storyHeading,
    note: shareMethod === 'image' ? undefined : storyNote || undefined,
    details: detailRows ? [] : storyDetails,
    detailRows,
    linkLabel: formatShareLinkLabel(product.barcode),
    pillars: showOverallPillars ? storyPillars : null,
    settleToken,
    forcePlaceholder: imageFallback || !imageKey,
    onImageSettled: markImageSettled,
    additiveShare: isAdditivesContext ? additiveShare : null,
    lineColor: emerald.line,
    assessmentAsAtLabel: cardCreatedOnLabel,
    layoutVariant: imageLayoutVariant,
  };

  const imageFormatOptions: Array<{ id: ShareCardLayoutVariant; labelKey: string }> = [
    { id: 'default', labelKey: 'shareModal.imageFormatDefault' },
    { id: 'square', labelKey: 'shareModal.imageFormatSquare' },
    { id: 'feed_portrait', labelKey: 'shareModal.imageFormatFeed' },
    { id: 'story', labelKey: 'shareModal.imageFormatStory' },
  ];

  const recordAsShared = async (args: {
    intent: 'link' | 'image' | 'copy' | 'platform';
    platform?: string;
    has_image?: boolean;
  }) => {
    const share_id = shareSessionIdRef.current;
    const publication_status =
      publicationSettled === false ? 'checking' : publishedScore == null ? 'nr' : 'rated';
    const share_url = buildActionShareUrl(
      args.intent === 'image'
        ? 'image'
        : args.intent === 'copy'
          ? 'copy'
          : ((args.platform as ShareLinkSource | undefined) || 'native')
    );
    const record = buildShareRepresentationRecord({
      share_id,
      barcode: product.barcode,
      share_context: shareType,
      publication_status,
      published_overall_score_if_authorised: publishedScore,
      share_url,
      link_attribution_id: share_id,
      payload_kind: args.intent,
      platform_intent: args.platform || args.intent,
      image_bytes_retained: false,
      generated_asset_sha256: null,
      application_commit_sha: null,
      generated_asset_variant: args.has_image
        ? imageLayoutVariant === 'default'
          ? 'default_png'
          : imageLayoutVariant
        : null,
    });
    await appendShareRepresentationRecord(record);
    void recordShare2Event({
      event: 'share_representation_recorded',
      share_id,
      barcode: product.barcode,
      share_context: shareType,
      platform: args.platform,
      intent: args.intent,
      has_url: handoffIncludesDeliveredUrl(args.intent),
      has_image: args.has_image,
    });
  };

  const handleCopyLink = async () => {
    try {
      const share_id = shareSessionIdRef.current;
      const url = prepared?.method === 'link' ? prepared.https_url : buildActionShareUrl('copy');
      void recordShare2Event({
        event: 'share_intent_selected',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: 'copy',
      });
      await Clipboard.setStringAsync(url);
      void recordShare2Event({
        event: 'share_link_copied',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: 'copy',
        has_url: true,
      });
      await recordAsShared({ intent: 'copy' });
      Toast.show({
        type: 'success',
        text1: t('shareModal.linkCopiedTitle'),
        text2: t('shareModal.linkCopiedBody'),
      });
    } catch (e) {
      logger.error('Copy link failed', e);
      Toast.show({ type: 'error', text1: t('shareModal.copyFailed') });
    }
  };

  const handleClose = () => {
    setCustomMessage('');
    setPrepared(null);
    setStep('prepare');
    onClose();
  };

  const goBackToPrepare = () => {
    setStep('prepare');
    // Keep selections; invalidate captured asset so Review rebuilds from current choices.
    invalidatePrepared();
  };

  const handleReviewShare = async () => {
    if (preparingReview || sharing) return;
    setPreparingReview(true);
    const share_id = shareSessionIdRef.current;
    try {
      void recordShare2Event({
        event: 'share_intent_selected',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: shareMethod,
      });

      const httpsUrl = buildActionShareUrl(shareMethod === 'image' ? 'image' : 'native');
      const ogPreviewUrl = buildPublicOgPreviewUrl({
        origin: getShareWebOrigin(),
        barcode: product.barcode,
        shareContext: shareType,
      });
      const note = storyNote || null;

      if (shareMethod === 'link') {
        const caption = buildReceiverCaption({
          note: note || undefined,
          productName: productDisplayName,
          section: storyHeading,
          url: httpsUrl,
        });
        const payload = buildPreparedSharePayload({
          share_id,
          barcode: product.barcode,
          product_name: productDisplayName,
          brand: brandLabel,
          product_image_url: productImageUrl,
          share_context: shareType,
          method: 'link',
          note,
          caption,
          https_url: httpsUrl,
          layout_variant: null,
          image_uri: null,
          og_preview_url: ogPreviewUrl,
          publication_fingerprint: publicationFingerprint,
        });
        void recordShare2Event({
          event: 'share_payload_prepared',
          share_id,
          barcode: product.barcode,
          share_context: shareType,
          intent: 'link',
          has_url: true,
          has_image: false,
          caption_bytes: caption.length,
        });
        setPrepared(payload);
        setStep('review');
        return;
      }

      const ref = storyCardRef.current;
      if (!ref) {
        Toast.show({ type: 'error', text1: t('shareModal.shareImageFailed') });
        return;
      }
      await waitForShareImage();
      const uri = await captureRef(ref, { format: 'png', quality: 0.95 });
      const payload = buildPreparedSharePayload({
        share_id,
        barcode: product.barcode,
        product_name: productDisplayName,
        brand: brandLabel,
        product_image_url: productImageUrl,
        share_context: shareType,
        method: 'image',
        note,
        caption: null,
        https_url: httpsUrl,
        layout_variant: imageLayoutVariant,
        image_uri: uri,
        og_preview_url: ogPreviewUrl,
        publication_fingerprint: publicationFingerprint,
      });
      void recordShare2Event({
        event: 'share_payload_prepared',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: 'image',
        has_url: false,
        has_image: true,
      });
      setPrepared(payload);
      setStep('review');
    } catch (e) {
      logger.error('Prepare review failed', e);
      Toast.show({ type: 'error', text1: t('shareModal.reviewPrepareFailed') });
    } finally {
      setPreparingReview(false);
    }
  };

  const handleConfirmHandoff = async () => {
    if (!prepared || sharing || handoffLockRef.current) return;
    if (!publicationFingerprintMatches(prepared, publicationFingerprint)) {
      Toast.show({
        type: 'error',
        text1: t('shareModal.reviewStaleTitle'),
        text2: t('shareModal.reviewStaleBody'),
      });
      setPrepared(null);
      setStep('prepare');
      return;
    }
    if (!preparedPayloadIsReady(prepared)) {
      Toast.show({ type: 'error', text1: t('shareModal.shareImageFailed') });
      return;
    }

    handoffLockRef.current = true;
    setSharing(true);
    const share_id = prepared.share_id;
    try {
      if (prepared.method === 'link') {
        void recordShare2Event({
          event: 'share_handoff_started',
          share_id,
          barcode: product.barcode,
          share_context: shareType,
          platform: 'native',
          intent: 'link',
        });
        // Caption already contains exactly one HTTPS URL. Omit `title` (Android/Messages
        // can prepend it) and omit separate `url` to avoid duplicating the link.
        const result = await Share.share({
          message: prepared.caption!,
        });
        const outcome =
          result.action === Share.sharedAction
            ? 'shared'
            : result.action === Share.dismissedAction
              ? 'dismissed'
              : 'unknown';
        void recordShare2Event({
          event: 'share_handoff_returned',
          share_id,
          barcode: product.barcode,
          share_context: shareType,
          platform: 'native',
          intent: 'link',
          outcome,
        });
        if (result.action === Share.sharedAction) {
          await recordAsShared({ intent: 'link', platform: 'native' });
          Toast.show({ type: 'success', text1: t('shareModal.shareProductLinkOpened') });
        }
        return;
      }

      const available = await Sharing.isAvailableAsync();
      if (!available) {
        Toast.show({ type: 'error', text1: t('shareModal.shareImageUnavailable') });
        return;
      }
      void recordShare2Event({
        event: 'share_handoff_started',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: 'image',
      });
      await Sharing.shareAsync(prepared.image_uri!, {
        mimeType: 'image/png',
        dialogTitle: t('shareModal.shareImageTitle'),
      });
      // shareAsync resolves when the sheet returns — not verified delivery.
      void recordShare2Event({
        event: 'share_handoff_returned',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: 'image',
        outcome: imageOnlyShareAsyncOutcome(),
        has_url: false,
        has_image: true,
      });
      await recordAsShared({ intent: 'image', has_image: true });
      Toast.show({ type: 'success', text1: t('shareModal.shareImageReady') });
    } catch (e) {
      logger.error('Confirm handoff failed', e);
      void recordShare2Event({
        event: 'share_handoff_returned',
        share_id,
        barcode: product.barcode,
        share_context: shareType,
        intent: prepared.method,
        outcome: 'failed',
      });
      Toast.show({
        type: 'error',
        text1: t('shareModal.shareFailedTitle'),
        text2: t('shareModal.shareFailedBody'),
      });
    } finally {
      setSharing(false);
      handoffLockRef.current = false;
    }
  };

  const inputPlaceholder =
    shareType === 'nutrition' && nutritionBurnData && !nutritionBurnData.burn
      ? t('shareModal.nutritionPlaceholderNoBurn')
      : t('shareModal.messagePlaceholder');

  const footerPad = Math.max(insets.bottom, 12);

  const renderPrepare = () => (
    <>
      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <View style={[styles.productContext, { backgroundColor: emerald.card, borderColor: emerald.line }]}>
          <View style={[styles.thumbWrap, { backgroundColor: emerald.chevronCircle }]}>
            {imageKey && !imageFallback ? (
              <Image
                source={{ uri: imageKey }}
                style={styles.thumb}
                contentFit="contain"
                onError={() => setFallbackToken(settleToken)}
              />
            ) : (
              <Ionicons name="cube-outline" size={28} color={emerald.muted} />
            )}
          </View>
          <View style={styles.productMeta}>
            {brandLabel ? (
              <Text style={[styles.brandLabel, { color: emerald.muted }]} numberOfLines={1}>
                {brandLabel}
              </Text>
            ) : null}
            <Text style={[styles.productName, { color: emerald.ink }]} numberOfLines={2}>
              {productDisplayName}
            </Text>
            <Text style={[styles.sharingContext, { color: emerald.action }]}>
              {t('shareModal.sharingContext', { context: storyHeading })}
            </Text>
          </View>
        </View>

        <Text style={[styles.sectionLabel, { color: emerald.ink }]}>{t('shareModal.sharingMethodTitle')}</Text>

        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: shareMethod === 'image' }}
          accessibilityLabel={t('shareModal.methodImageTitle')}
          onPress={() => {
            setShareMethod('image');
            invalidatePrepared();
          }}
          style={[
            styles.methodCard,
            {
              borderColor: shareMethod === 'image' ? emerald.action : emerald.line,
              backgroundColor: emerald.card,
            },
          ]}
        >
          <View style={styles.methodRow}>
            <Ionicons
              name={shareMethod === 'image' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={emerald.action}
            />
            <View style={styles.methodCopy}>
              <Text style={[styles.methodTitle, { color: emerald.ink }]}>{t('shareModal.methodImageTitle')}</Text>
              <Text style={[styles.methodDesc, { color: emerald.muted }]}>{t('shareModal.methodImageDesc')}</Text>
            </View>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="radio"
          accessibilityState={{ selected: shareMethod === 'link' }}
          accessibilityLabel={t('shareModal.methodLinkTitle')}
          onPress={() => {
            setShareMethod('link');
            invalidatePrepared();
          }}
          style={[
            styles.methodCard,
            {
              borderColor: shareMethod === 'link' ? emerald.action : emerald.line,
              backgroundColor: emerald.card,
            },
          ]}
        >
          <View style={styles.methodRow}>
            <Ionicons
              name={shareMethod === 'link' ? 'radio-button-on' : 'radio-button-off'}
              size={22}
              color={emerald.action}
            />
            <View style={styles.methodCopy}>
              <Text style={[styles.methodTitle, { color: emerald.ink }]}>{t('shareModal.methodLinkTitle')}</Text>
              <Text style={[styles.methodDesc, { color: emerald.muted }]}>{t('shareModal.methodLinkDesc')}</Text>
            </View>
          </View>
        </Pressable>

        <TouchableOpacity
          onPress={() => setNoteExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: noteExpanded }}
          style={styles.noteToggle}
        >
          <Text style={[styles.sectionLabel, { color: emerald.ink, marginBottom: 0 }]}>
            {t('shareModal.addMessageOptional')}
          </Text>
          <Ionicons name={noteExpanded ? 'chevron-up' : 'chevron-down'} size={20} color={emerald.muted} />
        </TouchableOpacity>
        {noteExpanded ? (
          <View style={[styles.noteBox, { backgroundColor: emerald.card, borderColor: emerald.line }]}>
            <Text style={[styles.noteHint, { color: emerald.muted }]}>
              {shareMethod === 'image' ? t('shareModal.noteHintImage') : t('shareModal.noteHintLink')}
            </Text>
            <TextInput
              style={[
                styles.textInput,
                {
                  backgroundColor: darkMode ? '#10241F' : '#F4FBF8',
                  color: emerald.ink,
                  borderColor: emerald.line,
                },
              ]}
              placeholder={inputPlaceholder}
              placeholderTextColor={emerald.muted}
              value={customMessage}
              onChangeText={(text) => {
                setCustomMessage(text);
                invalidatePrepared();
              }}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={280}
            />
            <Text style={[styles.charCount, { color: emerald.muted }]}>{customMessage.length}/280</Text>
          </View>
        ) : null}

        {shareMethod === 'image' ? (
          <>
            <Text style={[styles.sectionLabel, { color: emerald.ink }]}>{t('shareModal.imageFormatTitle')}</Text>
            <View style={styles.presetRow}>
              {imageFormatOptions.map((opt) => {
                const selected = imageLayoutVariant === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[
                      styles.presetChip,
                      {
                        borderColor: selected ? emerald.action : emerald.line,
                        backgroundColor: selected ? resultPresentation.emerald.action.light : emerald.chevronCircle,
                      },
                    ]}
                    onPress={() => {
                      setImageLayoutVariant(opt.id);
                      invalidatePrepared();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={t(opt.labelKey)}
                  >
                    <Text style={[styles.presetChipText, { color: selected ? '#fff' : emerald.action }]} numberOfLines={1}>
                      {t(opt.labelKey)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        <TouchableOpacity
          style={styles.copySecondary}
          onPress={handleCopyLink}
          accessibilityRole="button"
          accessibilityLabel={t('shareModal.copyLink')}
        >
          <Ionicons name="copy-outline" size={18} color={emerald.action} />
          <Text style={[styles.copySecondaryText, { color: emerald.action }]}>{t('shareModal.copyLink')}</Text>
        </TouchableOpacity>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            paddingBottom: footerPad,
            backgroundColor: darkMode ? '#10241F' : '#F4FBF8',
            borderTopColor: emerald.line,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.primaryButton, { backgroundColor: resultPresentation.emerald.action.light }]}
          onPress={handleReviewShare}
          disabled={preparingReview || sharing}
          accessibilityRole="button"
          accessibilityLabel={t('shareModal.reviewShareCta')}
        >
          {preparingReview ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.primaryButtonText}>{t('shareModal.reviewShareCta')}</Text>
              <Ionicons name="chevron-forward" size={20} color="#fff" />
            </>
          )}
        </TouchableOpacity>
      </View>
    </>
  );

  const renderReview = () => {
    if (!prepared) return null;
    return (
      <>
        <ScrollView
          style={styles.content}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          {prepared.method === 'link' ? (
            <>
              <Text style={[styles.sectionLabel, { color: emerald.ink }]}>{t('shareModal.reviewOgTitle')}</Text>
              <View style={[styles.ogFrame, { backgroundColor: emerald.card, borderColor: emerald.line }]}>
                <Image
                  source={{ uri: prepared.og_preview_url }}
                  style={styles.ogImage}
                  contentFit="cover"
                  accessibilityLabel={t('shareModal.reviewOgTitle')}
                />
              </View>
              <Text style={[styles.sectionLabel, { color: emerald.ink }]}>{t('shareModal.reviewCaptionTitle')}</Text>
              <View style={[styles.reviewBlock, { backgroundColor: emerald.card, borderColor: emerald.line }]}>
                <Text style={[styles.captionText, { color: emerald.ink }]}>{prepared.caption}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowFullLink((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={t('shareModal.viewFullLink')}
                style={styles.copySecondary}
              >
                <Ionicons name={showFullLink ? 'chevron-up' : 'link-outline'} size={18} color={emerald.action} />
                <Text style={[styles.copySecondaryText, { color: emerald.action }]}>
                  {showFullLink ? t('shareModal.hideFullLink') : t('shareModal.viewFullLink')}
                </Text>
              </TouchableOpacity>
              {showFullLink ? (
                <Text selectable style={[styles.linkUrl, { color: emerald.action }]}>
                  {prepared.https_url}
                </Text>
              ) : null}
              <Text style={[styles.notice, { color: emerald.muted }]}>{t('shareModal.reviewLinkNotice')}</Text>
            </>
          ) : (
            <>
              <Text style={[styles.sectionLabel, { color: emerald.ink }]}>{t('shareModal.reviewImageTitle')}</Text>
              {prepared.image_uri ? (
                <Image
                  source={{ uri: prepared.image_uri }}
                  style={[
                    styles.reviewImage,
                    showFullImage
                      ? { aspectRatio: undefined, minHeight: 520 }
                      : prepared.layout_variant === 'story'
                        ? { aspectRatio: 9 / 16, maxHeight: 420 }
                        : prepared.layout_variant === 'feed_portrait'
                          ? { aspectRatio: 4 / 5, maxHeight: 420 }
                          : prepared.layout_variant === 'square'
                            ? { aspectRatio: 1, maxHeight: 360 }
                            : { aspectRatio: 3 / 4, maxHeight: 420 },
                  ]}
                  contentFit="contain"
                  accessibilityLabel={t('shareModal.reviewImageTitle')}
                />
              ) : null}
              <TouchableOpacity
                onPress={() => setShowFullImage((v) => !v)}
                accessibilityRole="button"
                style={styles.copySecondary}
              >
                <Ionicons name="expand-outline" size={18} color={emerald.action} />
                <Text style={[styles.copySecondaryText, { color: emerald.action }]}>
                  {showFullImage ? t('shareModal.hideFullImage') : t('shareModal.viewFullImage')}
                </Text>
              </TouchableOpacity>
              <Text style={[styles.notice, { color: emerald.muted }]}>{t('shareModal.reviewImageNotice')}</Text>
              {prepared.note ? (
                <Text style={[styles.notice, { color: emerald.muted }]}>{t('shareModal.reviewNoteNotInImage')}</Text>
              ) : null}
              <TouchableOpacity
                style={styles.copySecondary}
                onPress={handleCopyLink}
                accessibilityRole="button"
                accessibilityLabel={t('shareModal.copyLink')}
              >
                <Ionicons name="copy-outline" size={18} color={emerald.action} />
                <Text style={[styles.copySecondaryText, { color: emerald.action }]}>{t('shareModal.copyLink')}</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>

        <View
          style={[
            styles.footer,
            {
              paddingBottom: footerPad,
              backgroundColor: darkMode ? '#10241F' : '#F4FBF8',
              borderTopColor: emerald.line,
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: resultPresentation.emerald.action.light }]}
            onPress={handleConfirmHandoff}
            disabled={sharing || !preparedPayloadIsReady(prepared)}
            accessibilityRole="button"
            accessibilityLabel={t('shareModal.chooseAppShareCta')}
          >
            {sharing ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="share-outline" size={20} color="#fff" />
                <Text style={styles.primaryButtonText}>{t('shareModal.chooseAppShareCta')}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={step === 'review' ? goBackToPrepare : handleClose}
    >
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: darkMode ? '#10241F' : '#F4FBF8' }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <View
          style={[
            styles.header,
            {
              backgroundColor: emerald.card,
              borderBottomColor: emerald.line,
              paddingTop: Math.max(insets.top, 12),
            },
          ]}
        >
          {step === 'review' ? (
            <TouchableOpacity
              onPress={goBackToPrepare}
              style={[styles.headerIconBtn, { backgroundColor: emerald.chevronCircle }]}
              accessibilityRole="button"
              accessibilityLabel={t('shareModal.backToPrepare')}
            >
              <Ionicons name="arrow-back" size={22} color={emerald.ink} />
            </TouchableOpacity>
          ) : (
            <View style={styles.headerIconBtn} />
          )}
          <Text style={[styles.headerTitle, { color: emerald.ink }]} numberOfLines={1}>
            {step === 'prepare' ? modalHeaderTitle : t('shareModal.reviewHeaderTitle')}
          </Text>
          <TouchableOpacity
            onPress={handleClose}
            style={[styles.headerIconBtn, { backgroundColor: emerald.chevronCircle }]}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          >
            <Ionicons name="close" size={22} color={emerald.ink} />
          </TouchableOpacity>
        </View>

        {step === 'prepare' ? renderPrepare() : renderReview()}

        {/* Off-screen card for story image capture — always mounted for captureRef */}
        <View style={styles.offscreen} pointerEvents="none">
          <ShareProductStoryCard ref={storyCardRef} {...storyCardProps} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  offscreen: {
    position: 'absolute',
    left: -4000,
    top: 0,
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  productContext: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 18,
  },
  thumbWrap: {
    width: 64,
    height: 64,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumb: {
    width: 64,
    height: 64,
  },
  productMeta: {
    flex: 1,
    justifyContent: 'center',
  },
  brandLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  productName: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  sharingContext: {
    fontSize: 13,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  methodCard: {
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 10,
  },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  methodCopy: {
    flex: 1,
  },
  methodTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  methodDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  noteToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 8,
    minHeight: 44,
  },
  noteBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 12,
  },
  noteHint: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 8,
  },
  textInput: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    minHeight: 72,
    maxHeight: 120,
  },
  charCount: {
    fontSize: 12,
    textAlign: 'right',
    marginTop: 4,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  presetChip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  presetChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  copySecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingVertical: 8,
  },
  copySecondaryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  reviewBlock: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 14,
  },
  captionText: {
    fontSize: 14,
    lineHeight: 20,
  },
  linkUrl: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  ogFrame: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    marginBottom: 10,
  },
  ogImage: {
    width: '100%',
    aspectRatio: 1200 / 630,
  },
  reviewImage: {
    width: SCREEN_WIDTH - 32,
    alignSelf: 'center',
    borderRadius: 12,
    marginBottom: 10,
    backgroundColor: '#fff',
  },
  notice: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
  },
});
