/**
 * Product-intake celebration — separate from EA admitted_visible semantics.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PRODUCT_INTAKE_CELEBRATED_KEY } from './types';

export const PRODUCT_INTAKE_RECEIVED_COPY = {
  title: 'You found a missing piece!',
  body: "Thanks for helping us discover this product. We've received your information and it's awaiting review.",
  status: 'Product information received — not yet published',
} as const;

export function productIntakeSubmissionKey(args: { barcode: string; receiptId: string }): string {
  return `pi:${args.barcode}:${args.receiptId}`;
}

export async function hasCelebratedProductIntake(submissionKey: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(PRODUCT_INTAKE_CELEBRATED_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(submissionKey);
  } catch {
    return false;
  }
}

export async function markProductIntakeCelebrated(submissionKey: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(PRODUCT_INTAKE_CELEBRATED_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    const next = Array.isArray(list) ? list : [];
    if (!next.includes(submissionKey)) next.push(submissionKey);
    await AsyncStorage.setItem(PRODUCT_INTAKE_CELEBRATED_KEY, JSON.stringify(next.slice(-200)));
  } catch {
    // ignore
  }
}
