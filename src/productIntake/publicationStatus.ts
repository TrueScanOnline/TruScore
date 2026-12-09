/**
 * Consumer status mapping for the segregated product-intake lifecycle.
 * This is display state only; it does not decide verification or publication.
 */

export type ProductIntakeConsumerStatus =
  | 'draft'
  | 'submitting'
  | 'received'
  | 'processing'
  | 'more_info'
  | 'delayed'
  | 'available'
  | 'complete'
  | 'rejected';

export function productIntakeConsumerStatus(
  backendLifecycle: string | null | undefined
): ProductIntakeConsumerStatus {
  switch ((backendLifecycle || '').trim().toLowerCase()) {
    case 'submitting':
    case 'pending_evidence':
      return 'submitting';
    case 'received':
      return 'received';
    case 'under_review':
    case 'human_review':
    case 'processing':
      return 'processing';
    case 'needs_more_information':
    case 'more_info':
      return 'more_info';
    case 'uncertain':
    case 'delayed':
      return 'delayed';
    case 'accepted_candidate':
    case 'published':
    case 'available':
      return 'available';
    case 'complete':
      return 'complete';
    case 'rejected':
    case 'reject':
      return 'rejected';
    case 'draft_local':
    case 'draft':
    default:
      return 'draft';
  }
}

export function productIntakeConsumerStatusLabel(status: ProductIntakeConsumerStatus): string {
  switch (status) {
    case 'draft':
      return 'Draft — not submitted';
    case 'submitting':
      return 'Submitting securely';
    case 'received':
      return 'Received — awaiting verification';
    case 'processing':
      return 'Being reviewed';
    case 'more_info':
      return 'More information needed';
    case 'delayed':
      return 'Taking longer than expected';
    case 'available':
      return 'Available — check the product again';
    case 'complete':
      return 'Review complete';
    case 'rejected':
      return 'Not accepted';
  }
}
