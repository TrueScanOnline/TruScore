/**
 * Result contribution actions from existing publication lanes.
 * Consumers never see these predicates. Assessment truth is the only invitation source.
 */

import type { Product } from '../types/product';

export type ContributionEntryContext =
  | 'ingredients'
  | 'nutrition'
  | 'origins'
  | 'packetClaims'
  | 'certifications';

export const CONTRIBUTION_NOTICE_ADDED = 'Your contribution has been added.';
export const CONTRIBUTION_NOTICE_SAVED =
  'We couldn’t submit this yet. Your contribution has been saved on this device so you can try again.';

/** Truthful, non-secret failure copy when the authority returns a known policy rejection. */
export function contributionAuthorityFailureNotice(reason?: string | null): string {
  const code = (reason || '').trim();
  if (code === 'mvp_preselected_only_photo_upload_forbidden') {
    return 'Rveel is not accepting contribution photos from this device yet. Your draft stays on this device.';
  }
  if (
    code === 'mvp_preselected_only_evidence_action_forbidden' ||
    code === 'mvp_preselected_only_evidence_submit_forbidden'
  ) {
    return 'Rveel is not accepting this kind of contribution from this device yet. Your draft stays on this device.';
  }
  if (code === 'manual_text_not_finalized' || code.startsWith('manual_text_')) {
    return 'The contribution could not be finalised with the authority. Your draft stays on this device.';
  }
  return CONTRIBUTION_NOTICE_SAVED;
}
export const PACKET_INFORMATION_ADD = 'Add packet information';
export const PACKET_INFORMATION_UPDATE = 'Update packet claims or certifications';
export const PACKET_ABSENCE_CONSUMER_COPY =
  'I checked the pack and couldn’t find a relevant claim or certification.';
/** Admitted absence as product state. The first-person sentence stays on the contribution form. */
export const PACKET_ABSENCE_PRODUCT_STATE = 'No relevant claim or certification was found on the pack.';
export const CONTRIBUTION_NOTICE_PARTIAL = 'Only part of your contribution was added.';

export type OriginsContributionAction = 'add' | 'complete' | 'update';
export type AssessedContributionAction = 'add' | 'update';

export type ResultContributionActions = {
  addNutrition: boolean;
  addIngredients: boolean;
  updateNutrition: boolean;
  updateIngredients: boolean;
  originsAction: OriginsContributionAction | null;
  packetClaimsAction: AssessedContributionAction | null;
  certificationsAction: AssessedContributionAction;
  /** One consumer entry for packet claims and certifications. */
  packetInformationAction: AssessedContributionAction | null;
};

/** Current Result already shows an admitted packet contribution. */
export function admittedPacketContributionRepresented(product: Product): boolean {
  return (
    (product.rveelGovernedPacketClaims || []).length > 0 ||
    (product.rveelGovernedCertifications || []).length > 0 ||
    product.rveelPacketAbsenceEstablished === true
  );
}

export function resultContributionActions(product: Product): ResultContributionActions {
  const publication = product._publication;
  const certifications = Array.isArray(product.certifications) ? product.certifications : [];
  const governedCertifications = product.rveelGovernedCertifications || [];
  const hasCertifications = certifications.length > 0 || governedCertifications.length > 0;
  const certificationsAction: AssessedContributionAction = hasCertifications ? 'update' : 'add';

  if (!publication || publication.settled !== true) {
    return {
      addNutrition: false,
      addIngredients: false,
      updateNutrition: false,
      updateIngredients: false,
      originsAction: null,
      packetClaimsAction: null,
      certificationsAction,
      packetInformationAction: null,
    };
  }

  const nutritionResolved = publication.body.assessmentLanes.nutrition === 'resolved';
  const ingredientResolved =
    publication.transparency.assessmentLanes.ingredient_clarity === 'resolved';
  const origins = publication.transparency.assessmentLanes.origins;
  const transparencyRated = publication.transparency.publicationStatus === 'rated';
  const packetAssessed = publication.claims.assessmentLanes.packet === 'assessed';

  let originsAction: OriginsContributionAction;
  if (origins === 'resolved') {
    originsAction = 'update';
  } else if (ingredientResolved && transparencyRated) {
    originsAction = 'complete';
  } else {
    originsAction = 'add';
  }

  return {
    addNutrition: !nutritionResolved,
    addIngredients: !ingredientResolved,
    updateNutrition: nutritionResolved,
    updateIngredients: ingredientResolved,
    originsAction,
    packetClaimsAction: packetAssessed ? 'update' : 'add',
    certificationsAction,
    packetInformationAction: packetAssessed ? 'update' : 'add',
  };
}
