/**
 * Shared Score Highlights look-through — one modal, one internal view stack.
 *
 * Locked interaction contract (v0.4 §4.0):
 *  - tapping a pillar on the Rveel Score opens S12a for that pillar
 *  - tapping a promoted overall L1 opens that story's L2 directly, with no forced pillar detour
 *  - an L1 inside S12a opens the same L2
 *  - X always closes back to the Result
 *  - Back returns only to a frame actually visited in this journey
 *  - L2 may continue to the governed L3 destination
 *
 * No carousel, no legacy quadrant layout and no stacked modal-on-modal experience.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { resultEmeraldTone } from '../theme/resultPresentation';
import ScoreHighlightsList from './ScoreHighlightsList';
import {
  SCORE_HIGHLIGHTS_HEADING,
  buildClaimsLookThrough,
  consumerPillarLabel,
  governanceFromPublication,
  noIndividualFindingsCopy,
  selectContextualContributionPrompts,
  type FiredAdjustment,
  type ScoreHighlightL3Route,
  type ScoreHighlightPillar,
  type ScoreHighlightSelection,
  type ScoreHighlightStory,
} from '../lib/scoreHighlights';
import { CLAIMS_PACKET_ABSENCE_SUPPORTING_COPY } from '../lib/scoreHighlights/highlightContributionLinks';
import { logger } from '../utils/logger';
import type { CrossPillarPublicationSnapshot } from '../lib/rateability';

export type ClaimsAbsenceAttestationUiState = 'idle' | 'submitting' | 'failed';

/** Where the consumer entered the look-through from. */
export type ScoreHighlightsLookThroughRequest =
  | { mode: 'pillar'; pillar: ScoreHighlightPillar }
  | { mode: 'detail'; story: ScoreHighlightStory };

type Frame =
  | { kind: 'pillar'; pillar: ScoreHighlightPillar }
  | { kind: 'detail'; story: ScoreHighlightStory };

interface ScoreHighlightsLookThroughModalProps {
  visible: boolean;
  /** The entry point for this journey. Changing it starts a fresh stack. */
  request: ScoreHighlightsLookThroughRequest | null;
  selection: ScoreHighlightSelection | null;
  /** Pillar score shown in the S12a header, when known. Published scores only. */
  pillarScores?: Partial<Record<ScoreHighlightPillar, number | null>>;
  /**
   * Publication lanes decide whether a contextual prompt may explain a contribution need.
   * The fired ledger must not create that need.
   */
  publication?: CrossPillarPublicationSnapshot | null;
  /**
   * Retained so existing callers can pass the ledger. Prompt selection does not read it.
   */
  firedAdjustments?: readonly FiredAdjustment[];
  /**
   * True only once the governed User Contribution destination exists (Wave 4). While false, the
   * route-bound action fragment of every contextual prompt is wholly suppressed.
   */
  userContributionRouteLive?: boolean;
  onClose: () => void;
  /**
   * Existing contribution journeys for the open pillar. The host opens the current
   * contribution form; this modal does not score.
   */
  contributionLinks?: ReadonlyArray<{
    key: string;
    label: string;
    destination: 'nutrition' | 'ingredients' | 'origins' | 'packetClaims';
    kind?: 'add' | 'complete' | 'absence';
  }>;
  /**
   * Shown only when the links include an assessment-driven Add or complete action.
   * FM-02: pillar look-through never receives Change links; heading is null when empty.
   */
  contributionHeading?: string | null;
  onOpenContribution?: (
    destination: 'nutrition' | 'ingredients' | 'origins' | 'packetClaims',
    linkKey: string
  ) => void;
  /** FM-03R: in-place submitting / failure state for photo-free Claims absence. */
  claimsAbsenceAttestationState?: ClaimsAbsenceAttestationUiState;
  claimsAbsenceAttestationError?: string | null;
  /**
   * Host handler for governed in-app L3 destinations. External sources are opened here.
   * When omitted, in-app L3 affordances are not offered.
   */
  onOpenInAppL3?: (route: Extract<ScoreHighlightL3Route, { kind: 'in_app' }>, story: ScoreHighlightStory) => void;
  /**
   * Packet lines already shown on the Packet Claims card. Recorded wording only.
   * Not turned into Score Highlights.
   */
  packetStatements?: readonly string[];
  /** Admitted packet-absence sentence. Suppressed when a positive packet line is present. */
  packetAbsenceLine?: string | null;
}

function frameFromRequest(request: ScoreHighlightsLookThroughRequest): Frame {
  return request.mode === 'pillar'
    ? { kind: 'pillar', pillar: request.pillar }
    : { kind: 'detail', story: request.story };
}

function requestKey(request: ScoreHighlightsLookThroughRequest | null): string {
  if (!request) return '';
  return request.mode === 'pillar'
    ? `pillar:${request.pillar}`
    : `detail:${request.story.pillar}:${request.story.storyKey}`;
}

export default function ScoreHighlightsLookThroughModal({
  visible,
  request,
  selection,
  pillarScores,
  publication,
  firedAdjustments,
  userContributionRouteLive = false,
  onClose,
  contributionLinks = [],
  contributionHeading = null,
  onOpenContribution,
  claimsAbsenceAttestationState = 'idle',
  claimsAbsenceAttestationError = null,
  onOpenInAppL3,
  packetStatements = [],
  packetAbsenceLine = null,
}: ScoreHighlightsLookThroughModalProps) {
  const { darkMode } = useTheme();
  const emerald = resultEmeraldTone(!!darkMode);
  const insets = useSafeAreaInsets();
  const [stack, setStack] = useState<Frame[]>([]);

  const entryKey = requestKey(request);

  // A new entry point starts a fresh journey; Back can then only reach frames visited here.
  useEffect(() => {
    if (visible && request) {
      setStack([frameFromRequest(request)]);
    } else if (!visible) {
      setStack([]);
    }
  }, [visible, entryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = stack.length > 0 ? stack[stack.length - 1] : null;
  const canGoBack = stack.length > 1;

  const handleBack = useCallback(() => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  }, []);

  const handleSelectStory = useCallback((story: ScoreHighlightStory) => {
    setStack((prev) => [...prev, { kind: 'detail', story }]);
  }, []);

  const handleOpenL3 = useCallback(
    async (route: ScoreHighlightL3Route, story: ScoreHighlightStory) => {
      if (route.kind === 'in_app') {
        onOpenInAppL3?.(route, story);
        return;
      }
      try {
        const supported = await Linking.canOpenURL(route.url);
        if (!supported) {
          Alert.alert('Unable to open this link');
          return;
        }
        await Linking.openURL(route.url);
      } catch (error) {
        logger.warn('[ScoreHighlights] Failed to open governed L3 source', error);
        Alert.alert('Unable to open this link');
      }
    },
    [onOpenInAppL3]
  );

  const pillarStories = useMemo(() => {
    if (!current || current.kind !== 'pillar' || !selection) return [];
    return selection.byPillar[current.pillar];
  }, [current, selection]);

  // Presentation-only pillar-state context. Separate from the Highlight list by contract.
  const contextualPrompts = useMemo(() => {
    if (!current || current.kind !== 'pillar') return [];
    return selectContextualContributionPrompts(current.pillar, firedAdjustments ?? [], {
      userContributionRouteLive,
      governance: governanceFromPublication(current.pillar, publication),
    });
  }, [current, firedAdjustments, userContributionRouteLive, publication]);

  const claimsLookThrough = useMemo(() => {
    if (!current || current.kind !== 'pillar') return null;
    const claims = publication?.claims;
    return buildClaimsLookThrough({
      pillar: current.pillar,
      publicationStatus: current.pillar === 'Ethics' ? claims?.publicationStatus ?? null : null,
      publishedScore: current.pillar === 'Ethics' ? pillarScores?.Ethics ?? null : null,
      ethicsAdjustmentValues: (firedAdjustments ?? [])
        .filter((row) => row.pillar === 'Ethics')
        .map((row) => row.value),
      highlightCount: pillarStories.length,
      packetStatements: current.pillar === 'Ethics' ? packetStatements : [],
      absenceLine: current.pillar === 'Ethics' ? packetAbsenceLine : null,
      contextualPromptCount: contextualPrompts.length,
      contributionLinkCount: contributionLinks.length,
    });
  }, [
    current,
    publication,
    pillarScores,
    firedAdjustments,
    pillarStories.length,
    packetStatements,
    packetAbsenceLine,
    contextualPrompts.length,
    contributionLinks.length,
  ]);

  if (!visible || !current) return null;

  const pillarScore =
    current.kind === 'pillar' ? pillarScores?.[current.pillar] ?? null : null;
  const headerTitle = consumerPillarLabel(
    current.kind === 'pillar' ? current.pillar : current.story.pillar
  );
  const headerSubtitle =
    current.kind === 'pillar'
      ? pillarScore != null
        ? `${SCORE_HIGHLIGHTS_HEADING} · ${pillarScore}/25`
        : SCORE_HIGHLIGHTS_HEADING
      : SCORE_HIGHLIGHTS_HEADING;

  const l3Route = current.kind === 'detail' ? current.story.l3Route : undefined;
  const l3Offered = l3Route && (l3Route.kind === 'external_source' || onOpenInAppL3 != null);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: emerald.card, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[styles.header, { borderBottomColor: emerald.line }]}>
            <View style={styles.headerLeft}>
              {canGoBack ? (
                <TouchableOpacity
                  onPress={handleBack}
                  style={styles.headerButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                >
                  <Ionicons name="chevron-back" size={22} color={emerald.ink} />
                </TouchableOpacity>
              ) : (
                <View style={styles.headerButton} />
              )}
              <View style={styles.headerTitles}>
                <Text style={[styles.headerTitle, { color: emerald.ink }]} numberOfLines={2}>
                  {headerTitle}
                </Text>
                <Text style={[styles.headerSubtitle, { color: emerald.muted }]} numberOfLines={2}>
                  {headerSubtitle}
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.headerButton, styles.closeButton, { backgroundColor: emerald.chevronCircle }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={22} color={emerald.ink} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {current.kind === 'pillar' ? (
              <>
                {/*
                  Claims explains the published score and the packet lines already on the card.
                  The generic empty line remains only when a pillar has no highlight, prompt,
                  contribution action, packet line, or published score explanation.
                */}
                {claimsLookThrough?.scoreDetermination ? (
                  <View style={styles.contextPrompt}>
                    <Text style={[styles.contextPromptTitle, { color: emerald.ink }]}>
                      {claimsLookThrough.scoreHeading}
                    </Text>
                    <Text style={[styles.contextPromptBody, { color: emerald.muted }]}>
                      {claimsLookThrough.scoreDetermination}
                    </Text>
                  </View>
                ) : null}
                {claimsLookThrough && claimsLookThrough.packetStatements.length > 0 ? (
                  <View
                    style={[
                      styles.contextPrompt,
                      claimsLookThrough.scoreDetermination ? styles.sectionFollow : null,
                    ]}
                  >
                    <Text style={[styles.contextPromptTitle, { color: emerald.ink }]}>
                      {claimsLookThrough.packetHeading}
                    </Text>
                    <Text style={[styles.contextPromptBody, { color: emerald.muted }]}>
                      {claimsLookThrough.packetNote}
                    </Text>
                    <View style={styles.packetStatementList}>
                      {claimsLookThrough.packetStatements.map((statement) => (
                        <View
                          key={statement}
                          style={[
                            styles.packetStatementChip,
                            {
                              backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : emerald.chevronCircle,
                              borderColor: emerald.line,
                            },
                          ]}
                          accessibilityRole="text"
                          accessibilityLabel={statement}
                        >
                          <View
                            style={[
                              styles.packetStatementIcon,
                              { backgroundColor: darkMode ? 'rgba(142,216,196,0.18)' : '#FFFFFF' },
                            ]}
                          >
                            <Ionicons
                              name="shield-checkmark-outline"
                              size={16}
                              color={emerald.action}
                            />
                          </View>
                          <Text style={[styles.packetStatement, { color: emerald.ink }]}>
                            {statement}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
                {current.pillar === 'Ethics' &&
                publication?.claims.publicationStatus === 'rated' &&
                publication.claims.confidence ? (
                  <Text
                    style={[
                      styles.contextPromptBody,
                      styles.sectionFollow,
                      { color: emerald.muted },
                    ]}
                    accessibilityRole="text"
                    accessibilityLabel={
                      publication.claims.confidence === 'high'
                        ? 'Claims confidence High'
                        : publication.claims.confidence === 'moderate'
                          ? 'Claims confidence Moderate'
                          : 'Claims confidence Limited'
                    }
                  >
                    Claims confidence:{' '}
                    {publication.claims.confidence === 'high'
                      ? 'High'
                      : publication.claims.confidence === 'moderate'
                        ? 'Moderate'
                        : 'Limited'}
                    . This is the Claims pillar confidence, not Overall confidence.
                  </Text>
                ) : null}
                {claimsLookThrough?.absenceLine ? (
                  <Text
                    style={[
                      styles.contextPromptBody,
                      claimsLookThrough.scoreDetermination || claimsLookThrough.packetStatements.length > 0
                        ? styles.sectionFollow
                        : null,
                      { color: emerald.ink },
                    ]}
                  >
                    {claimsLookThrough.absenceLine}
                  </Text>
                ) : null}
                <ScoreHighlightsList
                  stories={pillarStories}
                  onSelectStory={handleSelectStory}
                  showHeading={false}
                  appearance="emerald"
                />
                {claimsLookThrough?.noScoreChangingHighlights ? (
                  <Text
                    style={[styles.contextPromptBody, styles.noFindings, { color: emerald.muted }]}
                    accessibilityLiveRegion="polite"
                  >
                    {claimsLookThrough.noScoreChangingHighlights}
                  </Text>
                ) : null}
                {claimsLookThrough?.showGenericEmptyFindings ? (
                  <Text
                    style={[styles.contextPromptBody, styles.noFindings, { color: emerald.muted }]}
                    accessibilityLiveRegion="polite"
                  >
                    {noIndividualFindingsCopy(current.pillar)}
                  </Text>
                ) : null}
                {contextualPrompts.length > 0 && (
                  <View style={[styles.contextArea, { borderTopColor: emerald.line }]}>
                    {contextualPrompts.map((prompt) => (
                      <View key={prompt.promptKey} style={styles.contextPrompt}>
                        <Text style={[styles.contextPromptTitle, { color: emerald.ink }]}>
                          {prompt.l1}
                        </Text>
                        <Text style={[styles.contextPromptBody, { color: emerald.muted }]}>
                          {prompt.l2}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                {contributionLinks.length > 0 ? (
                  <View style={[styles.contributeBox, { borderTopColor: emerald.line }]}>
                    {claimsAbsenceAttestationState === 'submitting' ? (
                      <View style={styles.attestationProgress} accessibilityLiveRegion="polite">
                        <ActivityIndicator color={emerald.action} />
                        <Text style={[styles.attestationProgressText, { color: emerald.ink }]}>
                          Submitting your confirmation…
                        </Text>
                      </View>
                    ) : (
                      <>
                        {contributionHeading ? (
                          <Text style={[styles.contextPromptTitle, { color: emerald.ink }]}>
                            {contributionHeading}
                          </Text>
                        ) : null}
                        {contributionLinks.map((link) => {
                          const absence = link.kind === 'absence';
                          return (
                            <View key={link.key}>
                              {absence ? (
                                <Text style={[styles.absenceSupport, { color: emerald.muted }]}>
                                  {CLAIMS_PACKET_ABSENCE_SUPPORTING_COPY}
                                </Text>
                              ) : null}
                              <TouchableOpacity
                                onPress={() => onOpenContribution?.(link.destination, link.key)}
                                style={
                                  absence
                                    ? [
                                        styles.contributeButton,
                                        styles.contributeButtonSecondary,
                                        { borderColor: emerald.action, backgroundColor: 'transparent' },
                                      ]
                                    : [styles.contributeButton, { backgroundColor: emerald.action }]
                                }
                                accessibilityRole="button"
                                accessibilityLabel={link.label}
                              >
                                <Text
                                  style={
                                    absence
                                      ? [styles.contributeButtonTextSecondary, { color: emerald.action }]
                                      : styles.contributeButtonText
                                  }
                                >
                                  {link.label}
                                </Text>
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                        {claimsAbsenceAttestationState === 'failed' && claimsAbsenceAttestationError ? (
                          <Text style={[styles.absenceSupport, { color: emerald.muted }]}>
                            {claimsAbsenceAttestationError}
                          </Text>
                        ) : null}
                      </>
                    )}
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.detail}>
                <Text style={[styles.detailTitle, { color: emerald.ink }]}>{current.story.l1}</Text>
                <Text style={[styles.detailBody, { color: emerald.muted }]}>
                  {current.story.l2}
                </Text>
                {l3Offered && l3Route && (
                  <TouchableOpacity
                    onPress={() => handleOpenL3(l3Route, current.story)}
                    style={[styles.l3Button, { borderColor: emerald.action }]}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={l3Route.label}
                  >
                    <Text style={[styles.l3ButtonText, { color: emerald.action }]}>
                      {l3Route.label}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color={emerald.action} />
                  </TouchableOpacity>
                )}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButton: {
    borderRadius: 22,
  },
  headerTitles: {
    flex: 1,
    marginLeft: 4,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  body: {
    flexGrow: 0,
  },
  bodyContent: {
    padding: 16,
  },
  contextArea: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 14,
  },
  contextPrompt: {
    gap: 4,
  },
  contextPromptTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  contextPromptBody: {
    fontSize: 14,
    lineHeight: 21,
  },
  noFindings: {
    paddingVertical: 8,
  },
  sectionFollow: {
    marginTop: 16,
  },
  packetStatementList: {
    marginTop: 8,
    gap: 8,
  },
  packetStatementChip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 10,
    gap: 10,
  },
  packetStatementIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  packetStatement: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
  },
  detail: {
    gap: 12,
  },
  detailTitle: {
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 25,
  },
  detailBody: {
    fontSize: 15,
    lineHeight: 23,
  },
  l3Button: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  l3ButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
  contributeBox: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  contributeButton: {
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  contributeButtonSecondary: {
    borderWidth: 2,
  },
  contributeButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  contributeButtonTextSecondary: {
    fontSize: 16,
    fontWeight: '700',
  },
  absenceSupport: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  attestationProgress: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  attestationProgressText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
