/**
 * Result contribution actions from existing publication lanes.
 * Consumers never see these predicates. Assessment truth is the only invitation source.
 *
 * Pillar curtains invite Add only for genuinely missing information (not represented on
 * Result cards / OFF). Represented information is corrected via Product Cards.
 */

import {
  nutritionEnergyDisplaySource,
  nutritionRowDisplaySource,
} from '../communityAgreement/communityMarkers';
import {
  productOriginsCardShowsEmptyState,
} from '../components/productOriginsCardCopy';
import {
  productOriginsCardPresentation,
  projectOriginConsumerLines,
} from '../origins/productOriginsCard';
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

const NUTRITION_DISPLAY_ROWS = [
  'energy-kcal',
  'fat',
  'saturated-fat',
  'carbohydrates',
  'sugars',
  'fiber',
  'proteins',
  'sodium',
] as const;

/** Current Result already shows an admitted packet contribution. */
export function admittedPacketContributionRepresented(product: Product): boolean {
  return (
    (product.rveelGovernedPacketClaims || []).length > 0 ||
    (product.rveelGovernedCertifications || []).length > 0 ||
    product.rveelPacketAbsenceEstablished === true
  );
}

/** Nutrition panel already shows valid OFF/community values (card presentation contract). */
export function nutritionInformationRepresented(product: Product): boolean {
  for (const rowKey of NUTRITION_DISPLAY_ROWS) {
    const source = nutritionRowDisplaySource(
      rowKey,
      product.nutriments,
      product.rveelGovernedNutrimentKeys
    );
    if (source.kind !== 'absent') return true;
  }
  const energy = nutritionEnergyDisplaySource(
    product.nutriments,
    product.rveelGovernedNutrimentKeys
  );
  return energy.kind !== 'absent';
}

/** Ingredients text already shown on Result (governed or OFF). */
export function ingredientsInformationRepresented(product: Product): boolean {
  const governed = String(product.rveelGovernedIngredientsText || '').trim();
  if (governed) return true;
  const off =
    String(product.ingredients_text || '').trim() ||
    String(product.ingredients_text_en || '').trim();
  return off.length > 0;
}

/** Product Origins card already shows OFF country and/or governed origin lines. */
export function originsInformationRepresented(product: Product): boolean {
  const card = productOriginsCardPresentation(product);
  return !productOriginsCardShowsEmptyState({
    offCountry: card.offCountry,
    consumerLineCount: projectOriginConsumerLines(card.facts).length,
  });
}

/** Packet claims / certifications / established absence already on Result. */
export function packetInformationRepresented(product: Product): boolean {
  const certifications = Array.isArray(product.certifications) ? product.certifications : [];
  return admittedPacketContributionRepresented(product) || certifications.length > 0;
}

export function resultContributionActions(product: Product): ResultContributionActions {
  const publication = product._publication;
  const certifications = Array.isArray(product.certifications) ? product.certifications : [];
  const governedCertifications = product.rveelGovernedCertifications || [];
  const hasCertifications = certifications.length > 0 || governedCertifications.length > 0;
  const certificationsAction: AssessedContributionAction = hasCertifications ? 'update' : 'add';
  const nutritionShown = nutritionInformationRepresented(product);
  const ingredientsShown = ingredientsInformationRepresented(product);
  const originsShown = originsInformationRepresented(product);
  const packetShown = packetInformationRepresented(product);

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
  // Represented origins are corrected on the Product Origins card — never invited as Add.
  if (originsShown || origins === 'resolved') {
    originsAction = 'update';
  } else if (ingredientResolved && transparencyRated) {
    originsAction = 'complete';
  } else {
    originsAction = 'add';
  }

  return {
    // Add only when the Nutrition card has nothing valid to show.
    addNutrition: !nutritionShown && !nutritionResolved,
    addIngredients: !ingredientsShown && !ingredientResolved,
    updateNutrition: nutritionShown || nutritionResolved,
    updateIngredients: ingredientsShown || ingredientResolved,
    originsAction,
    packetClaimsAction: packetShown || packetAssessed ? 'update' : 'add',
    certificationsAction,
    packetInformationAction: packetShown || packetAssessed ? 'update' : 'add',
  };
}
