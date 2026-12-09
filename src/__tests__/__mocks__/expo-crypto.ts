import { randomFillSync, randomUUID as nodeRandomUUID } from 'crypto';

export function getRandomValues<T extends ArrayBufferView | null>(typedArray: T): T {
  if (!typedArray) throw new TypeError('Expected an ArrayBufferView');
  randomFillSync(typedArray);
  return typedArray;
}

export function randomUUID(): string {
  return nodeRandomUUID();
}

export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' } as const;
