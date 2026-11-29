import type { Answers } from './fields';
import type { Product } from './products';
import type { Quote } from './quote';

/**
 * The deadline for invited friends: how long the owner can wait for their stories and still get the printed
 * product by the event. Pure functions shared by the projects service (invite page) and the frontend (workspace).
 *
 * Kazakhstan is on UTC+5 all year (one zone since March 2024). The offset is fixed here instead of relying on the
 * tz database of the server or the browser, so every app shows the same hour.
 */
export const ALMATY_UTC_OFFSET_HOURS = 5;
/** Friends write until this hour (Almaty) on the last day. */
export const CONTRIBUTION_DEADLINE_HOUR = 18;
/** One day for the layout after the materials, one day of buffer for late friends and the owner's review. */
export const CONTRIBUTION_DEADLINE_SLACK_DAYS = 2;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The event the product is for: the owner's answer to the date field with `role: 'eventDate'`. */
export function eventDateOf(product: Pick<Product, 'steps'>, answers: Answers): string | null {
  for (const step of product.steps) {
    if (step.audience !== 'owner') continue;
    for (const field of step.fields) {
      if (field.type !== 'date' || field.role !== 'eventDate') continue;
      const value = answers[step.id]?.[field.id];
      if (typeof value === 'string' && ISO_DATE.test(value)) return value;
    }
  }
  return null;
}

/** Days from the approved layout to delivery for this order: the fastest extra in the quote (express) wins. */
export function productionDaysFor(product: Pick<Product, 'productionDays' | 'extras'>, quote: Pick<Quote, 'lines'>): number {
  let days = product.productionDays;
  for (const extra of product.extras) {
    if (extra.productionDays === undefined) continue;
    if (quote.lines.some((line) => line.id === extra.id && line.quantity > 0)) days = Math.min(days, extra.productionDays);
  }
  return days;
}

/**
 * Event date − production days − 1 day for the layout − 1 day of buffer, at 18:00 Almaty.
 * Null without an event date, or once that moment has passed (nothing to promise then).
 */
export function contributionDeadline(eventDate: string | null, productionDays: number, now: Date = new Date()): Date | null {
  const match = eventDate ? ISO_DATE.exec(eventDate) : null;
  if (!match) return null;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const deadline = new Date(
    Date.UTC(y, m - 1, d - productionDays - CONTRIBUTION_DEADLINE_SLACK_DAYS, CONTRIBUTION_DEADLINE_HOUR - ALMATY_UTC_OFFSET_HOURS),
  );
  if (Number.isNaN(deadline.getTime()) || deadline.getTime() <= now.getTime()) return null;
  return deadline;
}

/** The whole thing for a project: its event date, its production speed. */
export function projectContributionDeadline(
  product: Pick<Product, 'steps' | 'productionDays' | 'extras'>,
  project: { answers: Answers; quote: Pick<Quote, 'lines'> },
  now: Date = new Date(),
): Date | null {
  return contributionDeadline(eventDateOf(product, project.answers), productionDaysFor(product, project.quote), now);
}

const WEEKDAYS_GENITIVE = ['воскресенья', 'понедельника', 'вторника', 'среды', 'четверга', 'пятницы', 'субботы'];
const MONTHS_GENITIVE = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** «12 декабря» for an ISO date (the calendar day as written, no time zone involved). */
export function formatDayMonth(isoDate: string): string {
  const match = ISO_DATE.exec(isoDate);
  if (!match) return isoDate;
  return `${Number(match[3])} ${MONTHS_GENITIVE[Number(match[2]) - 1] ?? ''}`.trim();
}

/** The Almaty calendar day `days` after `now`, as an ISO date. */
export function almatyDateAfter(days: number, now: Date = new Date()): string {
  return new Date(almaty(now).getTime() + days * DAY).toISOString().slice(0, 10);
}

/** The moment as Almaty wall-clock fields (read with getUTC*). */
function almaty(date: Date): Date {
  return new Date(date.getTime() + ALMATY_UTC_OFFSET_HOURS * HOUR);
}

function time(local: Date): string {
  return `${local.getUTCHours()}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
}

/** «до четверга, 3 декабря, 18:00» — reads right whenever it is read (for messages that stay in a chat). */
export function formatDeadline(deadline: Date): string {
  const local = almaty(deadline);
  return `до ${WEEKDAYS_GENITIVE[local.getUTCDay()]}, ${local.getUTCDate()} ${MONTHS_GENITIVE[local.getUTCMonth()]}, ${time(local)}`;
}

/** Almaty calendar days from `now` to the deadline: 0 — today, 1 — tomorrow. */
export function deadlineDaysLeft(deadline: Date, now: Date = new Date()): number {
  const day = (date: Date) => Math.floor(almaty(date).getTime() / DAY);
  return day(deadline) - day(now);
}

/** «сегодня до 18:00», «завтра до 18:00», otherwise the full date. */
export function formatDeadlineRelative(deadline: Date, now: Date = new Date()): string {
  const left = deadlineDaysLeft(deadline, now);
  if (left === 0) return `сегодня до ${time(almaty(deadline))}`;
  if (left === 1) return `завтра до ${time(almaty(deadline))}`;
  return formatDeadline(deadline);
}

/** Time for the «последний день» reminder: at most a day to go. */
export function isDeadlineClose(deadline: Date, now: Date = new Date()): boolean {
  const left = deadline.getTime() - now.getTime();
  return left > 0 && left <= DAY;
}
