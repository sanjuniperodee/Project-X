import { z } from 'zod';
import { Tenge } from './money';
import type { Product } from './products';

/** What the customer picked: one format plus optional extras with quantities. */
export const QuoteSelection = z.object({
  formatId: z.string().min(1),
  extras: z.record(z.string(), z.number().int().nonnegative()).default({}),
});
export type QuoteSelection = z.infer<typeof QuoteSelection>;
export type QuoteSelectionInput = z.input<typeof QuoteSelection>;

export const QuoteLine = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: Tenge,
  total: Tenge,
});
export type QuoteLine = z.infer<typeof QuoteLine>;

/**
 * Price snapshot. Stored with the project so later catalog price changes never affect a placed order.
 * `total` is what the customer pays: the lines minus `discount` (a referral code, taken off the balance).
 */
export const Quote = z.object({
  formatId: z.string(),
  lines: z.array(QuoteLine).min(1),
  /** Referral discount already subtracted from `total` and `balance`; absent on quotes without one. */
  discount: Tenge.optional(),
  total: Tenge,
  deposit: Tenge,
  balance: Tenge,
});
export type Quote = z.infer<typeof Quote>;

export class QuoteError extends Error {
  override readonly name = 'QuoteError';
}

export interface QuoteOptions {
  /** The order came with a valid referral code: the product's referral discount applies (when it is on). */
  referral?: boolean;
}

/**
 * Pure pricing function shared by the catalog, projects service and frontend: the one place where the price,
 * the deposit, the balance and the referral discount are computed.
 */
export function calculateQuote(
  product: Pick<Product, 'formats' | 'extras' | 'deposit' | 'referral'>,
  input: QuoteSelectionInput,
  options: QuoteOptions = {},
): Quote {
  const selection = QuoteSelection.parse(input);
  const format = product.formats.find((f) => f.id === selection.formatId);
  if (!format) throw new QuoteError(`Unknown format "${selection.formatId}"`);

  const lines: QuoteLine[] = [
    { id: format.id, name: format.name, quantity: 1, unitPrice: format.price, total: format.price },
  ];

  for (const [extraId, quantity] of Object.entries(selection.extras)) {
    if (quantity === 0) continue;
    const extra = product.extras.find((e) => e.id === extraId);
    if (!extra) throw new QuoteError(`Unknown extra "${extraId}"`);
    if (quantity > extra.maxQuantity) {
      throw new QuoteError(`"${extra.name}": maximum quantity is ${extra.maxQuantity}`);
    }
    lines.push({
      id: extra.id,
      name: extra.name,
      quantity,
      unitPrice: extra.unitPrice,
      total: extra.unitPrice * quantity,
    });
  }

  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  const deposit = Math.min(product.deposit, subtotal);
  // Off the balance only: the deposit stays whole, the balance never goes below zero.
  const discount = options.referral && product.referral?.enabled ? Math.min(product.referral.discount, subtotal - deposit) : 0;
  const total = subtotal - discount;
  return { formatId: format.id, lines, ...(discount > 0 ? { discount } : {}), total, deposit, balance: total - deposit };
}
