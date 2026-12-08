/**
 * Native product-intake feature gate — production-default OFF.
 *
 * RED dependency: segregated candidate intake for UAT only. Does not authorise
 * canonical product publication, source-precedence changes, or EA admission.
 *
 * Enable only with explicit EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE=1.
 * Store/public runtimes must keep this unset/0 until founder release approval.
 */

import { isStoreReleaseRuntime } from './scoreDiagnostics';

export const NATIVE_PRODUCT_INTAKE_ENV_KEY = 'EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE';

/** Client entitlement. Missing/unset/any value other than '1' → OFF. */
export function isNativeProductIntakeEnabled(): boolean {
  return process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE === '1';
}

/**
 * Store/public builds must never ship the intake CTA entitled without founder
 * release approval of this RED pathway.
 */
export function assertNativeProductIntakeReleaseSafe(): void {
  if (!isStoreReleaseRuntime()) return;
  if (process.env.EXPO_PUBLIC_NATIVE_PRODUCT_INTAKE === '1') {
    throw new Error(
      '[MVP] Native product intake must not be entitled in a store/public release until founder-approved for shipping'
    );
  }
}
