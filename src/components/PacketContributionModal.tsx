import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useTheme } from '../theme';
import { resultEmeraldCard, resultEmeraldTone, resultPresentation } from '../theme/resultPresentation';
import { Ionicons } from '@expo/vector-icons';
import CountryPicker from './CountryPicker';
import { productOriginsEntrySentence, quotedOriginEntry } from './productOriginsEntrySentence';
import { originCountrySlots, placeFromCountrySlots, governedOriginCountryNames } from '../contribution/originCountrySelection';
import {
  activateDevicePrivateByteStore,
  addManualEvidenceUnit,
  getSession,
  handoffReviewedUnits,
  openSessionForProduct,
  runExtraction,
  upsertSession,
  abstainingExtractionProducer,
  type ExtractionProducer,
  type PacketContributionSession,
} from '../packetContribution';
import { acknowledgedUnitRevisions, listSubmissionResumeAttention, retryParkedEvidenceSubmission, reusableReviewedUnit, transmitPrevailingClosure, transmitSessionToAuthority } from '../evidenceAuthority/device';
import { acceptLocalCapture, evidenceImageStatus, readableEvidenceFileUri, resumeEvidenceImages, retryParkedEvidenceImage } from '../evidenceImage/pipeline';
import { visibleEvidenceImages } from '../evidenceImage/projection';
import { beginModalTrace, finishModalTrace } from '../evidenceAuthority/contributionTrace';
import {
  NUTRITION_FIELDS,
  type NutritionAttribute,
  type NutritionBasis,
} from '../ingredientsNutrition/nutritionSchema';
import { type ProductOriginsClaimType } from '../origins/governedFacts';
import type { OriginPercentageQualifier } from '../config/contributionPolicy';
import { capturedOriginQualifications } from '../contributions/originStructured';
import {
  contributionTransportFailureNotice,
  prepareVisibleContribution,
} from '../contribution/visibleContribution';
import { reviewedUnitSupport } from '../contribution/submissionReadiness';
import {
  ceasedOriginsRemovedFromForm,
  originRemovalClosesWithoutReplacement,
  originChangeLine,
  originRowsForJourney,
  packetRowVisible,
  PACKET_CLAIMS_UPDATE_ACTION,
  type ContributionSurfaceMode,
} from '../contribution/consumerSurface';
import { countryFlagEmoji } from '../utils/countryFlagEmoji';
import {
  PACKET_ABSENCE_CONSUMER_COPY,
  CONTRIBUTION_NOTICE_PARTIAL,
  type ContributionEntryContext,
} from '../contribution/resultContributionActions';
import {
  NUTRITION_CONTRIBUTION_BASES,
  originDraftSignature,
  originRowsToSubmit,
  retainedAfterPartialAdmission,
  type NutritionSourcePrefill,
  type OriginContributionDraft,
} from '../contribution/governedDisplayProjection';
import type { SupportCoverage } from '../packetContribution/types';
import type { SharedEvidenceSnapshot } from '../evidenceAuthority/types';
import {
  CLOSER_PHOTO_ACTION,
  CLOSER_PHOTO_BODY,
  CLOSER_PHOTO_TITLE,
  isSameCurrentProposition,
  PACKET_REVIEW_CHANGE,
  PACKET_REVIEW_PROMPT,
  PACKET_REVIEW_REMOVE,
  PACKET_REVIEW_YES,
  resolvePacketObservation,
  type PacketResolution,
} from '../certifications/resolveCertification';
import { searchDiscoveryCatalogue, type DiscoverySuggestion } from '../certifications/discoveryCatalogue';
import {
  PACKET_ADD_ANOTHER,
  PACKET_ADD_WORDING,
  PACKET_INPUT_INSTRUCTION,
  PACKET_WORDING_FIELD,
  addPendingObservation,
  certificationIdsForNames,
  certificationStatementForSelection,
  choosePacketSuggestion,
  pendingContributionLists,
  governedIdentityForDisplayedName,
  pendingFromCurrentObservations,
  removePendingObservation,
  replacePendingObservation,
  type PendingPacketObservation,
} from '../certifications/pendingPacketObservation';
import { recordUnresolvedObservation } from '../certifications/unresolvedMarkCandidates';
import CertificationMark from './CertificationMark';
import {
  CONTRIBUTION_CAPTURE_GUIDANCE,
  CONTRIBUTION_CATEGORY_ICON,
  CONTRIBUTION_CATEGORY_TITLE,
  CONTRIBUTION_DISCARD_BODY,
  CONTRIBUTION_DISCARD_KEEP,
  CONTRIBUTION_DISCARD_LEAVE,
  CONTRIBUTION_DISCARD_TITLE,
  CONTRIBUTION_FIELD_HELP,
  CONTRIBUTION_HEADER,
  CONTRIBUTION_REVIEW_GUIDANCE,
  CONTRIBUTION_STAGES,
  CONTRIBUTION_SUPPORT_LINE,
  contributionNoticePresentation,
  contributionStageIndex,
} from '../contributionUx/noticeTone';
import {
  UNKNOWN_PRODUCT_OPTIONAL_SECTIONS,
  UNKNOWN_PRODUCT_MANDATORY_SECTIONS,
  UNKNOWN_PRODUCT_SECTION_LABEL,
  buildUnknownProductDraft,
  unknownProductReadiness,
  validateUnknownProductForm,
  type UnknownProductSection,
} from '../contribution/unknownProductMode';
import { loadIntakeDraft, saveIntakeDraft } from '../productIntake/draftStore';
import { submitProductIntake } from '../productIntake/intakeClient';
import { loadReceiptCredential, saveReceiptCredential } from '../productIntake/receiptCredentialStore';
import {
  hasCelebratedProductIntake,
  markProductIntakeCelebrated,
  productIntakeSubmissionKey,
} from '../productIntake/celebration';
import {
  PRODUCT_INTAKE_MAX_PHOTO_BYTES,
  type ProductIntakeDraft,
  type ProductIntakePhoto,
  type ProductIntakeStatus,
} from '../productIntake/types';
import { createIdempotencyKey } from '../productIntake/validation';
import { createSubmissionId } from '../productIntake/submissionContext';

function mergeCurrentWordings(initial: string[] | undefined, current: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (value: string) => {
    const text = value.trim();
    if (!text) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(text);
  };
  for (const row of initial || []) push(row);
  for (const row of current) push(row);
  return out.length > 0 ? out : [''];
}

type Preview = {
  /** Same value as the session source asset id. Required by EvidenceSurfaceImage. */
  assetId: string;
  tempKey: string;
  uri: string;
  source: 'camera' | 'gallery';
  bytes: Uint8Array;
  journeyId: string;
  entryContext: string;
};

type OriginDraft = OriginContributionDraft & { intent: 'new' | 'edited' };

const EMPTY_ORIGIN: OriginDraft = {
  claimType: null,
  wording: '',
  place: '',
  ingredient: '',
  percentage: '',
  intent: 'new',
};

function textField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function safeOrigin(row: OriginDraft | null | undefined): OriginDraft {
  return {
    ...(row || EMPTY_ORIGIN),
    wording: textField(row?.wording),
    place: textField(row?.place),
    ingredient: textField(row?.ingredient),
    percentage: textField(row?.percentage),
  };
}

const QUALIFIER_LABELS: { value: OriginPercentageQualifier; label: string }[] = [
  { value: 'at_least', label: 'At least' },
  { value: 'exactly', label: 'Exactly' },
  { value: 'more_than', label: 'More than' },
  { value: 'less_than', label: 'Less than' },
];

const ORIGIN_LABELS: Record<ProductOriginsClaimType, string> = {
  grown_in: 'Grown in',
  produced_in: 'Product of',
  made_in: 'Made in',
  packed_in: 'Packed in',
  ingredient_origin: 'Ingredient from',
};

/** New entries offer these four. An existing ingredient origin stays selectable on that row. */
const ORIGIN_ENTRY_CLAIM_TYPES: ProductOriginsClaimType[] = ['grown_in', 'produced_in', 'made_in', 'packed_in'];

const JOURNEY: Record<
  ContributionEntryContext,
  {
    header: string;
    instruction: string;
    manual: string;
    review: string;
    submit: string;
    another?: string;
  }
> = {
  ingredients: {
    header: 'Ingredients',
    instruction: 'Photograph the ingredients list, or choose a photo you already took.',
    manual: 'Enter ingredients',
    review: 'Ingredients',
    submit: 'Submit ingredients',
  },
  nutrition: {
    header: 'Nutrition',
    instruction: 'Photograph the nutrition information panel, or choose a photo you already took.',
    manual: 'Enter nutrition',
    review: 'Nutrition',
    submit: 'Submit nutrition',
  },
  origins: {
    header: 'Product Origins',
    instruction: 'Photograph the origin statement on the pack, or choose a photo you already took.',
    manual: 'Enter origin statement',
    review: 'Product Origins',
    submit: 'Submit product origins',
    another: 'Add another origin statement',
  },
  packetClaims: {
    header: 'Packet Claims',
    instruction: PACKET_INPUT_INSTRUCTION,
    manual: PACKET_WORDING_FIELD,
    review: 'Packet Claims',
    submit: 'Submit packet claims',
  },
  certifications: {
    header: 'Packet Claims',
    instruction: PACKET_INPUT_INSTRUCTION,
    manual: PACKET_WORDING_FIELD,
    review: 'Packet Claims',
    submit: 'Submit packet claims',
  },
};

function packetInformationContext(context: ContributionEntryContext): boolean {
  return context === 'packetClaims' || context === 'certifications';
}

/** MVP Packet Claims add/change: structured wording only. Absence still uses a pack photo. */
function packetMvpHidesPhotoCapture(
  context: ContributionEntryContext,
  intent: string | null | undefined
): boolean {
  return packetInformationContext(context) && intent !== 'packet_absence';
}

function contributionSurface(context: ContributionEntryContext): string {
  return packetInformationContext(context) ? 'packetInformation' : context;
}

function contextForProposal(
  domain: string | undefined,
  section: 'ingredients' | 'nutrition' | undefined
): ContributionEntryContext | null {
  if (domain === 'ingredients_nutrition') return section === 'nutrition' ? 'nutrition' : 'ingredients';
  if (domain === 'origins') return 'origins';
  if (domain === 'packet_claims') return 'packetClaims';
  if (domain === 'certifications') return 'certifications';
  return null;
}

export default function PacketContributionModal({
  visible,
  barcode,
  variantKey,
  entryContext,
  surfaceMode = 'change',
  entryIntent = 'default',
  initialIngredients,
  initialNutrition,
  initialOriginContext,
  knownOffOrigin,
  initialClaims,
  initialCertifications,
  packetAbsenceAvailable = true,
  openOnForm = false,
  producer = abstainingExtractionProducer,
  onClose,
  onSharedEvidenceAdmitted,
  onSharedEvidenceFailed,
  onUnknownProductCandidateReceived,
}: {
  visible: boolean;
  barcode: string;
  variantKey?: string;
  entryContext: ContributionEntryContext;
  surfaceMode?: ContributionSurfaceMode;
  /**
   * FM-03: `packet_absence` opens the guided packet journey toward absence confirmation.
   * Opening alone never sets `packetAbsence` / admits evidence.
   * `unknown_product`: dedicated mode for unknown-barcode candidate intake (NPF 3.0).
   */
  entryIntent?: 'default' | 'packet_absence' | 'unknown_product';
  initialIngredients?: string;
  initialNutrition?: NutritionSourcePrefill;
  initialOriginContext?: OriginContributionDraft[];
  knownOffOrigin?: string | null;
  initialClaims?: string[];
  initialCertifications?: string[];
  packetAbsenceAvailable?: boolean;
  openOnForm?: boolean;
  producer?: ExtractionProducer;
  onClose: () => void;
  onSharedEvidenceAdmitted?: (snapshot: SharedEvidenceSnapshot | null, complete: boolean) => void | Promise<void>;
  onSharedEvidenceFailed?: () => void;
  /** Fired only after a durable product-intake receipt (never on local draft alone). */
  onUnknownProductCandidateReceived?: (args: {
    draft: ProductIntakeDraft;
    receiptId: string;
    status: Extract<ProductIntakeStatus, 'received' | 'under_review'>;
  }) => void | Promise<void>;
}) {
  const unknownProductMode = entryIntent === 'unknown_product';
  const { darkMode } = useTheme();
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<PacketContributionSession | null>(null);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [surfaceJourneyId, setSurfaceJourneyId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'capture' | 'entry' | 'review'>('capture');
  const [ingredientsText, setIngredientsText] = useState(initialIngredients || '');
  const [basis, setBasis] = useState<NutritionBasis | null>(null);
  const [amounts, setAmounts] = useState<Partial<Record<NutritionAttribute, string>>>({});
  const [sodiumUnit, setSodiumUnit] = useState<'mg' | 'g'>('mg');
  const [origins, setOrigins] = useState<OriginDraft[]>([EMPTY_ORIGIN]);
  const [countryBlanks, setCountryBlanks] = useState<number[]>([0]);
  const [claims, setClaims] = useState<string[]>(['']);
  const [certs, setCerts] = useState<string[]>(['']);
  const [packetQuery, setPacketQuery] = useState('');
  const [pending, setPending] = useState<PendingPacketObservation[]>([]);
  const pendingRef = useRef<PendingPacketObservation[]>([]);
  const pendingTouchedRef = useRef(false);
  const [editingPendingId, setEditingPendingId] = useState<string | null>(null);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [productName, setProductName] = useState('');
  const [productPhotos, setProductPhotos] = useState<ProductIntakePhoto[]>([]);
  const [unknownSection, setUnknownSection] = useState<UnknownProductSection>('name');
  const [intakeIdempotencyKey, setIntakeIdempotencyKey] = useState(() => createIdempotencyKey(barcode || 'unknown'));
  const [intakeSubmissionId, setIntakeSubmissionId] = useState(() => createSubmissionId());
  const packetInputRef = useRef<TextInput>(null);
  const [acceptedProposals, setAcceptedProposals] = useState<string[]>([]);
  const [editingOrigin, setEditingOrigin] = useState<number | null>(null);
  const [certScopes, setCertScopes] = useState<Record<string, { certificationScope?: string; certificationScopeSubject?: string }>>({});
  const [absence, setAbsence] = useState(false);
  const [skippedProposals, setSkippedProposals] = useState<string[]>([]);
  const [includedContexts, setIncludedContexts] = useState<ContributionEntryContext[]>([entryContext]);
  const [proposalSupport, setProposalSupport] = useState<Partial<Record<ContributionEntryContext, SupportCoverage>>>({});
  const [activeContext, setActiveContext] = useState<ContributionEntryContext>(entryContext);
  const emerald = resultEmeraldTone(!!darkMode);
  const ink = emerald.ink;
  const muted = emerald.muted;
  const action = emerald.action;
  const line = emerald.line;
  const pageBg = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const fieldBg = emerald.card;
  const filledButton = [
    styles.button,
    {
      backgroundColor: resultPresentation.emerald.action.light,
      borderRadius: 22,
      minHeight: 44,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
  ];
  const phaseCard = [resultEmeraldCard(!!darkMode), styles.phaseCard];
  const [partialNotice, setPartialNotice] = useState<string | null>(null);
  const [submissionAttention, setSubmissionAttention] = useState<{ idempotencyKey: string; interruptedAt: number }[]>([]);
  const initialIngredientsRef = useRef(initialIngredients);
  const initialNutritionRef = useRef(initialNutrition);
  const initialOriginContextRef = useRef(initialOriginContext);
  const knownOffOriginRef = useRef(knownOffOrigin);
  const initialClaimsRef = useRef(initialClaims);
  const initialCertificationsRef = useRef(initialCertifications);
  const openOnFormRef = useRef(openOnForm);
  const surfaceModeRef = useRef(surfaceMode);
  const openedOriginsRef = useRef<OriginDraft[]>([]);
  const openedOriginsSignatureRef = useRef('');
  const submittingRef = useRef(false);
  const nutritionBaselineRef = useRef<NutritionSourcePrefill>({ basis: 'per_100g', amounts: {}, sodiumUnit: 'mg' });
  initialIngredientsRef.current = initialIngredients;
  initialNutritionRef.current = initialNutrition;
  initialOriginContextRef.current = initialOriginContext;
  knownOffOriginRef.current = knownOffOrigin;
  initialClaimsRef.current = initialClaims;
  initialCertificationsRef.current = initialCertifications;
  openOnFormRef.current = openOnForm;
  surfaceModeRef.current = surfaceMode;
  const entryIntentRef = useRef(entryIntent);
  entryIntentRef.current = entryIntent;

  useEffect(() => {
    if (!visible) {
      setPreviews([]);
      setSurfaceJourneyId(null);
      return;
    }
    let cancelled = false;
    setPreviews([]);
    setSurfaceJourneyId(`journey_${barcode}_${entryContext}_${Date.now()}`);
    // FM-03 packet_absence: start on capture so a supporting pack photo can be taken.
    // Opening alone must not select or admit absence.
    const preferCaptureForAbsence = entryIntentRef.current === 'packet_absence';
    const unknownMode = entryIntentRef.current === 'unknown_product';
    setPhase(
      unknownMode
        ? 'entry'
        : preferCaptureForAbsence
          ? 'capture'
          : packetInformationContext(entryContext) || openOnFormRef.current
            ? 'entry'
            : 'capture'
    );
    setActiveContext(unknownMode ? 'ingredients' : entryContext);
    setIncludedContexts(
      unknownMode
        ? ['ingredients', 'nutrition', 'origins', 'packetClaims']
        : packetInformationContext(entryContext)
          ? ['packetClaims', 'certifications']
          : [entryContext]
    );
    setUnknownSection('name');
    setProductName('');
    setProductPhotos([]);
    setIntakeIdempotencyKey(createIdempotencyKey(barcode));
    setIntakeSubmissionId(createSubmissionId());
    setIngredientsText(initialIngredientsRef.current || '');
    const nutrition = initialNutritionRef.current;
    const mvpNutrition: NutritionSourcePrefill = {
      basis: 'per_100g',
      amounts: nutrition?.amounts ?? {},
      sodiumUnit: nutrition?.sodiumUnit ?? 'mg',
    };
    nutritionBaselineRef.current = mvpNutrition;
    setBasis('per_100g');
    setAmounts(mvpNutrition.amounts);
    setSodiumUnit(mvpNutrition.sodiumUnit);
    const governedOrigins = (initialOriginContextRef.current || []).map((row) => ({
      ...row,
      intent: 'edited' as const,
      percentageNotStated: row.percentage.trim().length === 0,
    }));
    const offPlace = knownOffOriginRef.current || '';
    const originRows: OriginDraft[] = originRowsForJourney(surfaceModeRef.current, governedOrigins, offPlace).map(
      (row) => ({ ...row, intent: row.intent === 'edited' ? 'edited' : 'new' })
    );
    if (originRows[0]?.intent === 'edited' && !originRows[0].baseline) {
      originRows[0] = { ...originRows[0], baseline: originDraftSignature(originRows[0]) };
    }
    openedOriginsRef.current =
      surfaceModeRef.current === 'change' ? originRows.filter((row) => row.claimType && row.place.trim()) : [];
    setOrigins(originRows);
    openedOriginsSignatureRef.current = JSON.stringify(originRows.map((row) => safeOrigin(row)));
    setCountryBlanks(originRows.map(() => 0));
    const claimRows = (initialClaimsRef.current || []).map((row) => row.trim()).filter((row) => row.length > 0);
    const certRows = (initialCertificationsRef.current || []).map((row) => row.trim()).filter((row) => row.length > 0);
    setClaims(claimRows.length > 0 ? claimRows : ['']);
    setCerts(certRows.length > 0 ? certRows : ['']);
    setPacketQuery('');
    pendingRef.current = [];
    pendingTouchedRef.current = false;
    setPending([]);
    setEditingPendingId(null);
    setPermissionNotice(null);
    setAcceptedProposals([]);
    setEditingOrigin(null);
    setCertScopes({});
    setAbsence(false);
    setSkippedProposals([]);
    setProposalSupport({});
    setPartialNotice(null);
    (async () => {
      if (unknownMode) {
        const existing = await loadIntakeDraft(barcode);
        const credential = await loadReceiptCredential(barcode);
        if (cancelled) return;
        if (existing) {
          setProductName(existing.productName || '');
          setIngredientsText(existing.ingredientsText || initialIngredientsRef.current || '');
          setProductPhotos(existing.photos || []);
          if (existing.idempotencyKey) setIntakeIdempotencyKey(existing.idempotencyKey);
          if (existing.submissionId) setIntakeSubmissionId(existing.submissionId);
          if (
            (credential && existing.receiptId === credential.receiptId && existing.serverStatus) ||
            (existing.receiptId && existing.receiptToken && existing.serverStatus)
          ) {
            // Already received — leave form empty of duplicate submit; parent may show preview.
            setPartialNotice('This barcode already has a submitted candidate on this device.');
          }
        } else if (credential) {
          setPartialNotice('This barcode already has a submitted candidate on this device.');
        }
        // Unknown-product submit uses candidate intake only — still open a session so
        // optional packet/origins EA controls that expect a session remain stable, but
        // the unknown-product submit path never transmits EA units.
        await activateDevicePrivateByteStore();
        const opened = await openSessionForProduct({ barcode, variantKey });
        if (!cancelled) setSession(opened);
        return;
      }
      await activateDevicePrivateByteStore();
      const opened = await openSessionForProduct({ barcode, variantKey });
      if (cancelled) return;
      setSession(opened);
      if (packetInformationContext(entryContext)) {
        if (pendingTouchedRef.current) {
          await upsertSession({ ...opened, pendingObservations: pendingRef.current });
        } else {
        const restored = (opened.pendingObservations || [])
          .filter((row) => row.literalWording.trim() || row.canonicalName)
          .map((row) => {
            if (row.productionCertificationId) return row;
            const identity = governedIdentityForDisplayedName(row.canonicalName || row.literalWording);
            if (!identity) return row;
            return {
              ...row,
              literalWording: identity.consumerName,
              canonicalName: identity.consumerName,
              productionCertificationId: identity.productionId,
            };
          });
        if (restored.length > 0) {
          pendingRef.current = restored;
          setPending(restored);
        }
        else if (surfaceModeRef.current === 'change') {
          const rows = pendingFromCurrentObservations(
            (initialClaimsRef.current || []).filter((claim) => packetRowVisible('change', claim, [])),
            (initialCertificationsRef.current || []).filter((cert) => packetRowVisible('change', cert, []))
          );
          pendingRef.current = rows;
          setPending(rows);
        }
        }
        const photos: Preview[] = [];
        for (const asset of opened.sourceAssets || []) {
          const uri = await readableEvidenceFileUri(asset.privateKey);
          if (!uri || cancelled) continue;
          photos.push({
            assetId: asset.assetId,
            tempKey: asset.assetId,
            uri,
            source: asset.source,
            bytes: new Uint8Array(),
            journeyId: `journey_${barcode}_${entryContext}_restored`,
            entryContext: 'packetInformation',
          });
        }
        if (!cancelled && photos.length > 0) setPreviews(photos);
      }
    })().catch(() => {
      if (!cancelled) setSession(null);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, barcode, variantKey, entryContext, surfaceMode, entryIntent]);

  useEffect(() => {
    if (!visible || !session || busy) return undefined;
    void resumeEvidenceImages();
    const refreshAttention = () => {
      void listSubmissionResumeAttention().then((rows) => {
        setSubmissionAttention(rows.filter((row) => row.sessionId === session.sessionId));
      });
    };
    refreshAttention();
    const timer = setInterval(() => {
      void getSession(session.sessionId).then((next) => {
        if (next) setSession(next);
      });
      refreshAttention();
    }, 1000);
    return () => clearInterval(timer);
  }, [visible, session?.sessionId, busy]);

  const displayedPreviews = useMemo(
    () =>
      visibleEvidenceImages(
        previews,
        surfaceJourneyId ? { journeyId: surfaceJourneyId, entryContext: contributionSurface(activeContext) } : null
      ),
    [previews, surfaceJourneyId, activeContext]
  );
  const targeted = useMemo(
    () =>
      (session?.sourceAssets || []).filter((asset) =>
        displayedPreviews.some((preview) => preview.tempKey === asset.assetId)
      ),
    [session, displayedPreviews]
  );
  const hidePacketPhotos = packetMvpHidesPhotoCapture(activeContext, entryIntent);
  const showReadPhotos = !hidePacketPhotos && producer.kind !== 'abstaining' && targeted.length > 0;
  const packetDraftLists = packetInformationContext(activeContext) || unknownProductMode
    ? pendingContributionLists(pending)
    : null;
  const unknownSnapshotClaims = packetDraftLists
    ? packetDraftLists.claims
    : claims.map((row) => textField(row));
  const unknownSnapshotCerts = packetDraftLists
    ? packetDraftLists.certifications
    : certs.map((row) => textField(row));
  const unknownReadiness = unknownProductMode
    ? unknownProductReadiness({
        barcode,
        productName,
        ingredientsText: textField(ingredientsText),
        nutrition: {
          basis: basis || 'per_100g',
          amounts: Object.fromEntries(
            Object.entries(amounts).map(([key, value]) => [key, textField(value)])
          ) as typeof amounts,
          sodiumUnit,
        },
        origins: origins.map((row) => safeOrigin(row)),
        claims: unknownSnapshotClaims,
        certifications: unknownSnapshotCerts,
        photos: productPhotos,
        idempotencyKey: intakeIdempotencyKey,
      })
    : null;
  const primaryActionLabel = unknownProductMode
    ? 'Submit product information'
    : packetInformationContext(activeContext) && surfaceMode === 'change'
      ? PACKET_CLAIMS_UPDATE_ACTION
      : JOURNEY[activeContext].submit;

  const selectUnknownSection = (section: UnknownProductSection) => {
    setUnknownSection(section);
    if (section === 'nutrition') setActiveContext('nutrition');
    else if (section === 'ingredients') setActiveContext('ingredients');
    else if (section === 'origins') setActiveContext('origins');
    else if (section === 'packetClaims') setActiveContext('packetClaims');
    if (phase === 'capture') setPhase('entry');
  };

  const acceptUnknownProductPhoto = async (asset: ImagePicker.ImagePickerAsset) => {
    const base64 = asset.base64;
    if (!base64) return;
    const mimeType =
      asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';
    const byteLength = Math.floor((base64.length * 3) / 4);
    if (byteLength > PRODUCT_INTAKE_MAX_PHOTO_BYTES) {
      Alert.alert('Photo too large', 'Choose a smaller image and try again.');
      return;
    }
    const photo: ProductIntakePhoto = {
      kind: 'front_of_pack',
      localUri: asset.uri,
      mimeType,
      byteLength,
      base64,
    };
    setProductPhotos([photo]);
  };

  const captureUnknownProductCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice('Camera access is off. Allow camera access in Settings, or choose a gallery photo.');
      return;
    }
    setPermissionNotice(null);
    const shot = await ImagePicker.launchCameraAsync({ quality: 0.7, exif: false, base64: true });
    if (shot.canceled || !shot.assets[0]?.base64) return;
    await acceptUnknownProductPhoto(shot.assets[0]);
  };

  const captureUnknownProductGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice('Photo library access is off. Allow photo access in Settings, or use the camera.');
      return;
    }
    setPermissionNotice(null);
    const picked = await ImagePicker.launchImageLibraryAsync({
      quality: 0.7,
      exif: false,
      base64: true,
      allowsMultipleSelection: false,
    });
    if (picked.canceled || !picked.assets[0]?.base64) return;
    await acceptUnknownProductPhoto(picked.assets[0]);
  };

  const unknownFormSnapshot = () => ({
    barcode,
    productName,
    ingredientsText: textField(ingredientsText),
    nutrition: {
      basis: (basis || 'per_100g') as NutritionBasis,
      amounts: Object.fromEntries(
        Object.entries(amounts).map(([key, value]) => [key, textField(value)])
      ) as typeof amounts,
      sodiumUnit,
    },
    origins: origins.map((row) => safeOrigin(row)),
    claims: unknownSnapshotClaims,
    certifications: unknownSnapshotCerts,
    photos: productPhotos,
    idempotencyKey: intakeIdempotencyKey,
    submissionId: intakeSubmissionId,
  });

  const persistUnknownDraft = async () => {
    const snapshot = unknownFormSnapshot();
    const local = buildUnknownProductDraft(snapshot);
    await saveIntakeDraft(local);
    return validateUnknownProductForm(snapshot);
  };

  const submitUnknownProductCandidate = async () => {
    const validated = await persistUnknownDraft();
    if (!validated.ok) {
      setPartialNotice(validated.reason);
      setPhase('entry');
      return;
    }
    const result = await submitProductIntake(validated.payload);
    if (!result.ok) {
      setPartialNotice(result.message);
      setPhase('review');
      return;
    }
    const draft = buildUnknownProductDraft(unknownFormSnapshot());
    // Capability secret goes to SecureStore only — not AsyncStorage / product caches / logs.
    const persisted = await saveReceiptCredential({
      barcode: result.barcode,
      receiptId: result.receiptId,
      receiptToken: result.receiptToken,
    });
    if (!persisted.ok) {
      console.warn('[PacketContributionModal] SecureStore receipt persist failed:', persisted.reason);
    }
    const received: ProductIntakeDraft = {
      ...draft,
      receiptId: result.receiptId,
      receiptToken: undefined,
      serverStatus: result.status,
      serverLifecycleStatus: result.lifecycleStatus,
      updatedAt: Date.now(),
    };
    await saveIntakeDraft(received);
    const key = productIntakeSubmissionKey({ barcode: result.barcode, receiptId: result.receiptId });
    const already = await hasCelebratedProductIntake(key);
    if (!already) await markProductIntakeCelebrated(key);
    await onUnknownProductCandidateReceived?.({
      draft: received,
      receiptId: result.receiptId,
      status: result.status,
    });
    onClose();
  };
  const packetSuggestions = useMemo(() => searchDiscoveryCatalogue(packetQuery), [packetQuery]);
  const proposals = useMemo(() => {
    if (producer.kind === 'abstaining' || !session) return [];
    const currentWordings = [...(initialClaimsRef.current || []), ...(initialCertificationsRef.current || [])];
    return session.extractionRuns.flatMap((run) =>
      run.observations.flatMap((observation) => {
        if (skippedProposals.includes(observation.observationId) || acceptedProposals.includes(observation.observationId)) {
          return [];
        }
        const context = contextForProposal(observation.proposedDomain, observation.proposedSection);
        const packetObservation =
          packetInformationContext(entryContext) &&
          (context == null || context === 'packetClaims' || context === 'certifications');
        if (packetObservation) {
          const resolution = resolvePacketObservation({
            observedWording: observation.text,
            visualMark: observation.visualMark,
            ambiguity: observation.ambiguity,
            proposedCertificationId: observation.proposedCertificationId,
            proposedFamilyName: observation.proposedFamilyName,
            scopeClass: observation.scopeClass,
            scopeSubject: observation.scopeSubject,
          });
          if (resolution.kind === 'wording' && !resolution.observedWording.trim()) return [];
          if (
            (resolution.kind === 'certification' || resolution.kind === 'wording') &&
            isSameCurrentProposition(resolution, currentWordings)
          ) {
            return [];
          }
          return [
            {
              id: observation.observationId,
              text: observation.text,
              support: observation.support,
              context: (context || 'packetClaims') as ContributionEntryContext,
              resolution,
              scopeClass: observation.scopeClass,
              scopeSubject: observation.scopeSubject,
            },
          ];
        }
        if (context == null || includedContexts.includes(context)) return [];
        return [
          {
            id: observation.observationId,
            text: observation.text,
            support: observation.support,
            context,
            resolution: undefined as PacketResolution | undefined,
            scopeClass: undefined as string | undefined,
            scopeSubject: undefined as string | undefined,
          },
        ];
      })
    );
  }, [producer.kind, session, includedContexts, skippedProposals, acceptedProposals, entryContext]);

  const acceptPhoto = async (uri: string, source: 'camera' | 'gallery', width: number, height: number) => {
    if (!surfaceJourneyId) return;
    const accepted = await acceptLocalCapture({
      sessionId: session!.sessionId,
      uri,
      source,
      width,
      height,
    });
    const latest = await getSession(session!.sessionId);
    if (latest) setSession(latest);
    setPreviews((current) => [
      ...current,
      {
        assetId: accepted.assetId,
        tempKey: accepted.assetId,
        uri: accepted.fileUri,
        source,
        bytes: new Uint8Array(),
        journeyId: surfaceJourneyId,
        entryContext: contributionSurface(activeContext),
      },
    ]);
  };

  const captureCamera = async () => {
    if (!session) return;
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice('Camera access is off. You can type the wording from the pack, or allow camera access in your phone settings.');
      return;
    }
    setPermissionNotice(null);
    const shot = await ImagePicker.launchCameraAsync({ quality: 1, exif: false });
    if (shot.canceled || !shot.assets[0]) return;
    const asset = shot.assets[0];
    setBusy(true);
    try {
      await acceptPhoto(asset.uri, 'camera', asset.width || 0, asset.height || 0);
    } finally {
      setBusy(false);
    }
  };

  const captureGallery = async () => {
    if (!session) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice('Photo library access is off. You can type the wording from the pack, or allow photo access in your phone settings.');
      return;
    }
    setPermissionNotice(null);
    const picked = await ImagePicker.launchImageLibraryAsync({
      quality: 1,
      allowsMultipleSelection: true,
      exif: false,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    setBusy(true);
    try {
      for (const asset of picked.assets) {
        await acceptPhoto(asset.uri, 'gallery', asset.width || 0, asset.height || 0);
      }
    } finally {
      setBusy(false);
    }
  };

  const retake = async (preview: Preview) => {
    if (!session) return;
    const latest = await getSession(session.sessionId);
    if (!latest) return;
    const next = await upsertSession({
      ...latest,
      sourceAssets: latest.sourceAssets.filter((item) => item.assetId !== preview.tempKey),
      units: latest.units.filter((unit) => unit.support.sourceAssetId !== preview.tempKey),
    });
    setSession(next);
    setPreviews((current) => current.filter((item) => item.tempKey !== preview.tempKey));
  };

  const readPhotos = async () => {
    if (!session || producer.kind === 'abstaining') return;
    setBusy(true);
    try {
      const extracted = await runExtraction({ sessionId: session.sessionId, producer });
      setSession(extracted.session);
    } finally {
      setBusy(false);
    }
  };

  const acceptProposal = (proposal: {
    id: string;
    text: string;
    support: SupportCoverage;
    context: ContributionEntryContext;
  }) => {
    const next = packetInformationContext(proposal.context)
      ? (['packetClaims', 'certifications'] as ContributionEntryContext[])
      : [proposal.context];
    setIncludedContexts((rows) => [...new Set([...rows, ...next])]);
    setProposalSupport((current) => ({ ...current, [proposal.context]: proposal.support }));
    if (proposal.context === 'ingredients') {
      setIngredientsText((current) => current.trim() || proposal.text);
    } else if (proposal.context === 'packetClaims') {
      setClaims((rows) => (rows.length === 1 && !rows[0].trim() ? [proposal.text] : [...rows, proposal.text]));
    } else if (proposal.context === 'certifications') {
      setCerts((rows) => (rows.length === 1 && !rows[0].trim() ? [proposal.text] : [...rows, proposal.text]));
    } else if (proposal.context === 'origins') {
      setOrigins((rows) => {
        const empty = rows.length === 1 && !rows[0].wording.trim() && !rows[0].place.trim();
        const drafted = { ...EMPTY_ORIGIN, wording: proposal.text };
        return empty ? [drafted] : [...rows, drafted];
      });
    }
    setActiveContext(proposal.context);
    setPhase('review');
  };

  const rememberCertificationScope = (
    statement: string,
    scope: { certificationScope?: string; certificationScopeSubject?: string } | undefined
  ) => {
    if (!scope?.certificationScope || scope.certificationScope === 'unresolved') return;
    setCertScopes((current) => ({ ...current, [statement]: scope }));
  };

  const acceptPacketResolution = (proposalId: string, resolution: PacketResolution, support: SupportCoverage) => {
    if (resolution.kind === 'closer_photo' || resolution.kind === 'shortlist') return;
    setAcceptedProposals((rows) => (rows.includes(proposalId) ? rows : [...rows, proposalId]));
    setProposalSupport((current) => ({ ...current, packetClaims: support, certifications: support }));
    setIncludedContexts((rows) => [...new Set([...rows, 'packetClaims' as const, 'certifications' as const])]);
    setAbsence(false);
    if (resolution.kind === 'certification') {
      const statement = resolution.observedWording.trim() || resolution.displayName;
      setCerts((rows) => {
        const filled = rows.map((row) => row.trim()).filter((row) => row.length > 0);
        return filled.includes(statement) ? filled : [...filled, statement];
      });
      rememberCertificationScope(statement, {
        certificationScope: resolution.scopeClass,
        certificationScopeSubject: resolution.scopeSubject,
      });
      return;
    }
    setClaims((rows) => {
      const filled = rows.map((row) => row.trim()).filter((row) => row.length > 0);
      return filled.includes(resolution.observedWording) ? filled : [...filled, resolution.observedWording];
    });
  };

  const rememberPending = async (rows: PendingPacketObservation[]) => {
    pendingRef.current = rows;
    pendingTouchedRef.current = true;
    setPending(rows);
    if (!session) return;
    const latest = await getSession(session.sessionId);
    if (!latest) return;
    await upsertSession({ ...latest, pendingObservations: rows });
  };

  const noteProposalAccepted = (proposalId?: string) => {
    if (!proposalId) return;
    setAcceptedProposals((rows) => (rows.includes(proposalId) ? rows : [...rows, proposalId]));
  };

  const applyReplacement = (localId: string, next: Omit<PendingPacketObservation, 'localId'>) => {
    const replaced = replacePendingObservation(pending, localId, next);
    if (!replaced.replaced) return;
    setEditingPendingId(null);
    setPacketQuery('');
    setAbsence(false);
    setPartialNotice(null);
    void rememberPending(replaced.rows);
  };

  const addLiteralWording = (
    wording: string,
    source: PendingPacketObservation['source'] = 'manual',
    proposalId?: string
  ) => {
    if (editingPendingId && source === 'manual') {
      if (!wording.trim()) return;
      applyReplacement(editingPendingId, { literalWording: wording, source: 'manual' });
      return;
    }
    const next = addPendingObservation(pending, { literalWording: wording, source });
    if (!next.added) {
      setPartialNotice('That’s already in the list.');
      return;
    }
    noteProposalAccepted(proposalId);
    setAbsence(false);
    setPacketQuery('');
    setPartialNotice(null);
    void rememberPending(next.rows);
  };

  const addSelectedCertification = (
    productionId: string,
    canonicalName: string,
    literal: string,
    source: PendingPacketObservation['source'] = 'manual',
    proposalId?: string
  ) => {
    if (!productionId) return;
    const next = addPendingObservation(pending, {
      literalWording: literal.trim() || canonicalName,
      source,
      productionCertificationId: productionId,
      canonicalName,
    });
    if (!next.added) {
      setPartialNotice('That’s already in the list.');
      return;
    }
    noteProposalAccepted(proposalId);
    setAbsence(false);
    setPacketQuery('');
    setPartialNotice(null);
    void rememberPending(next.rows);
  };

  const chooseSuggestion = (hit: DiscoverySuggestion) => {
    if (editingPendingId && hit.selectable && hit.productionId && hit.consumerName.trim()) {
      applyReplacement(editingPendingId, {
        literalWording: hit.consumerName.trim(),
        source: 'manual',
        productionCertificationId: hit.productionId,
        canonicalName: hit.consumerName.trim(),
      });
      return;
    }
    const next = choosePacketSuggestion(pending, hit, packetQuery);
    setPacketQuery(next.fieldText);
    if (!next.added) {
      setPartialNotice('That’s already in the list.');
      return;
    }
    setAbsence(false);
    setPartialNotice(null);
    void rememberPending(next.rows);
  };

  const supportFor = (context?: ContributionEntryContext) => {
    if (context && proposalSupport[context]) return proposalSupport[context];
    const asset = targeted[0];
    if (asset) return { coverage: 'whole_image' as const, sourceAssetId: asset.assetId };
    return { coverage: 'whole_image' as const, sourceAssetId: 'manual-text-only' };
  };

  const markReviewed = async (unitId: string) => {
    const latest = await getSession(session!.sessionId);
    if (!latest) return;
    await upsertSession({
      ...latest,
      units: latest.units.map((unit) =>
        unit.unitId === unitId ? { ...unit, status: 'reviewed' as const, reviewAction: 'manual_entry' as const } : unit
      ),
    });
  };

  const submit = async () => {
    if (unknownProductMode) {
      setBusy(true);
      try {
        await submitUnknownProductCandidate();
      } catch (error) {
        const reason = error instanceof Error ? error.message : null;
        setPartialNotice(
          reason
            ? `Submission could not be completed. Your entries were kept. (${reason})`
            : 'Submission could not be completed. Your entries were kept.'
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!session) {
      setPartialNotice('This form is still opening. Submit again in a moment.');
      return;
    }
    const trace = beginModalTrace(Platform.OS);
    trace.mark('submit_tap');
    setBusy(true);
    try {
      trace.mark('local_handoff_begin');
      const created: string[] = [];
      const observations: { unitId: string; label: string; kind: 'ingredients' | 'nutrition' | 'origin' | 'claim' | 'cert' | 'absence'; index: number }[] = [];
      const contexts = includedContexts;
      const packetDraft = packetInformationContext(entryContext) ? pendingContributionLists(pending) : null;
      const keepCurrent = surfaceModeRef.current === 'add';
      const representedClaims = packetDraft
        ? keepCurrent
          ? mergeCurrentWordings(initialClaimsRef.current, packetDraft.claims)
          : packetDraft.claims
        : claims.map((row) => textField(row));
      const representedCerts = packetDraft
        ? keepCurrent
          ? mergeCurrentWordings(initialCertificationsRef.current, packetDraft.certifications)
          : packetDraft.certifications
        : certs.map((row) => textField(row));
      const certificationIdByStatement = {
        ...certificationIdsForNames(initialCertificationsRef.current || []),
        ...(packetDraft?.productionByStatement || {}),
      };
      const originRowsNow = origins.map((row) => safeOrigin(row));
      const openedOriginsNow = openedOriginsRef.current.map((row) => safeOrigin(row));
      const removedOriginKeys = ceasedOriginsRemovedFromForm(openedOriginsNow, originRowsNow);
      const decision = prepareVisibleContribution({
        contexts,
        ingredientsText: textField(ingredientsText),
        initialIngredients: textField(initialIngredientsRef.current),
        nutrition: {
          basis: basis || nutritionBaselineRef.current.basis,
          amounts: Object.fromEntries(
            Object.entries(amounts).map(([key, value]) => [key, textField(value)])
          ) as typeof amounts,
          sodiumUnit,
        },
        nutritionBaseline: {
          ...nutritionBaselineRef.current,
          amounts: Object.fromEntries(
            Object.entries(nutritionBaselineRef.current.amounts || {}).map(([key, value]) => [key, textField(value)])
          ) as typeof amounts,
        },
        origins: originRowsNow,
        claims: representedClaims.map((row) => textField(row)),
        initialClaims: (initialClaimsRef.current || []).map((row) => textField(row)),
        certifications: representedCerts.map((row) => textField(row)),
        initialCertifications: (initialCertificationsRef.current || []).map((row) => textField(row)),
        certificationIdByStatement,
        pendingPacketWording: packetDraft ? '' : textField(packetQuery),
        catalogueName: undefined,
        absence,
        hasPhotoForAbsence: targeted.length > 0,
      });
      if (decision.status !== 'ready') {
        if (
          decision.status === 'incomplete' &&
          originRemovalClosesWithoutReplacement(decision.messages, removedOriginKeys, contexts)
        ) {
          const closed = await transmitPrevailingClosure(barcode, removedOriginKeys, trace);
          trace.mark('local_handoff_end', closed.admitted ? 'ok' : 'none');
          if (!closed.admitted) {
            setPartialNotice(contributionTransportFailureNotice());
            onSharedEvidenceFailed?.();
            return;
          }
          await onSharedEvidenceAdmitted?.(closed.snapshot, true);
          trace.mark('modal_close');
          onClose();
          return;
        }
        trace.mark('local_handoff_end', 'none');
        setPartialNotice(decision.status === 'incomplete' ? decision.messages.join('\n') : decision.message);
        return;
      }
      const ceased = [...new Set([...decision.ceasedSubjectKeys, ...removedOriginKeys])];
      if (decision.ingredientsText) {
        const text = decision.ingredientsText;
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'ingredients_nutrition',
          section: 'ingredients',
          statement: text,
          support: supportFor('ingredients'),
        });
        created.push(unit.unitId);
        observations.push({ unitId: unit.unitId, label: text, kind: 'ingredients', index: 0 });
      }
      if (decision.nutritionAmounts.length > 0 && decision.nutritionBasis) {
        const stated = decision.nutritionAmounts;
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'ingredients_nutrition',
          section: 'nutrition',
          statement: 'Nutrition facts',
          nutritionBasis: decision.nutritionBasis,
          nutritionAmounts: stated,
          support: supportFor('nutrition'),
        });
        created.push(unit.unitId);
        observations.push({
          unitId: unit.unitId,
          label: stated.map((amount) => `${amount.attribute} ${amount.value} ${amount.unit}`).join(', '),
          kind: 'nutrition',
          index: 0,
        });
      }
      for (let index = 0; index < decision.origins.length; index += 1) {
        const row = decision.origins[index];
        const places = governedOriginCountryNames(row.place);
        const wording = textField(row.wording).trim();
        if (places.length === 0) continue;
        const percentageText = textField(row.percentage);
        const percentage = Number(percentageText);
        const statedPercentage = !row.percentageNotStated && Number.isFinite(percentage) && percentageText.trim();
        const qualifications = capturedOriginQualifications({
          local: row.local === true,
          imported: row.imported === true,
          multiple: false,
        });
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'origins',
          statement: wording,
          originClaimType: row.claimType,
          originCountry: places[0],
          originCountries: places.length > 1 ? places : undefined,
          ingredientSubject: row.claimType === 'ingredient_origin' ? row.ingredient.trim() : undefined,
          originPercentage: statedPercentage ? percentage : undefined,
          originPercentageQualifier: statedPercentage ? row.qualifier : undefined,
          originQualification: qualifications.originQualification,
          originQualifications: qualifications.originQualifications,
          percentageNotStated: row.percentageNotStated === true && !statedPercentage,
          support: supportFor('origins'),
        });
        created.push(unit.unitId);
        observations.push({
          unitId: unit.unitId,
          label: wording || `${ORIGIN_LABELS[row.claimType]} ${places[0]}`,
          kind: 'origin',
          index,
        });
      }
      if (decision.absence && targeted[0]) {
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'packet_claims',
          statement: '',
          packetAbsenceAffirmation: true,
          support: { coverage: 'whole_image', sourceAssetId: targeted[0].assetId },
        });
        created.push(unit.unitId);
        observations.push({ unitId: unit.unitId, label: PACKET_ABSENCE_CONSUMER_COPY, kind: 'absence', index: 0 });
      }
      const openSession = await getSession(session.sessionId);
      const acknowledged = await acknowledgedUnitRevisions();
      const reuseReviewed = (domain: 'packet_claims' | 'certifications', statement: string) =>
        openSession ? reusableReviewedUnit(openSession.units, acknowledged, domain, statement) : undefined;
      for (const text of decision.claims) {
        const existing = reuseReviewed('packet_claims', text);
        if (existing) {
          created.push(existing.unitId);
          observations.push({ unitId: existing.unitId, label: text, kind: 'claim', index: 0 });
          continue;
        }
        recordUnresolvedObservation(text);
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'packet_claims',
          statement: text,
          support: supportFor('packetClaims'),
        });
        created.push(unit.unitId);
        observations.push({ unitId: unit.unitId, label: text, kind: 'claim', index: 0 });
      }
      for (const text of decision.certifications) {
        const scope = certScopes[text];
        const literal = packetDraft?.literalsByStatement[text];
        const productionId = packetDraft?.productionByStatement[text];
        const existing = reuseReviewed('certifications', text);
        if (existing) {
          created.push(existing.unitId);
          observations.push({ unitId: existing.unitId, label: text, kind: 'cert', index: 0 });
          continue;
        }
        const unit = await addManualEvidenceUnit({
          sessionId: session.sessionId,
          domain: 'certifications',
          statement: text,
          support: supportFor('certifications'),
          ...(literal && literal !== text ? { packetLiteral: literal } : {}),
          ...(productionId ? { productionCertificationId: productionId } : {}),
          ...(scope?.certificationScope ? { certificationScope: scope.certificationScope } : {}),
          ...(scope?.certificationScopeSubject ? { certificationScopeSubject: scope.certificationScopeSubject } : {}),
        });
        created.push(unit.unitId);
        observations.push({ unitId: unit.unitId, label: text, kind: 'cert', index: 0 });
      }
      if (created.length === 0) {
        trace.mark('local_handoff_end', 'none');
        if (ceased.length === 0) {
          setPartialNotice(contributionTransportFailureNotice());
          onSharedEvidenceFailed?.();
          return;
        }
        const closed = await transmitPrevailingClosure(barcode, ceased, trace);
        if (!closed.admitted) {
          setPartialNotice(contributionTransportFailureNotice());
          onSharedEvidenceFailed?.();
          return;
        }
        await onSharedEvidenceAdmitted?.(closed.snapshot, true);
        trace.mark('modal_close');
        onClose();
        return;
      }
      const latest = await getSession(session.sessionId);
      if (latest) {
        await upsertSession({
          ...latest,
          units: latest.units.map((unit) => {
            if (!created.includes(unit.unitId)) return unit;
            const support = reviewedUnitSupport({
              unitId: unit.unitId,
              packetAbsence: unit.packetAbsenceAffirmation === true,
              photos: targeted.map((asset) => ({
                assetId: asset.assetId,
                imagePhase: asset.imagePhase,
                remoteAssetId: asset.remoteAssetId,
              })),
            });
            return {
              ...unit,
              support: { coverage: 'whole_image' as const, sourceAssetId: support.sourceAssetId },
              ...(support.companionSourceAssetIds
                ? { companionSourceAssetIds: support.companionSourceAssetIds }
                : { companionSourceAssetIds: undefined }),
            };
          }),
        });
      }
      for (const unitId of created) await markReviewed(unitId);
      const handed = await handoffReviewedUnits({
        sessionId: session.sessionId,
        persistRemote: false,
      });
      const submitted = handed.filter((item) => item.outcome === 'submitted');
      trace.mark('local_handoff_end', submitted.length > 0 ? 'ok' : 'none');
      if (submitted.length === 0) {
        setPartialNotice(contributionTransportFailureNotice());
        onSharedEvidenceFailed?.();
        return;
      }
      const transmitted = await transmitSessionToAuthority(session.sessionId, trace, ceased, created);
      if (transmitted.pendingImage) {
        const parked = targeted.some((asset) => asset.imagePhase === 'parked_after_interrupted_resume');
        setPartialNotice(parked ? 'This photo needs attention.' : 'Preparing photo…');
        if (parked) setPhase('capture');
        return;
      }
      if (!transmitted.admitted) {
        setPartialNotice(contributionTransportFailureNotice(transmitted.failureReason));
        onSharedEvidenceFailed?.();
        return;
      }
      setPreviews([]);
      const retained = retainedAfterPartialAdmission(observations, transmitted.admittedUnitIds);
      await onSharedEvidenceAdmitted?.(transmitted.snapshot, retained.complete);
      if (retained.complete) {
        if (session) {
          const latest = await getSession(session.sessionId);
          if (latest) await upsertSession({ ...latest, pendingObservations: [] });
        }
        trace.mark('modal_close');
        onClose();
        return;
      }
      const held = await getSession(session.sessionId);
      if (held) {
        const refusedIds = new Set(retained.refused.map((row) => row.unitId));
        await upsertSession({
          ...held,
          units: held.units.map((unit) => (refusedIds.has(unit.unitId) ? { ...unit, status: 'open' as const } : unit)),
        });
      }
      const admittedKinds = new Set(retained.admitted.map((row) => row.kind));
      if (admittedKinds.has('ingredients')) setIngredientsText('');
      if (admittedKinds.has('nutrition')) {
        setAmounts({});
        setBasis(null);
      }
      if (admittedKinds.has('absence')) setAbsence(false);
      const admittedClaims = new Set(retained.admitted.filter((row) => row.kind === 'claim').map((row) => row.index));
      const admittedCerts = new Set(retained.admitted.filter((row) => row.kind === 'cert').map((row) => row.index));
      const admittedOrigins = new Set(retained.admitted.filter((row) => row.kind === 'origin').map((row) => row.index));
      if (packetInformationContext(entryContext)) {
        const admittedClaimLabels = new Set(retained.admitted.filter((row) => row.kind === 'claim').map((row) => row.label));
        const admittedCertLabels = new Set(retained.admitted.filter((row) => row.kind === 'cert').map((row) => row.label));
        const remaining = pending.filter((row) => {
          if (row.productionCertificationId) {
            const statement = certificationStatementForSelection(row.productionCertificationId, row.literalWording, row.canonicalName);
            return !admittedCertLabels.has(statement);
          }
          return !admittedClaimLabels.has(row.literalWording.trim());
        });
        void rememberPending(remaining);
        if (admittedClaimLabels.has(packetQuery.trim())) setPacketQuery('');
      }
      if (admittedClaims.size > 0) setClaims((rows) => rows.map((row, index) => (admittedClaims.has(index) ? '' : row)));
      if (admittedCerts.size > 0) setCerts((rows) => rows.map((row, index) => (admittedCerts.has(index) ? '' : row)));
      if (admittedOrigins.size > 0) {
        setOrigins((rows) => {
          const remaining = originRowsToSubmit(rows).filter((_, index) => !admittedOrigins.has(index));
          const next =
            remaining.length > 0
              ? remaining.map((row) => ({ ...row, intent: row.intent || 'edited' }))
              : [EMPTY_ORIGIN];
          setCountryBlanks(next.map(() => 0));
          return next;
        });
      }
      setPartialNotice(
        `${CONTRIBUTION_NOTICE_PARTIAL} Not added: ${retained.refused.map((row) => row.label).join('; ')}`
      );
      setPhase('review');
    } catch (error) {
      trace.noteError(error);
      trace.mark('submit_failed', 'failed');
      const reason = error instanceof Error ? error.message : null;
      setPartialNotice(contributionTransportFailureNotice(reason));
      onSharedEvidenceFailed?.();
    } finally {
      trace.flush('modal_finally');
      finishModalTrace();
      setBusy(false);
    }
  };

  const needsAttention = (session?.sourceAssets || []).filter((asset) => asset.imagePhase === 'parked_after_interrupted_resume');

  const retryPhoto = async (assetId: string) => {
    if (!session) return;
    setBusy(true);
    try {
      await retryParkedEvidenceImage(session.sessionId, assetId);
      const latest = await getSession(session.sessionId);
      if (latest) setSession(latest);
    } finally {
      setBusy(false);
    }
  };

  const retrySubmission = async (idempotencyKey: string) => {
    setBusy(true);
    try {
      await retryParkedEvidenceSubmission(idempotencyKey);
      if (session) {
        const rows = await listSubmissionResumeAttention();
        setSubmissionAttention(rows.filter((row) => row.sessionId === session.sessionId));
      }
    } finally {
      setBusy(false);
    }
  };

  const journey = JOURNEY[activeContext];
  const categoryTitle = CONTRIBUTION_CATEGORY_TITLE[activeContext];
  const stageIndex = contributionStageIndex(phase, busy);

  const handleSubmit = async () => {
    if (submittingRef.current || busy) return;
    submittingRef.current = true;
    try {
      await submit();
    } finally {
      submittingRef.current = false;
    }
  };

  const formDirty = () =>
    (unknownProductMode &&
      (productName.trim().length > 0 ||
        productPhotos.length > 0 ||
        textField(ingredientsText).length > 0 ||
        Object.values(amounts).some((value) => textField(value).length > 0))) ||
    previews.length > 0 ||
    pendingTouchedRef.current ||
    packetQuery.trim().length > 0 ||
    absence ||
    textField(ingredientsText) !== textField(initialIngredientsRef.current) ||
    JSON.stringify(amounts) !== JSON.stringify(nutritionBaselineRef.current.amounts || {}) ||
    JSON.stringify(origins.map((row) => safeOrigin(row))) !== openedOriginsSignatureRef.current;

  const requestClose = () => {
    if (busy || submittingRef.current) return;
    if (!formDirty()) {
      onClose();
      return;
    }
    Alert.alert(
      CONTRIBUTION_DISCARD_TITLE,
      CONTRIBUTION_DISCARD_BODY,
      [
        { text: CONTRIBUTION_DISCARD_KEEP, style: 'cancel' },
        { text: CONTRIBUTION_DISCARD_LEAVE, style: 'destructive', onPress: onClose },
      ],
      { cancelable: true }
    );
  };

  const fieldHelp =
    activeContext === 'ingredients'
      ? CONTRIBUTION_FIELD_HELP.ingredients
      : activeContext === 'nutrition'
        ? CONTRIBUTION_FIELD_HELP.nutrition
        : activeContext === 'origins'
          ? CONTRIBUTION_FIELD_HELP.origins
          : CONTRIBUTION_FIELD_HELP.packet;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={requestClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: pageBg }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <ScrollView
        style={[styles.page, { backgroundColor: pageBg }]}
        contentContainerStyle={[
          styles.content,
          { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        nestedScrollEnabled
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.header, { color: ink }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>
              {CONTRIBUTION_HEADER}
            </Text>
            <Text style={[styles.supportLine, { color: muted }]} maxFontSizeMultiplier={1.8}>
              {CONTRIBUTION_SUPPORT_LINE}
            </Text>
          </View>
          <TouchableOpacity
            onPress={requestClose}
            disabled={busy}
            style={[styles.closeControl, { backgroundColor: emerald.chevronCircle, opacity: busy ? 0.5 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Close"
            accessibilityState={{ disabled: busy }}
            testID="contribution-close"
          >
            <Text style={{ color: ink, fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
        <View
          style={[styles.categoryChip, { borderColor: action, backgroundColor: fieldBg }]}
          accessibilityLabel={
            unknownProductMode
              ? `Add this product, barcode ${barcode}`
              : `${surfaceMode === 'change' ? 'Change' : 'Add'} ${categoryTitle}, barcode ${barcode}`
          }
          testID="contribution-category"
        >
          <View style={[styles.categoryIcon, { backgroundColor: emerald.chevronCircle }]}>
            <Ionicons
              name={unknownProductMode ? 'add-circle-outline' : CONTRIBUTION_CATEGORY_ICON[activeContext]}
              size={22}
              color={action}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.categoryTitle, { color: ink }]} maxFontSizeMultiplier={1.6}>
              {unknownProductMode ? 'Add this product' : categoryTitle}
            </Text>
            <Text style={{ color: muted, fontSize: 13, marginTop: 2 }} maxFontSizeMultiplier={1.6}>
              {unknownProductMode ? 'Unknown product' : surfaceMode === 'change' ? 'Change' : 'Add'} · barcode{' '}
              {barcode}
            </Text>
          </View>
        </View>
        {unknownProductMode ? (
          <View style={styles.unknownSectionNav} testID="unknown-product-section-nav">
            <Text style={[styles.fieldHelp, { color: muted }]}>
              Required: name, photo, nutrition, ingredients. Origins and packet claims are optional.
            </Text>
            <View style={styles.row}>
              {[...UNKNOWN_PRODUCT_MANDATORY_SECTIONS, ...UNKNOWN_PRODUCT_OPTIONAL_SECTIONS].map((section) => {
                const selected = unknownSection === section;
                const mandatory = (UNKNOWN_PRODUCT_MANDATORY_SECTIONS as readonly string[]).includes(section);
                const ready =
                  section === 'name'
                    ? unknownReadiness?.name
                    : section === 'photo'
                      ? unknownReadiness?.photo
                      : section === 'nutrition'
                        ? unknownReadiness?.nutrition
                        : section === 'ingredients'
                          ? unknownReadiness?.ingredients
                          : true;
                return (
                  <TouchableOpacity
                    key={section}
                    onPress={() => selectUnknownSection(section)}
                    style={[
                      styles.unknownSectionChip,
                      {
                        borderColor: selected ? action : line,
                        backgroundColor: selected ? emerald.chevronCircle : fieldBg,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    testID={`unknown-product-section-${section}`}
                  >
                    <Text style={{ color: ink, fontWeight: selected ? '700' : '500', fontSize: 13 }}>
                      {UNKNOWN_PRODUCT_SECTION_LABEL[section]}
                      {mandatory ? (ready ? ' ✓' : ' *') : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}
        <View
          style={styles.stepper}
          accessibilityRole="progressbar"
          accessibilityLabel={`Step ${stageIndex + 1} of ${CONTRIBUTION_STAGES.length}: ${CONTRIBUTION_STAGES[stageIndex]}`}
          testID="contribution-stepper"
        >
          {CONTRIBUTION_STAGES.map((stage, index) => {
            const current = index === stageIndex;
            const done = index < stageIndex;
            return (
              <View key={stage} style={styles.stepperItem}>
                <View
                  style={[
                    styles.stepperBar,
                    { backgroundColor: current || done ? action : line },
                  ]}
                />
                <Text
                  style={[styles.stepperText, { color: current ? ink : muted, fontWeight: current ? '700' : '500' }]}
                  maxFontSizeMultiplier={1.4}
                  numberOfLines={2}
                >
                  {stage}
                </Text>
              </View>
            );
          })}
        </View>
        {phase === 'capture' && !unknownProductMode ? (
          <View style={phaseCard}>
            <Text style={[styles.body, { color: ink }]}>{journey.instruction}</Text>
            <View style={[styles.guidance, { borderColor: line }]} testID="contribution-capture-guidance">
              <Ionicons name="camera-outline" size={18} color={action} />
              <Text style={[styles.guidanceText, { color: muted }]}>{CONTRIBUTION_CAPTURE_GUIDANCE}</Text>
            </View>
            {entryIntent === 'packet_absence' ? (
              <View style={[styles.notice, { backgroundColor: emerald.chevronCircle }]}>
                <Text style={{ color: ink, fontWeight: '600' }}>Confirming no relevant claims or certifications</Text>
                <Text style={{ color: muted, marginTop: 6 }}>
                  Photograph the packet surface that would show claims or certifications. You will review and confirm
                  the absence before anything is submitted.
                </Text>
              </View>
            ) : null}
            <View style={styles.row}>
              <TouchableOpacity onPress={captureCamera} style={filledButton} accessibilityRole="button">
                <Text style={styles.buttonText}>Camera</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={captureGallery} style={filledButton} accessibilityRole="button">
                <Text style={styles.buttonText}>Gallery</Text>
              </TouchableOpacity>
            </View>
            {targeted.filter((asset) => asset.imagePhase !== 'parked_after_interrupted_resume' && evidenceImageStatus(asset)).map((asset) => (
              <Text key={asset.assetId} style={{ color: ink }}>
                {evidenceImageStatus(asset)}
              </Text>
            ))}
            {needsAttention.map((asset) => (
              <View key={`attention-${asset.assetId}`}>
                <Text style={{ color: ink }}>
                  {evidenceImageStatus(asset)}
                </Text>
                <TouchableOpacity onPress={() => void retryPhoto(asset.assetId)} style={filledButton} accessibilityRole="button">
                  <Text style={styles.buttonText}>Retry photo</Text>
                </TouchableOpacity>
              </View>
            ))}
            {submissionAttention.map((item) => (
              <View key={item.idempotencyKey}>
                <Text style={{ color: ink }}>This send needs attention.</Text>
                <TouchableOpacity onPress={() => void retrySubmission(item.idempotencyKey)} style={filledButton} accessibilityRole="button">
                  <Text style={styles.buttonText}>Retry send</Text>
                </TouchableOpacity>
              </View>
            ))}
            {displayedPreviews.map((preview) => (
              <View key={preview.tempKey} style={styles.previewRow}>
                <Image source={{ uri: preview.uri }} style={styles.thumb} />
                <TouchableOpacity onPress={() => retake(preview)}>
                  <Text style={{ color: action }}>Retake</Text>
                </TouchableOpacity>
              </View>
            ))}
            {showReadPhotos ? (
              <TouchableOpacity onPress={readPhotos} style={filledButton}>
                <Text style={styles.buttonText}>Read photos</Text>
              </TouchableOpacity>
            ) : null}
            {proposals.length > 0 ? (
              <View>
                {proposals.some((proposal) => !proposal.resolution) ? (
                  <Text style={[styles.body, { color: ink }]}>Also found on this photo</Text>
                ) : null}
                {proposals.map((proposal) =>
                  proposal.resolution?.kind === 'closer_photo' ? (
                    <View key={proposal.id}>
                      <Text style={{ color: ink }}>{CLOSER_PHOTO_TITLE}</Text>
                      <Text style={{ color: ink }}>{CLOSER_PHOTO_BODY}</Text>
                      <TouchableOpacity onPress={captureCamera} accessibilityRole="button">
                        <Text style={{ color: action }}>{CLOSER_PHOTO_ACTION}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : proposal.resolution?.kind === 'shortlist' ? (
                    <View key={proposal.id}>
                      <Text style={{ color: ink }}>{PACKET_REVIEW_PROMPT}</Text>
                      {proposal.resolution.options.map((option) => (
                        <TouchableOpacity
                          key={option.displayName}
                          onPress={() =>
                            acceptPacketResolution(
                              proposal.id,
                              resolvePacketObservation({
                                observedWording: option.displayName,
                                selectedCertificationId: option.certificationId,
                                scopeClass: proposal.scopeClass,
                                scopeSubject: proposal.scopeSubject,
                              }),
                              proposal.support
                            )
                          }
                        >
                          <Text style={{ color: action }}>{option.displayName}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : proposal.resolution ? (
                    <View key={proposal.id}>
                      <Text style={{ color: ink }}>
                        {proposal.resolution.kind === 'certification' ? proposal.resolution.displayName : proposal.text}
                      </Text>
                      <Text style={{ color: ink }}>{PACKET_REVIEW_PROMPT}</Text>
                      <View style={styles.row}>
                        <TouchableOpacity
                          onPress={() => acceptPacketResolution(proposal.id, proposal.resolution as PacketResolution, proposal.support)}
                          accessibilityRole="button"
                        >
                          <Text style={{ color: action }}>{PACKET_REVIEW_YES}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            setAcceptedProposals((rows) => (rows.includes(proposal.id) ? rows : [...rows, proposal.id]));
                            setPacketQuery(proposal.text);
                            setPhase('entry');
                          }}
                          accessibilityRole="button"
                        >
                          <Text style={{ color: action }}>{PACKET_REVIEW_CHANGE}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View key={proposal.id} style={styles.row}>
                      <Text style={{ color: ink }}>{proposal.text}</Text>
                      <TouchableOpacity onPress={() => acceptProposal(proposal)}>
                        <Text style={{ color: action }}>Review</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => setSkippedProposals((rows) => [...rows, proposal.id])}>
                        <Text style={{ color: action }}>Skip</Text>
                      </TouchableOpacity>
                    </View>
                  )
                )}
              </View>
            ) : null}
            <TouchableOpacity
              onPress={() => setPhase('entry')}
              style={filledButton}
            >
              <Text style={styles.buttonText}>{journey.manual}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {phase === 'entry' || phase === 'review' ? (
          <View style={phaseCard}>
            {phase === 'review'
              ? displayedPreviews.map((preview) => (
                  <View key={preview.tempKey} style={styles.previewRow}>
                    <Image source={{ uri: preview.uri }} style={styles.thumb} />
                    <TouchableOpacity onPress={() => retake(preview)}>
                      <Text style={{ color: action }}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ))
              : null}
            <TouchableOpacity
              onPress={() => {
                if (unknownProductMode) {
                  if (phase === 'review') {
                    setPhase('entry');
                    return;
                  }
                  return;
                }
                if (phase === 'review' && activeContext !== entryContext) {
                  setActiveContext(entryContext);
                  setPhase('entry');
                  return;
                }
                setPhase(phase === 'review' ? 'entry' : 'capture');
              }}
              style={styles.closeControl}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Text style={{ color: action, fontWeight: '700' }}>Back</Text>
            </TouchableOpacity>
            {phase === 'review' ? (
              <View style={[styles.guidance, { borderColor: action }]} testID="contribution-review-guidance">
                <Ionicons name="checkmark-done-outline" size={18} color={action} />
                <Text style={[styles.guidanceText, { color: ink, fontWeight: '600' }]}>{CONTRIBUTION_REVIEW_GUIDANCE}</Text>
              </View>
            ) : (
              <Text style={[styles.fieldHelp, { color: muted }]} testID="contribution-field-help">
                {unknownProductMode && (unknownSection === 'name' || unknownSection === 'photo')
                  ? unknownSection === 'name'
                    ? 'Enter the product name exactly as it appears on the pack.'
                    : 'Take or choose a clear photo that identifies the product.'
                  : fieldHelp}
              </Text>
            )}
            {unknownProductMode && phase === 'review' ? (
              <View style={{ gap: 10 }} testID="unknown-product-review-summary">
                <Text style={[styles.fieldLabel, { color: ink }]}>Product name</Text>
                <Text style={{ color: ink }}>{productName.trim() || '—'}</Text>
                <Text style={[styles.fieldLabel, { color: ink }]}>Barcode</Text>
                <Text style={{ color: ink }}>{barcode}</Text>
                {productPhotos[0]?.localUri ? (
                  <Image
                    source={{ uri: productPhotos[0].localUri }}
                    style={styles.thumb}
                    accessibilityLabel="Product photo"
                  />
                ) : null}
                <Text style={[styles.fieldLabel, { color: ink }]}>Ingredients</Text>
                <Text style={{ color: ink }}>{textField(ingredientsText) || '—'}</Text>
                <Text style={[styles.fieldLabel, { color: ink }]}>Nutrition</Text>
                <Text style={{ color: ink }}>
                  {Object.entries(amounts)
                    .filter(([, value]) => textField(value))
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(', ') || '—'}
                </Text>
                <Text style={{ color: muted }}>
                  Origins:{' '}
                  {origins
                    .filter((row) => row.claimType && row.place.trim())
                    .map((row) => `${ORIGIN_LABELS[row.claimType!]} ${row.place.trim()}`)
                    .join('; ') || 'not provided (optional)'}
                </Text>
                <Text style={{ color: muted }}>
                  Packet claims:{' '}
                  {unknownSnapshotClaims.concat(unknownSnapshotCerts).filter(Boolean).join('; ') ||
                    'not provided (optional)'}
                </Text>
              </View>
            ) : null}
            {unknownProductMode && phase !== 'review' && unknownSection === 'name' ? (
              <View style={{ gap: 6 }} testID="unknown-product-name">
                <Text style={[styles.fieldLabel, { color: ink }]}>Product name</Text>
                <TextInput
                  value={productName}
                  onChangeText={setProductName}
                  placeholder="e.g. Organic Strawberry Jam"
                  placeholderTextColor={muted}
                  accessibilityLabel="Product name"
                  style={[styles.input, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                />
                <Text style={{ color: muted, fontSize: 13 }}>Barcode {barcode} (from scan)</Text>
              </View>
            ) : null}
            {unknownProductMode && phase !== 'review' && unknownSection === 'photo' ? (
              <View style={{ gap: 10 }} testID="unknown-product-photo">
                <View style={styles.row}>
                  <TouchableOpacity
                    onPress={() => void captureUnknownProductCamera()}
                    style={filledButton}
                    accessibilityRole="button"
                    accessibilityLabel="Camera"
                  >
                    <Text style={styles.buttonText}>Camera</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void captureUnknownProductGallery()}
                    style={filledButton}
                    accessibilityRole="button"
                    accessibilityLabel="Gallery"
                  >
                    <Text style={styles.buttonText}>Gallery</Text>
                  </TouchableOpacity>
                </View>
                {permissionNotice ? <Text style={{ color: ink }}>{permissionNotice}</Text> : null}
                {productPhotos.map((photo) => (
                  <View key={photo.localUri} style={styles.previewRow}>
                    <Image source={{ uri: photo.localUri }} style={styles.thumb} accessibilityLabel="Product photo" />
                    <TouchableOpacity onPress={() => setProductPhotos([])} accessibilityRole="button">
                      <Text style={{ color: action }}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}
            {(!unknownProductMode || (phase !== 'review' && unknownSection === 'ingredients')) &&
            activeContext === 'ingredients' ? (
              <View style={{ gap: 6 }} testID="unknown-product-ingredients">
                <Text style={[styles.fieldLabel, { color: ink }]} nativeID="contribution-ingredients-label">
                  Ingredients list
                </Text>
                <TextInput
                  value={ingredientsText}
                  onChangeText={setIngredientsText}
                  multiline
                  placeholder="e.g. Wheat flour, water, salt"
                  placeholderTextColor={muted}
                  accessibilityLabel="Ingredients list"
                  accessibilityHint={CONTRIBUTION_FIELD_HELP.ingredients}
                  accessibilityLabelledBy="contribution-ingredients-label"
                  textAlignVertical="top"
                  style={[styles.input, styles.multilineInput, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                />
                <TouchableOpacity onPress={() => setIngredientsText('')}>
                  <Text style={{ color: action }}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {(!unknownProductMode || (phase !== 'review' && unknownSection === 'nutrition')) &&
            activeContext === 'nutrition' ? (
              <View style={styles.nutritionList} testID="unknown-product-nutrition">
                <Text style={styles.nutritionBasis}>{NUTRITION_CONTRIBUTION_BASES[0].label}</Text>
                {NUTRITION_FIELDS.map((field) => {
                  const unit = field.attribute === 'sodium' ? sodiumUnit : field.acceptedUnits[0];
                  return (
                  <View key={field.attribute} style={styles.nutritionField}>
                    <View style={styles.nutritionHeading}>
                      <Text style={[styles.nutritionHeadingText, { color: ink }]}>
                        {field.packetConcept} ({unit})
                      </Text>
                      {field.attribute === 'sodium' ? (
                        <View style={styles.row}>
                          <TouchableOpacity
                            onPress={() => {
                              setSodiumUnit('mg');
                              setAmounts((current) => {
                                if (sodiumUnit !== 'g') return current;
                                const grams = Number(current.sodium);
                                if (!Number.isFinite(grams)) return current;
                                return { ...current, sodium: String(grams * 1000) };
                              });
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Sodium in mg"
                          >
                            <Text style={{ color: sodiumUnit === 'mg' ? action : muted, fontWeight: '700' }}>mg</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => {
                              setSodiumUnit('g');
                              setAmounts((current) => {
                                if (sodiumUnit !== 'mg') return current;
                                const milligrams = Number(current.sodium);
                                if (!Number.isFinite(milligrams)) return current;
                                return { ...current, sodium: String(milligrams / 1000) };
                              });
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Sodium in g"
                          >
                            <Text style={{ color: sodiumUnit === 'g' ? action : muted, fontWeight: '700' }}>g</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                    <TextInput
                      value={amounts[field.attribute] || ''}
                      onChangeText={(value) => {
                        setAmounts((current) => ({ ...current, [field.attribute]: value }));
                      }}
                      keyboardType="decimal-pad"
                      accessibilityLabel={`${field.packetConcept} (${unit})`}
                      style={[styles.input, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                    />
                  </View>
                  );
                })}
              </View>
            ) : null}
            {(!unknownProductMode || (phase !== 'review' && unknownSection === 'origins')) &&
            activeContext === 'origins'
              ? origins.map((row, index) => {
                  const country = governedOriginCountryNames(row.place)[0] || row.place.trim();
                  const currentProposition =
                    surfaceMode === 'change' && row.intent === 'edited' && Boolean(row.claimType) && country.length > 0;
                  const removeThisOrigin = () => {
                    setEditingOrigin(null);
                    setOrigins((rows) => {
                      const remaining = rows.filter((_, itemIndex) => itemIndex !== index);
                      return remaining.length > 0 ? remaining : [EMPTY_ORIGIN];
                    });
                    setCountryBlanks((counts) => {
                      const remaining = counts.filter((_, itemIndex) => itemIndex !== index);
                      return remaining.length > 0 ? remaining : [0];
                    });
                  };
                  if (currentProposition && editingOrigin !== index) {
                    return (
                      <View key={`${row.evidenceId || row.claimType || 'origin'}-${index}`} style={styles.originSummary}>
                        <View style={styles.originLockup}>
                          <Text style={styles.originFlag}>{countryFlagEmoji(country)}</Text>
                          <Text style={[styles.originLockupText, { color: ink }]}>
                            {originChangeLine(row.claimType!, country)}
                          </Text>
                        </View>
                        <View style={styles.row}>
                          <TouchableOpacity
                            onPress={() => setEditingOrigin(index)}
                            accessibilityRole="button"
                            accessibilityLabel={PACKET_REVIEW_CHANGE}
                            style={[filledButton, styles.originAction]}
                          >
                            <Text style={styles.buttonText}>{PACKET_REVIEW_CHANGE}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={removeThisOrigin}
                            accessibilityRole="button"
                            accessibilityLabel={PACKET_REVIEW_REMOVE}
                            style={[filledButton, styles.originAction]}
                          >
                            <Text style={styles.buttonText}>{PACKET_REVIEW_REMOVE}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  }
                  const statementTypes: ProductOriginsClaimType[] =
                    row.claimType === 'ingredient_origin'
                      ? [...ORIGIN_ENTRY_CLAIM_TYPES, 'ingredient_origin']
                      : ORIGIN_ENTRY_CLAIM_TYPES;
                  const entrySentence = productOriginsEntrySentence({
                    claimType: row.claimType,
                    countries: governedOriginCountryNames(row.place),
                    percentage: row.percentage,
                    percentageNotStated: row.percentageNotStated === true,
                    qualifier: row.qualifier,
                    local: row.local === true,
                    imported: row.imported === true,
                  });
                  return (
                  <View key={`${row.evidenceId || row.claimType || 'origin'}-${index}`} style={styles.originStatement}>
                    <Text style={[styles.header, { color: ink, fontSize: 18 }]}>
                      {origins.length > 1 ? `Origin statement ${index + 1}` : 'Origin statement'}
                    </Text>
                    {statementTypes.map((claimType) => {
                      const selected = row.claimType === claimType;
                      return (
                        <TouchableOpacity
                          key={claimType}
                          onPress={() =>
                            setOrigins((rows) => rows.map((item, itemIndex) => (itemIndex === index ? { ...item, claimType } : item)))
                          }
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          accessibilityLabel={ORIGIN_LABELS[claimType]}
                          style={styles.originChoice}
                        >
                          <Ionicons
                            name={selected ? 'radio-button-on' : 'radio-button-off'}
                            size={22}
                            color={selected ? action : ink}
                          />
                          <Text style={{ color: ink }}>{ORIGIN_LABELS[claimType]}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    {row.claimType === 'ingredient_origin' ? (
                      <View>
                        <Text style={{ color: ink }}>Ingredient named on the pack</Text>
                        <TextInput
                          value={row.ingredient}
                          onChangeText={(value) =>
                            setOrigins((rows) => rows.map((item, itemIndex) => (itemIndex === index ? { ...item, ingredient: value } : item)))
                          }
                          placeholder="Ingredient named on the pack"
                          style={[styles.input, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                        />
                      </View>
                    ) : null}
                    <Text style={[styles.header, { color: ink, fontSize: 18 }]}>Country</Text>
                    {originCountrySlots(row.place, countryBlanks[index] ?? 0).map((slot, slotIndex, slots) => (
                      <View key={`${index}-country-${slotIndex}`}>
                        <CountryPicker
                          appearance="emerald"
                          selectedCountry={slot}
                          onSelect={(country) => {
                            const blanks = countryBlanks[index] ?? 0;
                            const current = originCountrySlots(row.place, blanks);
                            const fillingBlank = current[slotIndex] == null;
                            const next = current.map((item, itemIndex) => (itemIndex === slotIndex ? country : item));
                            setOrigins((rows) =>
                              rows.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, place: placeFromCountrySlots(next) } : item
                              )
                            );
                            if (fillingBlank && governedOriginCountryNames(row.place).length > 0 && blanks > 0) {
                              setCountryBlanks((counts) =>
                                counts.map((count, itemIndex) =>
                                  itemIndex === index ? Math.max(0, count - 1) : count
                                )
                              );
                            }
                          }}
                          placeholder="Select country"
                        />
                        {slots.length > 1 ? (
                          <TouchableOpacity
                            onPress={() => {
                              const blanks = countryBlanks[index] ?? 0;
                              const current = originCountrySlots(row.place, blanks);
                              if (current.length <= 1) return;
                              const removed = current[slotIndex];
                              const next = current.filter((_, itemIndex) => itemIndex !== slotIndex);
                              setOrigins((rows) =>
                                rows.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, place: placeFromCountrySlots(next) } : item
                                )
                              );
                              if (removed == null) {
                                setCountryBlanks((counts) =>
                                  counts.map((count, itemIndex) =>
                                    itemIndex === index ? Math.max(0, count - 1) : count
                                  )
                                );
                              }
                            }}
                          >
                            <Text style={{ color: action }}>Remove country</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    ))}
                    <TouchableOpacity
                      onPress={() =>
                        setCountryBlanks((counts) => {
                          const next = counts.slice();
                          while (next.length <= index) next.push(0);
                          next[index] = (next[index] ?? 0) + 1;
                          return next;
                        })
                      }
                    >
                      <Text style={{ color: action }}>Add another country</Text>
                    </TouchableOpacity>
                    <Text style={[styles.header, { color: ink, fontSize: 18 }]}>Percentage of ingredients</Text>
                    <TouchableOpacity
                      onPress={() =>
                        setOrigins((rows) =>
                          rows.map((item, itemIndex) => {
                            if (itemIndex !== index) return item;
                            return item.percentageNotStated
                              ? { ...item, percentageNotStated: false }
                              : { ...item, percentageNotStated: true, percentage: '', qualifier: undefined };
                          })
                        )
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: row.percentageNotStated === true }}
                      style={styles.originChoice}
                    >
                      <Ionicons
                        name={row.percentageNotStated ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={row.percentageNotStated ? action : ink}
                      />
                      <Text style={{ color: ink }}>Not stated</Text>
                    </TouchableOpacity>
                    {row.percentageNotStated ? null : (
                      <View style={styles.originPercentRow}>
                        <View style={styles.originPercentColumn}>
                          <Text style={{ color: ink, fontWeight: '600' }}>Qualifier</Text>
                          {QUALIFIER_LABELS.map((item) => {
                            const selected = row.qualifier === item.value;
                            return (
                              <TouchableOpacity
                                key={item.value}
                                onPress={() =>
                                  setOrigins((rows) =>
                                    rows.map((entry, itemIndex) =>
                                      itemIndex === index ? { ...entry, qualifier: item.value } : entry
                                    )
                                  )
                                }
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                                style={styles.originChoice}
                              >
                                <Ionicons
                                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                                  size={22}
                                  color={selected ? action : ink}
                                />
                                <Text style={{ color: ink }}>{item.label}</Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        <View style={styles.originPercentColumn}>
                          <Text style={{ color: ink, fontWeight: '600' }}>Percentage</Text>
                          <View style={styles.originPercentInputRow}>
                            <TextInput
                              value={row.percentage}
                              onChangeText={(value) =>
                                setOrigins((rows) =>
                                  rows.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? { ...item, percentage: value, percentageNotStated: false }
                                      : item
                                  )
                                )
                              }
                              keyboardType="decimal-pad"
                              placeholder="e.g. 96"
                              accessibilityLabel="Percentage"
                              style={[
                                styles.input,
                                styles.originPercentInput,
                                { color: ink, borderColor: line, backgroundColor: fieldBg },
                              ]}
                            />
                            <Text style={{ color: ink, fontSize: 18, fontWeight: '700' }}>%</Text>
                          </View>
                        </View>
                      </View>
                    )}
                    <Text style={[styles.header, { color: ink, fontSize: 18 }]}>Ingredient origin</Text>
                    <TouchableOpacity
                      onPress={() =>
                        setOrigins((rows) =>
                          rows.map((entry, itemIndex) =>
                            itemIndex === index ? { ...entry, local: !entry.local } : entry
                          )
                        )
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: row.local === true }}
                      style={styles.originChoice}
                    >
                      <Ionicons
                        name={row.local ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={row.local ? action : ink}
                      />
                      <Text style={{ color: ink }}>Local ingredients</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        setOrigins((rows) =>
                          rows.map((entry, itemIndex) =>
                            itemIndex === index ? { ...entry, imported: !entry.imported } : entry
                          )
                        )
                      }
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: row.imported === true }}
                      style={styles.originChoice}
                    >
                      <Ionicons
                        name={row.imported ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={row.imported ? action : ink}
                      />
                      <Text style={{ color: ink }}>Imported ingredients</Text>
                    </TouchableOpacity>
                    <View
                      style={[
                        styles.originPreviewCard,
                        { borderColor: line, backgroundColor: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(16,28,54,0.03)' },
                      ]}
                    >
                      <Text style={[styles.header, { color: ink, fontSize: 16 }]}>Your product statement</Text>
                      <Text style={[styles.originSentence, { color: ink }]}>{quotedOriginEntry(entrySentence)}</Text>
                    </View>
                    <Text style={{ color: ink }}>What else does the pack say?</Text>
                    <TextInput
                      value={row.wording}
                      onChangeText={(value) =>
                        setOrigins((rows) => rows.map((item, itemIndex) => (itemIndex === index ? { ...item, wording: value } : item)))
                      }
                      multiline
                      placeholder="Optional wording from the pack"
                      style={[styles.input, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                    />
                    {row.claimType && row.place.trim() ? (
                    <View style={styles.row}>
                      {surfaceMode === 'change' && row.intent === 'edited' ? (
                        <TouchableOpacity
                          onPress={() => setEditingOrigin(index)}
                          accessibilityRole="button"
                          accessibilityLabel={PACKET_REVIEW_CHANGE}
                          style={[filledButton, styles.originAction]}
                        >
                          <Text style={styles.buttonText}>{PACKET_REVIEW_CHANGE}</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        onPress={removeThisOrigin}
                        accessibilityRole="button"
                        accessibilityLabel={PACKET_REVIEW_REMOVE}
                        style={[filledButton, styles.originAction]}
                      >
                        <Text style={styles.buttonText}>{PACKET_REVIEW_REMOVE}</Text>
                      </TouchableOpacity>
                    </View>
                    ) : null}
                  </View>
                  );
                })
              : null}
            {(!unknownProductMode || unknownSection === 'origins') &&
            activeContext === 'origins' &&
            journey.another ? (
              <TouchableOpacity
                onPress={() => {
                  setOrigins((rows) => [...rows, EMPTY_ORIGIN]);
                  setCountryBlanks((counts) => [...counts, 0]);
                }}
              >
                <Text style={{ color: action }}>{journey.another}</Text>
              </TouchableOpacity>
            ) : null}
            {(!unknownProductMode || (phase !== 'review' && unknownSection === 'packetClaims')) &&
            packetInformationContext(activeContext) ? (
              <View testID="unknown-product-packet">
                <Text style={[styles.body, { color: ink }]}>{PACKET_INPUT_INSTRUCTION}</Text>
                {entryIntent === 'packet_absence' ? (
                  <View style={[styles.notice, { backgroundColor: emerald.chevronCircle, marginBottom: 8 }]}>
                    <Text style={{ color: ink, fontWeight: '600' }}>No relevant claims or certifications</Text>
                    <Text style={{ color: muted, marginTop: 6 }}>
                      This confirmation covers relevant claims and certifications on the pack, not every marketing
                      statement. Photograph the relevant packet surface, then select the absence confirmation below
                      before submitting.
                    </Text>
                  </View>
                ) : null}
                {!hidePacketPhotos ? (
                  <>
                    <View style={styles.row}>
                      <TouchableOpacity onPress={captureCamera} style={filledButton} accessibilityRole="button" accessibilityLabel="Camera">
                        <Text style={styles.buttonText}>Camera</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={captureGallery} style={filledButton} accessibilityRole="button" accessibilityLabel="Gallery">
                        <Text style={styles.buttonText}>Gallery</Text>
                      </TouchableOpacity>
                    </View>
                    {permissionNotice ? <Text style={{ color: ink }}>{permissionNotice}</Text> : null}
                    {targeted.filter((asset) => asset.imagePhase !== 'parked_after_interrupted_resume' && evidenceImageStatus(asset)).map((asset) => (
                      <Text key={asset.assetId} style={{ color: ink }}>{evidenceImageStatus(asset)}</Text>
                    ))}
                    {needsAttention.map((asset) => (
                      <View key={`packet-attention-${asset.assetId}`}>
                        <Text style={{ color: ink }}>{evidenceImageStatus(asset)}</Text>
                        <TouchableOpacity onPress={() => void retryPhoto(asset.assetId)} style={filledButton} accessibilityRole="button">
                          <Text style={styles.buttonText}>Retry photo</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    {submissionAttention.map((item) => (
                      <View key={item.idempotencyKey}>
                        <Text style={{ color: ink }}>This send needs attention.</Text>
                        <TouchableOpacity onPress={() => void retrySubmission(item.idempotencyKey)} style={filledButton} accessibilityRole="button">
                          <Text style={styles.buttonText}>Retry send</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                    {displayedPreviews.map((preview) => (
                      <View key={preview.tempKey} style={styles.previewRow}>
                        <Image source={{ uri: preview.uri }} style={styles.thumb} accessibilityLabel="Packet photo" />
                        <TouchableOpacity onPress={() => retake(preview)} accessibilityRole="button" accessibilityLabel="Remove photo">
                          <Text style={{ color: action }}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </>
                ) : null}
                {pending.map((row) => {
                  const claimLabel = row.canonicalName || row.literalWording;
                  return (
                  <View key={row.localId} style={[styles.claimCard, { borderColor: line, backgroundColor: fieldBg }]}>
                    {row.productionCertificationId ? (
                      <CertificationMark
                        name={claimLabel}
                        productionId={row.productionCertificationId}
                        surface="contribution_review"
                        color={ink}
                      />
                    ) : null}
                    <Text style={[styles.claimLabel, { color: ink }]}>{claimLabel}</Text>
                    <View style={styles.row}>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingPendingId(row.localId);
                          setPacketQuery('');
                          packetInputRef.current?.focus();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${PACKET_REVIEW_CHANGE} ${claimLabel}`}
                        style={[styles.claimAction, { borderColor: action }]}
                      >
                        <Text style={[styles.claimActionText, { color: action }]}>{PACKET_REVIEW_CHANGE}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => void rememberPending(removePendingObservation(pending, row.localId))}
                        accessibilityRole="button"
                        accessibilityLabel={PACKET_REVIEW_REMOVE}
                        style={[styles.claimAction, { borderColor: action }]}
                      >
                        <Text style={[styles.claimActionText, { color: action }]}>{PACKET_REVIEW_REMOVE}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  );
                })}
                {editingPendingId ? (
                  <Text style={[styles.claimLabel, { color: ink }]}>
                    Changing {pending.find((row) => row.localId === editingPendingId)?.canonicalName || pending.find((row) => row.localId === editingPendingId)?.literalWording}
                  </Text>
                ) : null}
                <TextInput
                  ref={packetInputRef}
                  value={packetQuery}
                  onChangeText={(value) => {
                    if (value.trim()) setAbsence(false);
                    setPacketQuery(value);
                  }}
                  placeholder={PACKET_WORDING_FIELD}
                  accessibilityLabel={PACKET_WORDING_FIELD}
                  style={[styles.input, { color: ink, borderColor: line, backgroundColor: fieldBg }]}
                />
                {packetSuggestions.map((hit) =>
                  hit.selectable && hit.productionId ? (
                    <Pressable
                      key={hit.entryId}
                      onPress={() => chooseSuggestion(hit)}
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${hit.consumerName}`}
                      style={[styles.suggestionRow, styles.suggestionChoice, { borderColor: line, backgroundColor: fieldBg }]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <CertificationMark
                          name={hit.consumerName}
                          productionId={hit.productionId || undefined}
                          surface="recognition_example"
                          imageOnly
                        />
                        <Text style={{ color: action, fontWeight: '700' }}>{hit.consumerName}</Text>
                      </View>
                      {hit.qualifier ? <Text style={{ color: muted }}>{hit.qualifier}</Text> : null}
                    </Pressable>
                  ) : (
                    <View key={hit.entryId} style={styles.suggestionRow} accessibilityRole="text">
                      <Text style={{ color: muted }}>{hit.consumerName}</Text>
                      {hit.qualifier ? <Text style={{ color: muted }}>{hit.qualifier}</Text> : null}
                    </View>
                  )
                )}
                {packetQuery.trim() ? (
                  <TouchableOpacity
                    onPress={() => addLiteralWording(packetQuery)}
                    accessibilityRole="button"
                    accessibilityLabel={PACKET_ADD_WORDING}
                    style={styles.suggestionRow}
                  >
                    <Text style={{ color: action, fontWeight: '700' }}>{PACKET_ADD_WORDING}</Text>
                  </TouchableOpacity>
                ) : null}
                {pending.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => {
                      setPacketQuery('');
                      packetInputRef.current?.focus();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={PACKET_ADD_ANOTHER}
                    style={filledButton}
                  >
                    <Text style={styles.buttonText}>{PACKET_ADD_ANOTHER}</Text>
                  </TouchableOpacity>
                ) : null}
                {proposals.map((proposal) =>
                  proposal.resolution?.kind === 'certification' ? (
                    <TouchableOpacity
                      key={proposal.id}
                      onPress={() =>
                        addSelectedCertification(
                          proposal.resolution && proposal.resolution.kind === 'certification' ? proposal.resolution.certificationId : '',
                          proposal.resolution && proposal.resolution.kind === 'certification' ? proposal.resolution.displayName : proposal.text,
                          proposal.text,
                          'machine_proposal',
                          proposal.id
                        )
                      }
                      accessibilityRole="button"
                    >
                      <Text style={{ color: ink }}>{PACKET_REVIEW_PROMPT}</Text>
                      <Text style={{ color: action }}>{PACKET_REVIEW_YES} {proposal.resolution.displayName}</Text>
                    </TouchableOpacity>
                  ) : proposal.resolution?.kind === 'wording' ? (
                    <TouchableOpacity key={proposal.id} onPress={() => addLiteralWording(proposal.text, 'machine_proposal', proposal.id)} accessibilityRole="button">
                      <Text style={{ color: action }}>{PACKET_REVIEW_YES} {proposal.text}</Text>
                    </TouchableOpacity>
                  ) : proposal.resolution?.kind === 'closer_photo' && !hidePacketPhotos ? (
                    <View key={proposal.id}>
                      <Text style={{ color: ink }}>{CLOSER_PHOTO_TITLE}</Text>
                      <Text style={{ color: ink }}>{CLOSER_PHOTO_BODY}</Text>
                      <TouchableOpacity onPress={captureCamera} accessibilityRole="button">
                        <Text style={{ color: action }}>{CLOSER_PHOTO_ACTION}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null
                )}
                {packetAbsenceAvailable && targeted.length > 0 && pending.length === 0 && !packetQuery.trim() ? (
                  <TouchableOpacity
                    onPress={() => {
                      setAbsence(true);
                      void rememberPending([]);
                    }}
                    accessibilityRole="button"
                  >
                    <Text style={{ color: absence ? action : ink }}>{PACKET_ABSENCE_CONSUMER_COPY}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            {partialNotice ? (() => {
              const notice = contributionNoticePresentation(partialNotice);
              return (
                <View
                  style={[styles.notice, styles.noticeRow, { backgroundColor: emerald.chevronCircle, borderColor: action }]}
                  accessibilityRole={notice.announce ? 'alert' : undefined}
                  accessibilityLiveRegion={notice.announce ? 'polite' : 'none'}
                  testID={`contribution-notice-${notice.tone}`}
                >
                  <Ionicons name={notice.icon} size={20} color={action} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ color: ink, fontWeight: '700' }}>{notice.heading}</Text>
                    <Text style={{ color: ink }}>{partialNotice}</Text>
                  </View>
                </View>
              );
            })() : null}
            {phase === 'review' ? (
              <TouchableOpacity
                onPress={() => void handleSubmit()}
                disabled={
                  busy ||
                  (unknownProductMode ? !unknownReadiness?.allMandatory : !session)
                }
                style={[
                  filledButton,
                  styles.primaryAction,
                  {
                    opacity:
                      busy || (unknownProductMode ? !unknownReadiness?.allMandatory : !session) ? 0.6 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel={primaryActionLabel}
                accessibilityState={{
                  disabled: busy || (unknownProductMode ? !unknownReadiness?.allMandatory : !session),
                  busy,
                }}
                testID="contribution-submit"
              >
                {busy ? <ActivityIndicator color="#fff" /> : null}
                <Text style={styles.primaryActionText}>{busy ? 'Submitting…' : primaryActionLabel}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => {
                  if (unknownProductMode && !unknownReadiness?.allMandatory) {
                    const labels = (unknownReadiness?.missing || [])
                      .map((key) => UNKNOWN_PRODUCT_SECTION_LABEL[key])
                      .join(', ');
                    setPartialNotice(`Complete required sections before review: ${labels}.`);
                    return;
                  }
                  setPartialNotice(null);
                  setPhase('review');
                }}
                style={[
                  filledButton,
                  styles.primaryAction,
                  {
                    opacity: unknownProductMode && !unknownReadiness?.allMandatory ? 0.6 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Review before submitting"
                testID="contribution-review"
              >
                <Text style={styles.primaryActionText}>Review</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </TouchableOpacity>
            )}
          </View>
        ) : null}
        {busy && phase !== 'review' ? <ActivityIndicator color={resultPresentation.emerald.action.light} /> : null}
      </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: 16, gap: 12 },
  header: { fontSize: 22, fontWeight: '700' },
  supportLine: { fontSize: 14, lineHeight: 20, marginTop: 6 },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  categoryIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  categoryTitle: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  stepper: { flexDirection: 'row', gap: 8 },
  stepperItem: { flex: 1, gap: 6 },
  stepperBar: { height: 4, borderRadius: 2 },
  stepperText: { fontSize: 12, lineHeight: 16 },
  guidance: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1, borderRadius: 12, padding: 10 },
  guidanceText: { flex: 1, fontSize: 14, lineHeight: 20 },
  fieldHelp: { fontSize: 14, lineHeight: 20 },
  fieldLabel: { fontSize: 15, fontWeight: '700' },
  multilineInput: { minHeight: 120 },
  noticeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1 },
  primaryAction: { flexDirection: 'row', gap: 8, minHeight: 50, marginTop: 4 },
  primaryActionText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  body: { fontSize: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  button: { backgroundColor: '#16a085', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  buttonText: { color: '#fff', fontWeight: '600' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 72, height: 72, borderRadius: 8 },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 48 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  closeControl: { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  phaseCard: { padding: 16, gap: 12 },
  notice: { borderRadius: 12, padding: 12 },
  suggestionRow: { minHeight: 44, justifyContent: 'center' },
  suggestionChoice: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12 },
  originStatement: { gap: 8 },
  originSummary: { gap: 14 },
  originLockup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  originFlag: { fontSize: 42, lineHeight: 50 },
  originLockupText: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '700' },
  originAction: { flexGrow: 1, flexBasis: 0 },
  originChoice: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  originPercentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  originPercentColumn: { flexGrow: 1, flexBasis: 140, gap: 8, minWidth: 140 },
  originPercentInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  originPercentInput: { flex: 1, minWidth: 96 },
  originPreviewCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 12, gap: 8 },
  originSentence: { fontSize: 17, lineHeight: 24, fontStyle: 'italic', color: '#c0392b' },
  claimCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  claimLabel: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  claimAction: {
    flexGrow: 1,
    minHeight: 44,
    borderWidth: 1.5,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  claimActionText: { fontSize: 16, fontWeight: '700' },
  nutritionList: { gap: 18 },
  nutritionBasis: { color: '#C0392B', fontSize: 20, lineHeight: 26, fontWeight: '700' },
  nutritionField: { gap: 6 },
  nutritionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  nutritionHeadingText: { fontSize: 16, lineHeight: 22, fontWeight: '700', flexShrink: 1 },
  unknownSectionNav: { gap: 8 },
  unknownSectionChip: {
    borderWidth: 1.5,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
