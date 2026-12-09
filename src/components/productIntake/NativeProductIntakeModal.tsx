/**
 * Native three-stage product-intake form (candidate only).
 * Segregated candidate intake only — no legacy manual-product or EA write paths.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  resultEmeraldCard,
  resultEmeraldTone,
  resultPresentation,
} from '../../theme/resultPresentation';
import { ContributionCelebrationOverlay } from '../../contributionDelight';
import {
  emptyIntakeDraft,
  loadIntakeDraft,
  saveIntakeDraft,
  upsertDraftPhoto,
} from '../../productIntake/draftStore';
import { submitProductIntake } from '../../productIntake/intakeClient';
import { saveReceiptCredential } from '../../productIntake/receiptCredentialStore';
import {
  hasCelebratedProductIntake,
  markProductIntakeCelebrated,
  productIntakeSubmissionKey,
} from '../../productIntake/celebration';
import { hasIdentityEvidence, validateIntakeDraftForSubmit } from '../../productIntake/validation';
import {
  PRODUCT_INTAKE_MAX_PHOTO_BYTES,
  PRODUCT_INTAKE_MAX_TEXT,
  type ProductIntakeDraft,
  type ProductIntakePhoto,
  type ProductIntakePhotoKind,
  type ProductIntakeStatus,
} from '../../productIntake/types';
import ProductIntakeSubmissionPreview from './ProductIntakeSubmissionPreview';

type Stage = 1 | 2 | 3 | 'preview';

type Props = {
  visible: boolean;
  barcode: string;
  darkMode: boolean;
  onClose: () => void;
  onReturnToScan: () => void;
  onCheckProductAgain: (barcode: string) => void;
};

const PACKET_FIELDS: Array<{
  key: keyof Pick<
    ProductIntakeDraft,
    'ingredientsText' | 'nutritionText' | 'originsText' | 'claimsText' | 'certificationsText'
  >;
  label: string;
  photoKind: ProductIntakePhotoKind;
}> = [
  { key: 'ingredientsText', label: 'Ingredients', photoKind: 'ingredients' },
  { key: 'nutritionText', label: 'Nutrition panel', photoKind: 'nutrition' },
  { key: 'originsText', label: 'Product origins', photoKind: 'origins' },
  { key: 'claimsText', label: 'Claims', photoKind: 'claims' },
  { key: 'certificationsText', label: 'Certifications', photoKind: 'certifications' },
];

export default function NativeProductIntakeModal({
  visible,
  barcode,
  darkMode,
  onClose,
  onReturnToScan,
  onCheckProductAgain,
}: Props) {
  const tone = resultEmeraldTone(darkMode);
  const page = resultPresentation.canvas[darkMode ? 'dark' : 'light'];
  const track = resultPresentation.stoneSoft[darkMode ? 'dark' : 'light'];
  const filled = resultPresentation.emerald.action.light;

  const [draft, setDraft] = useState<ProductIntakeDraft>(() => emptyIntakeDraft(barcode));
  const [stage, setStage] = useState<Stage>(1);
  const [busy, setBusy] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const submitting = useRef(false);

  const persist = useCallback(async (next: ProductIntakeDraft) => {
    setDraft(next);
    await saveIntakeDraft(next);
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      const existing = await loadIntakeDraft(barcode);
      if (cancelled) return;
      if (existing?.receiptId && existing.receiptToken && existing.serverStatus) {
        setDraft(existing);
        setStage('preview');
        setError(null);
        return;
      }
      setDraft(existing ?? emptyIntakeDraft(barcode));
      setStage(1);
      setError(null);
      setPermissionNotice(null);
      setCelebrate(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, barcode]);

  const updateField = async (patch: Partial<ProductIntakeDraft>) => {
    await persist({ ...draft, ...patch, updatedAt: Date.now() });
  };

  const capturePhoto = async (kind: ProductIntakePhotoKind) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice(
        'Camera access is off. You can type details, or allow camera access in Settings.'
      );
      return;
    }
    setPermissionNotice(null);
    const shot = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      exif: false,
      base64: true,
    });
    if (shot.canceled || !shot.assets[0]?.base64) return;
    await acceptPhoto(kind, shot.assets[0]);
  };

  const pickPhoto = async (kind: ProductIntakePhotoKind) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPermissionNotice(
        'Photo library access is off. You can type details, or allow photo access in Settings.'
      );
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
    await acceptPhoto(kind, picked.assets[0]);
  };

  const acceptPhoto = async (kind: ProductIntakePhotoKind, asset: ImagePicker.ImagePickerAsset) => {
    const base64 = asset.base64;
    if (!base64) return;
    const mimeType =
      asset.mimeType === 'image/png' || asset.mimeType === 'image/webp'
        ? asset.mimeType
        : 'image/jpeg';
    const byteLength = Math.floor((base64.length * 3) / 4);
    if (byteLength > PRODUCT_INTAKE_MAX_PHOTO_BYTES) {
      Alert.alert('Photo too large', 'Choose a smaller image and try again.');
      return;
    }
    const photo: ProductIntakePhoto = {
      kind,
      localUri: asset.uri,
      mimeType,
      byteLength,
      base64,
    };
    const next = await upsertDraftPhoto(draft, photo);
    await persist(next);
  };

  const removePhoto = async (kind: ProductIntakePhotoKind) => {
    const next = {
      ...draft,
      photos: draft.photos.filter(p => p.kind !== kind),
      updatedAt: Date.now(),
    };
    await persist(next);
  };

  const goStage2 = async () => {
    if (!hasIdentityEvidence(draft)) {
      setError('Add a product name or a front-of-pack photo.');
      return;
    }
    setError(null);
    await saveIntakeDraft(draft);
    setStage(2);
  };

  const goReview = async () => {
    setError(null);
    await saveIntakeDraft(draft);
    setStage(3);
  };

  const handleSubmit = async () => {
    if (submitting.current || busy) return;
    const validated = validateIntakeDraftForSubmit(draft);
    if (!validated.ok) {
      setError(validated.reason);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await saveIntakeDraft(draft);
      const result = await submitProductIntake(validated.payload);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (result.barcode !== draft.barcode) {
        setError('Receipt barcode did not match this submission.');
        return;
      }
      const persisted = await saveReceiptCredential({
        barcode: result.barcode,
        receiptId: result.receiptId,
        receiptToken: result.receiptToken,
      });
      if (!persisted.ok) {
        console.warn(
          '[NativeProductIntakeModal] SecureStore receipt persist failed:',
          persisted.reason
        );
      }
      const next: ProductIntakeDraft = {
        ...draft,
        receiptId: result.receiptId,
        receiptToken: undefined,
        serverStatus: result.status,
        serverLifecycleStatus: result.lifecycleStatus,
        updatedAt: Date.now(),
      };
      await persist(next);

      const key = productIntakeSubmissionKey({
        barcode: result.barcode,
        receiptId: result.receiptId,
      });
      const already = await hasCelebratedProductIntake(key);
      if (!already) {
        await markProductIntakeCelebrated(key);
        setCelebrate(true);
      } else {
        setStage('preview');
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const front = draft.photos.find(p => p.kind === 'front_of_pack');

  if (!visible) return null;

  if (stage === 'preview' && draft.receiptId && draft.serverStatus) {
    return (
      <Modal visible animationType="slide" onRequestClose={onClose}>
        <ProductIntakeSubmissionPreview
          draft={draft}
          status={draft.serverStatus as ProductIntakeStatus}
          receiptId={draft.receiptId}
          darkMode={darkMode}
          onScanAgain={onReturnToScan}
          onCheckAgain={() => onCheckProductAgain(draft.barcode)}
        />
      </Modal>
    );
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: page }]} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            testID="product-intake-close"
          >
            <Ionicons name="close" size={26} color={tone.ink} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: tone.ink }]} maxFontSizeMultiplier={1.4}>
            Add this product
          </Text>
          <Text style={[styles.stagePill, { color: tone.muted }]}>
            {stage === 1 ? '1 / 3' : stage === 2 ? '2 / 3' : '3 / 3'}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          testID={`product-intake-stage-${stage}`}
        >
          <View style={[styles.card, resultEmeraldCard(darkMode)]}>
            <Text style={[styles.notice, { color: tone.muted }]} maxFontSizeMultiplier={1.35}>
              User-submitted information only. Subject to review. Not a scored Product Result.
            </Text>

            {stage === 1 ? (
              <>
                <Text style={[styles.sectionTitle, { color: tone.ink }]}>Product identity</Text>
                <Label tone={tone}>Barcode</Label>
                <View style={[styles.readonly, { backgroundColor: track, borderColor: tone.line }]}>
                  <Text
                    style={[styles.readonlyText, { color: tone.ink }]}
                    testID="product-intake-barcode"
                  >
                    {draft.barcode}
                  </Text>
                </View>

                <Label tone={tone}>Product name</Label>
                <TextInput
                  value={draft.productName}
                  onChangeText={productName => void updateField({ productName })}
                  placeholder="As shown on the pack"
                  placeholderTextColor={tone.muted}
                  style={[
                    styles.input,
                    { color: tone.ink, borderColor: tone.line, backgroundColor: track },
                  ]}
                  maxLength={PRODUCT_INTAKE_MAX_TEXT}
                  testID="product-intake-name"
                />

                <Label tone={tone}>Brand</Label>
                <TextInput
                  value={draft.brand}
                  onChangeText={brand => void updateField({ brand, brandUnknown: false })}
                  placeholder="Brand name"
                  placeholderTextColor={tone.muted}
                  editable={!draft.brandUnknown}
                  style={[
                    styles.input,
                    {
                      color: tone.ink,
                      borderColor: tone.line,
                      backgroundColor: track,
                      opacity: draft.brandUnknown ? 0.5 : 1,
                    },
                  ]}
                  maxLength={200}
                  testID="product-intake-brand"
                />
                <View style={styles.switchRow}>
                  <Text style={[styles.switchLabel, { color: tone.muted }]}>
                    Brand unknown / not visible
                  </Text>
                  <Switch
                    value={draft.brandUnknown}
                    onValueChange={brandUnknown =>
                      void updateField({ brandUnknown, brand: brandUnknown ? '' : draft.brand })
                    }
                    testID="product-intake-brand-unknown"
                  />
                </View>

                <Label tone={tone}>Front-of-pack photo</Label>
                {front?.localUri ? (
                  <View style={styles.photoBlock}>
                    <Image source={{ uri: front.localUri }} style={styles.photo} />
                    <TouchableOpacity
                      onPress={() => void removePhoto('front_of_pack')}
                      testID="product-intake-remove-front"
                    >
                      <Text style={{ color: tone.action, fontWeight: '700' }}>Remove photo</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.photoActions}>
                    <TouchableOpacity
                      style={[styles.secondary, { borderColor: tone.line }]}
                      onPress={() => void capturePhoto('front_of_pack')}
                      testID="product-intake-front-camera"
                    >
                      <Text style={[styles.secondaryText, { color: tone.action }]}>Camera</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondary, { borderColor: tone.line }]}
                      onPress={() => void pickPhoto('front_of_pack')}
                      testID="product-intake-front-gallery"
                    >
                      <Text style={[styles.secondaryText, { color: tone.action }]}>Gallery</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            ) : null}

            {stage === 2 ? (
              <>
                <Text style={[styles.sectionTitle, { color: tone.ink }]}>Packet information</Text>
                <Text style={[styles.notice, { color: tone.muted }]}>
                  All sections are optional. Skip anything you cannot see. Do not invent
                  certifications or scores.
                </Text>
                {PACKET_FIELDS.map(field => {
                  const photo = draft.photos.find(p => p.kind === field.photoKind);
                  return (
                    <View key={field.key} style={styles.packetBlock}>
                      <Label tone={tone}>{field.label}</Label>
                      <TextInput
                        value={draft[field.key]}
                        onChangeText={value => void updateField({ [field.key]: value })}
                        placeholder={`Optional ${field.label.toLowerCase()}`}
                        placeholderTextColor={tone.muted}
                        multiline
                        style={[
                          styles.input,
                          styles.multiline,
                          { color: tone.ink, borderColor: tone.line, backgroundColor: track },
                        ]}
                        maxLength={PRODUCT_INTAKE_MAX_TEXT}
                        testID={`product-intake-${field.key}`}
                      />
                      {photo?.localUri ? (
                        <View style={styles.photoBlock}>
                          <Image source={{ uri: photo.localUri }} style={styles.photoSmall} />
                          <TouchableOpacity onPress={() => void removePhoto(field.photoKind)}>
                            <Text style={{ color: tone.action, fontWeight: '700' }}>
                              Remove photo
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={styles.photoActions}>
                          <TouchableOpacity
                            style={[styles.secondary, { borderColor: tone.line }]}
                            onPress={() => void capturePhoto(field.photoKind)}
                          >
                            <Text style={[styles.secondaryText, { color: tone.action }]}>
                              Photo
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.secondary, { borderColor: tone.line }]}
                            onPress={() => void pickPhoto(field.photoKind)}
                          >
                            <Text style={[styles.secondaryText, { color: tone.action }]}>
                              Gallery
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })}
              </>
            ) : null}

            {stage === 3 ? (
              <>
                <Text style={[styles.sectionTitle, { color: tone.ink }]}>Review and submit</Text>
                <Text style={[styles.notice, { color: tone.muted }]}>
                  Please confirm this is what you captured. Submission is subject to review and is
                  not published automatically.
                </Text>
                <ReviewLine label="Barcode" value={draft.barcode} tone={tone} track={track} />
                <ReviewLine
                  label="Name"
                  value={draft.productName || '(photo only)'}
                  tone={tone}
                  track={track}
                />
                <ReviewLine
                  label="Brand"
                  value={draft.brandUnknown ? 'Unknown / not visible' : draft.brand || '—'}
                  tone={tone}
                  track={track}
                />
                <ReviewLine
                  label="Front photo"
                  value={front ? 'Attached' : 'None'}
                  tone={tone}
                  track={track}
                />
                {PACKET_FIELDS.map(field =>
                  draft[field.key] ? (
                    <ReviewLine
                      key={field.key}
                      label={field.label}
                      value={draft[field.key]}
                      tone={tone}
                      track={track}
                    />
                  ) : null
                )}
                <TouchableOpacity onPress={() => setStage(1)} testID="product-intake-edit">
                  <Text style={{ color: tone.action, fontWeight: '700', marginTop: 8 }}>
                    Edit details
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}

            {permissionNotice ? (
              <Text
                style={[styles.error, { color: tone.action }]}
                testID="product-intake-permission"
              >
                {permissionNotice}
              </Text>
            ) : null}
            {error ? (
              <Text style={[styles.error, { color: '#B42318' }]} testID="product-intake-error">
                {error}
              </Text>
            ) : null}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          {stage === 1 ? (
            <TouchableOpacity
              style={[styles.primary, { backgroundColor: filled }]}
              onPress={() => void goStage2()}
              testID="product-intake-next-1"
            >
              <Text style={styles.primaryText}>Continue</Text>
            </TouchableOpacity>
          ) : null}
          {stage === 2 ? (
            <View style={styles.footerRow}>
              <TouchableOpacity
                style={[styles.secondary, { borderColor: tone.line, flex: 1 }]}
                onPress={() => setStage(1)}
              >
                <Text style={[styles.secondaryText, { color: tone.action }]}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primary, { backgroundColor: filled, flex: 1 }]}
                onPress={() => void goReview()}
                testID="product-intake-next-2"
              >
                <Text style={styles.primaryText}>Skip to review</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {stage === 3 ? (
            <View style={styles.footerRow}>
              <TouchableOpacity
                style={[styles.secondary, { borderColor: tone.line, flex: 1 }]}
                onPress={() => setStage(2)}
              >
                <Text style={[styles.secondaryText, { color: tone.action }]}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.primary,
                  { backgroundColor: filled, flex: 1, opacity: busy ? 0.6 : 1 },
                ]}
                onPress={() => void handleSubmit()}
                disabled={busy}
                testID="product-intake-submit"
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryText}>Submit</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        <ContributionCelebrationOverlay
          visible={celebrate}
          variant={celebrate ? 'product_intake_received' : null}
          onDismiss={() => {
            setCelebrate(false);
            setStage('preview');
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

function Label({
  children,
  tone,
}: {
  children: string;
  tone: ReturnType<typeof resultEmeraldTone>;
}) {
  return (
    <Text style={[styles.label, { color: tone.muted }]} maxFontSizeMultiplier={1.35}>
      {children}
    </Text>
  );
}

function ReviewLine({
  label,
  value,
  tone,
  track,
}: {
  label: string;
  value: string;
  tone: ReturnType<typeof resultEmeraldTone>;
  track: string;
}) {
  return (
    <View style={[styles.reviewLine, { backgroundColor: track, borderColor: tone.line }]}>
      <Text style={[styles.label, { color: tone.muted }]}>{label}</Text>
      <Text style={{ color: tone.ink, fontSize: 15, lineHeight: 20 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '800' },
  stagePill: { fontSize: 13, fontWeight: '700', minWidth: 40, textAlign: 'right' },
  scroll: { paddingHorizontal: 16, paddingBottom: 24 },
  card: { padding: 16, gap: 8 },
  notice: { fontSize: 13, lineHeight: 18, marginBottom: 6 },
  sectionTitle: { fontSize: 20, fontWeight: '800', marginBottom: 4 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 8 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  readonly: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  readonlyText: { fontSize: 15, fontWeight: '700', letterSpacing: 0.3 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  switchLabel: { flex: 1, fontSize: 13, marginRight: 8 },
  photoActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  photoBlock: { gap: 8, marginTop: 6 },
  photo: { width: '100%', height: 160, borderRadius: 12 },
  photoSmall: { width: '100%', height: 100, borderRadius: 12 },
  packetBlock: { marginBottom: 8 },
  reviewLine: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  error: { marginTop: 10, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  footer: { paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4 },
  footerRow: { flexDirection: 'row', gap: 10 },
  primary: {
    minHeight: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  secondaryText: { fontSize: 15, fontWeight: '700' },
});
