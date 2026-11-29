'use client';

import type { ProductId } from '@px/contracts';

/**
 * The referral code a guest brought from an online issue, kept on the device until they order: they may
 * look around the brand's site first and come to the order form later. Expires after 30 days.
 */
const KEY = 'px-referral';
const TTL = 30 * 24 * 3600 * 1000;

type Stored = Partial<Record<ProductId, { code: string; savedAt: number }>>;

function read(): Stored {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Stored) ?? {};
  } catch {
    return {};
  }
}

function write(value: Stored) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the code still travels in the link.
  }
}

export function rememberReferral(productId: ProductId, code: string) {
  write({ ...read(), [productId]: { code, savedAt: Date.now() } });
}

export function recallReferral(productId: ProductId): string | null {
  const found = read()[productId];
  return found && Date.now() - found.savedAt < TTL ? found.code : null;
}

export function forgetReferral(productId: ProductId) {
  const stored = read();
  delete stored[productId];
  write(stored);
}
