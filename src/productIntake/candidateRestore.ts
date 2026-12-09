/**
 * Candidate-aware recovery for unverified contributed products.
 * Authoritative catalogue lookup must already have failed before calling this.
 * Never fabricates a Rveel Score or publishes into the catalogue.
 */

import { loadIntakeDraft, saveIntakeDraft } from './draftStore';
import { fetchProductIntakeStatus } from './intakeClient';
import { loadReceiptCredential, saveReceiptCredential } from './receiptCredentialStore';
import type { ProductIntakeDraft, ProductIntakeStatus } from './types';
import { emptyIntakeDraft } from './draftStore';

export type CandidateRestoreResult =
  | {
      ok: true;
      draft: ProductIntakeDraft;
      receiptId: string;
      status: ProductIntakeStatus;
      source: 'uat_receipt' | 'local_draft_offline';
      handoff?: import('./types').ProductIntakeHandoffStatusView | null;
    }
  | {
      ok: false;
      reason: 'no_credential' | 'receipt_not_found' | 'network' | 'barcode_mismatch';
      message: string;
    };

function statusFromServer(raw: string | undefined): ProductIntakeStatus {
  switch (raw) {
    case 'under_review':
    case 'needs_more_information':
    case 'accepted_candidate':
    case 'rejected':
    case 'published':
    case 'received':
      return raw;
    default:
      return 'received';
  }
}

function mergeDraftFromReceipt(args: {
  barcode: string;
  local: ProductIntakeDraft | null;
  receiptId: string;
  status: ProductIntakeStatus;
  lifecycleStatus?: string;
  productName: string | null;
  brand: string | null;
  brandUnknown?: boolean;
  ingredientsText?: string | null;
  nutritionText?: string | null;
  originsText?: string | null;
  claimsText?: string | null;
  certificationsText?: string | null;
  frontPhotoDataUri?: string | null;
  frontPhotoMime?: 'image/jpeg' | 'image/png' | 'image/webp' | null;
}): ProductIntakeDraft {
  const base =
    args.local && args.local.barcode === args.barcode ? args.local : emptyIntakeDraft(args.barcode);
  const photos = [...base.photos];
  if (args.frontPhotoDataUri) {
    const mime = args.frontPhotoMime || 'image/jpeg';
    const withoutFront = photos.filter(p => p.kind !== 'front_of_pack');
    withoutFront.push({
      kind: 'front_of_pack',
      localUri: args.frontPhotoDataUri,
      mimeType: mime,
      byteLength: Math.ceil((args.frontPhotoDataUri.length * 3) / 4),
    });
    photos.splice(0, photos.length, ...withoutFront);
  }
  return {
    ...base,
    productName: (args.productName && args.productName.trim()) || base.productName,
    brand: args.brand != null && args.brand.trim() ? args.brand : base.brand,
    brandUnknown: args.brandUnknown === true || (args.brand == null && base.brandUnknown),
    ingredientsText:
      args.ingredientsText != null && args.ingredientsText.trim()
        ? args.ingredientsText
        : base.ingredientsText,
    nutritionText:
      args.nutritionText != null && args.nutritionText.trim()
        ? args.nutritionText
        : base.nutritionText,
    originsText:
      args.originsText != null && args.originsText.trim() ? args.originsText : base.originsText,
    claimsText:
      args.claimsText != null && args.claimsText.trim() ? args.claimsText : base.claimsText,
    certificationsText:
      args.certificationsText != null && args.certificationsText.trim()
        ? args.certificationsText
        : base.certificationsText,
    photos,
    receiptId: args.receiptId,
    // Token stays in SecureStore — do not re-embed in AsyncStorage draft.
    receiptToken: undefined,
    serverStatus: args.status,
    serverLifecycleStatus: args.lifecycleStatus,
    updatedAt: Date.now(),
  };
}

/**
 * Resolve a previously acknowledged candidate for this device + barcode + env.
 * Prefers durable UAT GET (token-gated). Falls back to local draft only when
 * the network fails but a prior receipt was saved on this device.
 */
export async function restoreSubmittedCandidatePreview(
  barcode: string
): Promise<CandidateRestoreResult> {
  let credential = await loadReceiptCredential(barcode);
  const local = await loadIntakeDraft(barcode);

  if (!credential && local?.receiptId && local.receiptToken) {
    // One-time migration from legacy AsyncStorage draft token → SecureStore.
    await saveReceiptCredential({
      barcode,
      receiptId: local.receiptId,
      receiptToken: local.receiptToken,
    });
    credential = await loadReceiptCredential(barcode);
    if (credential) {
      const stripped = { ...local, receiptToken: undefined };
      await saveIntakeDraft(stripped);
    }
  }

  if (!credential) {
    return {
      ok: false,
      reason: 'no_credential',
      message: 'No previously submitted candidate is available on this device for this barcode.',
    };
  }

  const remote = await fetchProductIntakeStatus(credential.receiptId, credential.receiptToken, {
    includePhoto: true,
  });

  if (remote) {
    if (remote.barcode !== barcode) {
      return {
        ok: false,
        reason: 'barcode_mismatch',
        message: 'Stored receipt does not match this barcode.',
      };
    }
    const status = statusFromServer(remote.status);
    const mime =
      remote.frontPhotoMimeType === 'image/png' || remote.frontPhotoMimeType === 'image/webp'
        ? remote.frontPhotoMimeType
        : remote.frontPhotoMimeType === 'image/jpeg'
          ? 'image/jpeg'
          : null;
    const frontPhotoDataUri =
      remote.frontPhotoBase64 && mime
        ? `data:${mime};base64,${remote.frontPhotoBase64}`
        : remote.frontPhotoBase64
          ? `data:image/jpeg;base64,${remote.frontPhotoBase64}`
          : null;
    const draft = mergeDraftFromReceipt({
      barcode,
      local,
      receiptId: remote.receiptId,
      status,
      lifecycleStatus: remote.lifecycleStatus,
      productName: remote.productName,
      brand: remote.brand,
      brandUnknown: remote.brandUnknown,
      ingredientsText: remote.ingredientsText,
      nutritionText: remote.nutritionText,
      originsText: remote.originsText,
      claimsText: remote.claimsText,
      certificationsText: remote.certificationsText,
      frontPhotoDataUri,
      frontPhotoMime: mime,
    });
    await saveIntakeDraft(draft);
    return {
      ok: true,
      draft,
      receiptId: remote.receiptId,
      status,
      source: 'uat_receipt',
      handoff: remote.handoff ?? null,
    };
  }

  // GET failed — honest offline restore only when this device already holds the submitted draft.
  if (
    local?.receiptId === credential.receiptId &&
    local.serverStatus &&
    local.serverStatus !== 'draft_local'
  ) {
    return {
      ok: true,
      draft: { ...local, receiptToken: undefined },
      receiptId: local.receiptId,
      status: local.serverStatus,
      source: 'local_draft_offline',
    };
  }

  return {
    ok: false,
    reason: 'network',
    message:
      'Could not restore your contributed product right now. Check your connection and try again.',
  };
}
