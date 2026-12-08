/**
 * Secure local receipt credentials for unverified product-intake candidates.
 * Capability secrets only — never logged, never placed in URLs outside the
 * authorised GET receipt call, never written into product/History caches.
 */

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBackendUrl } from '../config/backendConfig';

export type ProductIntakeReceiptCredential = {
  version: 1;
  barcode: string;
  receiptId: string;
  receiptToken: string;
  /** Backend host tag so UAT / production credentials never collide. */
  envTag: string;
  savedAt: number;
};

const KEY_PREFIX = 'rveel_pi_receipt_v1:';

export function intakeEnvTag(backendUrl = getBackendUrl()): string {
  try {
    const host = backendUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '').toLowerCase();
    return host.slice(0, 80) || 'unknown';
  } catch {
    return 'unknown';
  }
}

function storageKey(barcode: string, envTag = intakeEnvTag()): string {
  return `${KEY_PREFIX}${envTag}:${barcode}`;
}

function parseCredential(raw: string, barcode: string, envTag: string): ProductIntakeReceiptCredential | null {
  try {
    const parsed = JSON.parse(raw) as ProductIntakeReceiptCredential;
    if (
      !parsed ||
      parsed.version !== 1 ||
      parsed.barcode !== barcode ||
      parsed.envTag !== envTag ||
      typeof parsed.receiptId !== 'string' ||
      !parsed.receiptId ||
      typeof parsed.receiptToken !== 'string' ||
      !parsed.receiptToken
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function readRaw(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

async function writeRaw(key: string, value: string): Promise<boolean> {
  try {
    await SecureStore.setItemAsync(key, value);
    return true;
  } catch {
    try {
      await AsyncStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
}

async function deleteRaw(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // ignore
  }
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export async function saveReceiptCredential(args: {
  barcode: string;
  receiptId: string;
  receiptToken: string;
}): Promise<boolean> {
  const envTag = intakeEnvTag();
  const payload: ProductIntakeReceiptCredential = {
    version: 1,
    barcode: args.barcode,
    receiptId: args.receiptId,
    receiptToken: args.receiptToken,
    envTag,
    savedAt: Date.now(),
  };
  return writeRaw(storageKey(args.barcode, envTag), JSON.stringify(payload));
}

export async function loadReceiptCredential(barcode: string): Promise<ProductIntakeReceiptCredential | null> {
  const envTag = intakeEnvTag();
  const raw = await readRaw(storageKey(barcode, envTag));
  if (!raw) return null;
  return parseCredential(raw, barcode, envTag);
}

export async function clearReceiptCredential(barcode: string): Promise<void> {
  await deleteRaw(storageKey(barcode));
}
