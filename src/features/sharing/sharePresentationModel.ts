/**
 * SHARE 2.0 SH-07 — governed Share Presentation Model.
 *
 * Presentation projection only. Does not recalculate scores or alter Rateability.
 * Variant A (in-app image) may include authorised published scores.
 * Variants B/C (public OG / landing) must remain public-contract safe (no scores).
 */

import type { ShareableItem } from './types';
import { shareStoryHeading } from '../../components/shareStoryHeading';
import {
  SHARE_COPY_TEMPLATE_VERSION,
  SHARE_PRESENTATION_TEMPLATE_VERSION,
  formatCardCreatedOnLabel,
} from './shareRepresentationRecord';

export type SharePresentationVariant = 'in_app_image' | 'public_og' | 'public_landing';

export type SharePublicationEligibility =
  | 'rated_authorised'
  | 'nr_protected'
  | 'checking_protected'
  | 'limited_confidence'
  | 'unavailable'
  | 'public_teaser_only';

export interface SharePresentationModel {
  schema_version: 'share2.presentation.v1';
  variant: SharePresentationVariant;
  barcode: string;
  product_name: string;
  brand: string | null;
  product_image_url: string | null;
  share_context: ShareableItem | string;
  context_headline: string;
  context_title: string;
  invitation_plain: string;
  stale_disclosure_plain: string;
  card_created_on_label: string | null;
  canonical_https_url: string;
  presentation_template_version: string;
  share_copy_template_version: string;
  publication_eligibility: SharePublicationEligibility;
  /** Only for in_app_image when authorised. Always null for public variants. */
  published_overall_score: number | null;
  published_pillar_values: Record<string, number> | null;
  confidence_label: string | null;
  provenance_plain: string | null;
  detail_lines: string[];
}

const STALE =
  'Information may change. Open Rveel for the current assessment.';

const PUBLIC_INVITE = 'Explore this product in Rveel';

export function contextHeadlineFor(
  ctx: string | undefined,
  productName: string
): string {
  const pn = productName.trim() || 'This product';
  switch (ctx) {
    case 'packetClaims':
      return `Packet claims: ${pn}`;
    case 'nutrition':
      return `Nutrition: ${pn}`;
    case 'ingredients':
      return `Ingredients: ${pn}`;
    case 'countryOfManufacture':
      return `Origins: ${pn}`;
    case 'highlights':
      return `What Rveel noticed: ${pn}`;
    case 'processing':
      return `Processing: ${pn}`;
    case 'additives':
    case 'additive':
      return `Additives: ${pn}`;
    case 'recall':
      return `Recall notice: ${pn}`;
    case 'certifications':
      return `Certifications: ${pn}`;
    case 'truScore':
    case 'negativeTruScore':
    case 'productInfo':
    default:
      return `Shared from Rveel: ${pn}`;
  }
}

export function buildSharePresentationModel(input: {
  variant: SharePresentationVariant;
  barcode: string;
  productName: string;
  brand?: string | null;
  productImageUrl?: string | null;
  shareContext: ShareableItem | string;
  canonicalHttpsUrl: string;
  publicationEligibility: SharePublicationEligibility;
  publishedOverallScore?: number | null;
  publishedPillarValues?: Record<string, number> | null;
  confidenceLabel?: string | null;
  provenancePlain?: string | null;
  detailLines?: string[];
  cardCreatedAt?: Date;
}): SharePresentationModel {
  const isPublic = input.variant === 'public_og' || input.variant === 'public_landing';
  const product_name = input.productName.trim() || 'Shared product';
  const share_context = input.shareContext || 'productInfo';
  const context_title =
    typeof share_context === 'string' ? shareStoryHeading(share_context as ShareableItem) : 'Rveel';

  return {
    schema_version: 'share2.presentation.v1',
    variant: input.variant,
    barcode: input.barcode,
    product_name,
    brand: input.brand?.trim() || null,
    product_image_url: input.productImageUrl || null,
    share_context,
    context_headline: contextHeadlineFor(String(share_context), product_name),
    context_title,
    invitation_plain: PUBLIC_INVITE,
    stale_disclosure_plain: STALE,
    card_created_on_label: isPublic
      ? null
      : formatCardCreatedOnLabel(input.cardCreatedAt || new Date()),
    canonical_https_url: input.canonicalHttpsUrl,
    presentation_template_version: SHARE_PRESENTATION_TEMPLATE_VERSION,
    share_copy_template_version: SHARE_COPY_TEMPLATE_VERSION,
    publication_eligibility: isPublic ? 'public_teaser_only' : input.publicationEligibility,
    published_overall_score: isPublic ? null : input.publishedOverallScore ?? null,
    published_pillar_values: isPublic ? null : input.publishedPillarValues ?? null,
    confidence_label: isPublic ? null : input.confidenceLabel ?? null,
    provenance_plain: input.provenancePlain ?? null,
    detail_lines: input.detailLines || [],
  };
}

/** Fail-closed scan: public variants must never carry score numbers. */
export function assertPublicPresentationSafe(model: SharePresentationModel): string[] {
  if (model.variant === 'in_app_image') return [];
  const violations: string[] = [];
  if (model.published_overall_score != null) violations.push('published_overall_score');
  if (model.published_pillar_values != null) violations.push('published_pillar_values');
  if (model.publication_eligibility !== 'public_teaser_only') {
    violations.push('publication_eligibility');
  }
  return violations;
}
