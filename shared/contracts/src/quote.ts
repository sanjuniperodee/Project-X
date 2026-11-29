import { z } from 'zod';
import { Tenge } from './money';
import type { Product, ProductExtra } from './products';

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


/** Price of one piece of an extra at this quantity: the highest volume tier reached, else the base price. */
export function extraUnitPrice(extra: Pick<ProductExtra, 'unitPrice' | 'priceTiers'>, quantity: number): number {
  let price = extra.unitPrice;
  let reached = 0;
  for (const tier of extra.priceTiers ?? []) {
    if (quantity >= tier.minQuantity && tier.minQuantity > reached) {
      price = tier.unitPrice;
      reached = tier.minQuantity;
    }
  }
  return price;
}

/** Quote line for `quantity` pieces of an extra at today's catalog price (volume tiers included). */
function extraLine(extra: ProductExtra, quantity: number): QuoteLine {
  if (!Number.isInteger(quantity) || quantity < 0) throw new QuoteError(`"${extra.name}": invalid quantity`);
  if (quantity > extra.maxQuantity) {
    throw new QuoteError(`"${extra.name}": maximum quantity is ${extra.maxQuantity}`);
  }
  const unitPrice = extraUnitPrice(extra, quantity);
  return { id: extra.id, name: extra.name, quantity, unitPrice, total: unitPrice * quantity };
}

function findExtra(product: Pick<Product, 'extras'>, extraId: string): ProductExtra {
  const extra = product.extras.find((e) => e.id === extraId);
  if (!extra) throw new QuoteError(`Unknown extra "${extraId}"`);
  return extra;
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
    lines.push(extraLine(findExtra(product, extraId), quantity));
  }

  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  const deposit = Math.min(product.deposit, subtotal);
  // Off the balance only: the deposit stays whole, the balance never goes below zero.
  const discount = options.referral && product.referral?.enabled ? Math.min(product.referral.discount, subtotal - deposit) : 0;
  const total = subtotal - discount;
  return { formatId: format.id, lines, ...(discount > 0 ? { discount } : {}), total, deposit, balance: total - deposit };
}

/** Quantity of an extra in the order (0 when it is not there). */
export function quoteQuantity(quote: Pick<Quote, 'lines' | 'formatId'>, extraId: string): number {
  return quote.lines.find((line) => line.id === extraId && line.id !== quote.formatId)?.quantity ?? 0;
}

/**
 * The placed order with some extras changed (the offer next to the balance payment). `changes` maps an extra to
 * its new quantity (0 removes it). The format and the untouched extras keep their snapshot prices; a changed extra
 * is priced from the catalog now, volume tier included. The deposit stays as it was paid. The one place the order
 * total changes after the order is placed: the workspace, the Kaspi invoice and the back office all read it.
 */
export function withExtras(product: Pick<Product, 'extras'>, quote: Quote, changes: Record<string, number>): Quote {
  const extras = new Map(quote.lines.filter((line) => line.id !== quote.formatId).map((line) => [line.id, line]));
  for (const [extraId, quantity] of Object.entries(changes)) {
    const extra = findExtra(product, extraId);
    if (quoteQuantity(quote, extraId) === quantity) continue;
    if (quantity === 0) extras.delete(extraId);
    else extras.set(extraId, extraLine(extra, quantity));
  }
  const order = (id: string) => {
    const at = product.extras.findIndex((e) => e.id === id);
    return at < 0 ? product.extras.length : at;
  };
  const format = quote.lines.filter((line) => line.id === quote.formatId);
  const lines = [...format, ...[...extras.values()].sort((a, b) => order(a.id) - order(b.id))];
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  // A referral discount given at the order stays: still off the balance only, never below zero.
  const discount = Math.min(quote.discount ?? 0, Math.max(0, subtotal - quote.deposit));
  const total = subtotal - discount;
  return { formatId: quote.formatId, lines, ...(discount > 0 ? { discount } : {}), total, deposit: quote.deposit, balance: total - quote.deposit };
}
