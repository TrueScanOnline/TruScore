/**
 * Local draft persistence for native product intake.
 * Independent of History, Favs and Evidence Authority keys.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createIdempotencyKey } from './validation';
import { createSubmissionId } from './submissionContext';
import {
  PRODUCT_INTAKE_DRAFT_KEY_PREFIX,
  type ProductIntakeDraft,
  type ProductIntakePhoto,
} from './types';

function keyForBarcode(barcode: string): string {
  return `${PRODUCT_INTAKE_DRAFT_KEY_PREFIX}${barcode}`;
}

export function emptyIntakeDraft(barcode: string, now = Date.now()): ProductIntakeDraft {
  return {
    version: 1,
    barcode,
    submissionId: createSubmissionId(),
    productName: '',
    brand: '',
    brandUnknown: false,
    ingredientsText: '',
    nutritionText: '',
    originsText: '',
    claimsText: '',
    certificationsText: '',
    photos: [],
    idempotencyKey: createIdempotencyKey(barcode, now),
    updatedAt: now,
  };
}

export async function loadIntakeDraft(barcode: string): Promise<ProductIntakeDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(keyForBarcode(barcode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProductIntakeDraft;
    if (!parsed || parsed.version !== 1 || parsed.barcode !== barcode) return null;
    // One-way local migration for NPF3 drafts. The value is not a credential;
    // the v2 environment-bound copy is persisted to SecureStore before POST.
    return parsed.submissionId ? parsed : { ...parsed, submissionId: createSubmissionId() };
  } catch {
    return null;
  }
}

export async function saveIntakeDraft(draft: ProductIntakeDraft): Promise<boolean> {
  try {
    const next = { ...draft, updatedAt: Date.now() };
    await AsyncStorage.setItem(keyForBarcode(draft.barcode), JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export async function clearIntakeDraft(barcode: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(keyForBarcode(barcode));
  } catch {
    // ignore
  }
}

export async function upsertDraftPhoto(
  draft: ProductIntakeDraft,
  photo: ProductIntakePhoto
): Promise<ProductIntakeDraft> {
  const photos = [
    ...draft.photos.filter(p => p.kind !== photo.kind || photo.kind === 'other'),
    photo,
  ];
  // Keep a single front_of_pack; allow multiple "other".
  const deduped =
    photo.kind === 'front_of_pack'
      ? [...draft.photos.filter(p => p.kind !== 'front_of_pack'), photo]
      : photos;
  return { ...draft, photos: deduped, updatedAt: Date.now() };
}
