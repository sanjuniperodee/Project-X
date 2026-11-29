import { almatyDateAfter, eventDateOf } from './contribution-deadline';
import type { Answers } from './fields';
import type { Product, ProductExtra } from './products';
import type { ProjectStatus } from './projects';
import { quoteQuantity, type Quote } from './quote';

/**
 * What the workspace offers next to the balance payment, once the layout is approved: a copy for every friend who
 * wrote, the gift box, express production when the event date needs it. Pure functions shared by the projects
 * service (which accepts the extras) and the frontend (which shows the offer and its live total, see withExtras).
 */

/** Extras can still change: the layout is being decided or approved and the balance is not paid yet. */
export function extrasOpen(project: { status: ProjectStatus; paidAmount: number; quote: Pick<Quote, 'total'> }): boolean {
  return project.status === 'awaiting_approval' && project.paidAmount < project.quote.total;
}

/** An order approved now and made in `productionDays` arrives by the event (on its day at the latest). */
export function arrivesBy(eventDate: string, productionDays: number, now: Date = new Date()): boolean {
  return almatyDateAfter(productionDays, now) <= eventDate;
}

export interface BalanceOffer {
  /** One copy per friend who wrote: `contributors` friends, the quantity starts at `suggested`. */
  copies: { extra: ProductExtra; contributors: number; suggested: number } | null;
  /** Yes/no extras the order has none of yet. */
  toggles: ProductExtra[];
  /** Express production, offered only when the normal speed misses the event and express makes it. */
  express: { extra: ProductExtra; eventDate: string } | null;
}

export function balanceOffer(
  product: Pick<Product, 'steps' | 'extras' | 'productionDays' | 'balanceUpsell'>,
  project: { status: ProjectStatus; paidAmount: number; quote: Quote; answers: Answers; contributions: readonly unknown[] },
  now: Date = new Date(),
): BalanceOffer | null {
  if (!extrasOpen(project)) return null;
  const upsell = product.balanceUpsell;
  const byId = (id: string) => product.extras.find((e) => e.id === id);

  const copyExtra = upsell?.perContributor ? byId(upsell.perContributor) : undefined;
  const contributors = project.contributions.length;
  const copies = copyExtra
    ? {
        extra: copyExtra,
        contributors,
        suggested: Math.min(copyExtra.maxQuantity, Math.max(quoteQuantity(project.quote, copyExtra.id), contributors)),
      }
    : null;

  const toggles = (upsell?.toggles ?? [])
    .map(byId)
    .filter((e): e is ProductExtra => Boolean(e) && quoteQuantity(project.quote, e!.id) === 0);

  const eventDate = eventDateOf(product, project.answers);
  const fast = product.extras
    .filter((e) => e.productionDays !== undefined && e.productionDays < product.productionDays)
    .sort((a, b) => a.productionDays! - b.productionDays!)[0];
  const express =
    fast &&
    eventDate &&
    quoteQuantity(project.quote, fast.id) === 0 &&
    !arrivesBy(eventDate, product.productionDays, now) &&
    arrivesBy(eventDate, fast.productionDays!, now)
      ? { extra: fast, eventDate }
      : null;

  if (!copies && toggles.length === 0 && !express) return null;
  return { copies, toggles, express };
}
