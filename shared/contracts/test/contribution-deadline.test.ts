import { describe, expect, it } from 'vitest';
import {
  contributionDeadline,
  deadlineDaysLeft,
  eventDateOf,
  formatDeadline,
  formatDeadlineRelative,
  isDeadlineClose,
  productionDaysFor,
  projectContributionDeadline,
  type WizardStep,
} from '../src';

const now = new Date('2026-11-29T06:00:00Z'); // Sunday 29 November, 11:00 in Almaty

const steps = [
  {
    id: 'hero',
    title: 'Герой',
    audience: 'owner',
    fields: [
      { id: 'birthday', type: 'date', label: 'День рождения', required: false },
      { id: 'eventDate', type: 'date', label: 'Дата праздника', required: false, role: 'eventDate' },
    ],
  },
  {
    id: 'insight',
    title: 'Инсайд',
    audience: 'contributor',
    fields: [{ id: 'eventDate', type: 'date', label: 'Не та дата', required: false, role: 'eventDate' }],
  },
] as WizardStep[];

const product = {
  steps,
  productionDays: 7,
  extras: [
    { id: 'gift-box', name: 'Коробка', description: '', unitPrice: 3_500, maxQuantity: 5 },
    { id: 'express', name: 'Срочно', description: '', unitPrice: 7_000, maxQuantity: 1, productionDays: 3 },
  ],
};
const line = (id: string) => ({ id, name: id, quantity: 1, unitPrice: 1, total: 1 });

describe('contributionDeadline', () => {
  it('is the event date minus production, a day for the layout and a day of buffer, at 18:00 Almaty', () => {
    const deadline = contributionDeadline('2026-12-12', 7, now);
    expect(deadline?.toISOString()).toBe('2026-12-03T13:00:00.000Z');
    expect(formatDeadline(deadline!)).toBe('до четверга, 3 декабря, 18:00');
  });

  it('crosses month and year boundaries', () => {
    expect(contributionDeadline('2027-01-05', 7, now)?.toISOString()).toBe('2026-12-27T13:00:00.000Z');
    expect(contributionDeadline('2026-12-02', 1, now)?.toISOString()).toBe('2026-11-29T13:00:00.000Z');
  });

  it('is null without a valid event date', () => {
    expect(contributionDeadline(null, 7, now)).toBeNull();
    expect(contributionDeadline('', 7, now)).toBeNull();
    expect(contributionDeadline('12.12.2026', 7, now)).toBeNull();
  });

  it('is null once the deadline (or the event) has passed', () => {
    expect(contributionDeadline('2026-12-07', 7, now)).toBeNull(); // deadline 28 November
    expect(contributionDeadline('2026-11-01', 7, now)).toBeNull();
    // 29 November 18:00 Almaty: still ahead in the morning, gone in the evening.
    expect(contributionDeadline('2026-12-08', 7, now)).not.toBeNull();
    expect(contributionDeadline('2026-12-08', 7, new Date('2026-11-29T13:00:00Z'))).toBeNull();
  });
});

describe('eventDateOf', () => {
  it('reads the owner field marked as the event date', () => {
    expect(eventDateOf(product, { hero: { birthday: '1995-03-01', eventDate: '2026-12-12' } })).toBe('2026-12-12');
  });

  it('ignores contributor steps and empty answers', () => {
    expect(eventDateOf(product, { hero: { birthday: '1995-03-01' }, insight: { eventDate: '2026-12-12' } })).toBeNull();
    expect(eventDateOf(product, {})).toBeNull();
  });
});

describe('productionDaysFor', () => {
  it('uses the product days, express when it is in the order', () => {
    expect(productionDaysFor(product, { lines: [line('a4-36'), line('gift-box')] })).toBe(7);
    expect(productionDaysFor(product, { lines: [line('a4-36'), line('express')] })).toBe(3);
  });

  it('moves the deadline later with express', () => {
    const project = { answers: { hero: { eventDate: '2026-12-12' } }, quote: { lines: [line('a4-36'), line('express')] } };
    const deadline = projectContributionDeadline(product, project, now);
    expect(formatDeadline(deadline!)).toBe('до понедельника, 7 декабря, 18:00');
  });
});

describe('relative wording', () => {
  const deadline = new Date('2026-11-30T13:00:00Z'); // Monday 30 November, 18:00 Almaty

  it('says today / tomorrow by the Almaty calendar', () => {
    expect(deadlineDaysLeft(deadline, now)).toBe(1);
    expect(formatDeadlineRelative(deadline, now)).toBe('завтра до 18:00');
    // 05:00 Almaty on the 30th is 00:00 UTC — already "today" in Almaty.
    expect(formatDeadlineRelative(deadline, new Date('2026-11-30T00:00:00Z'))).toBe('сегодня до 18:00');
    expect(formatDeadlineRelative(new Date('2026-12-03T13:00:00Z'), now)).toBe('до четверга, 3 декабря, 18:00');
  });

  it('is close within the last 24 hours', () => {
    expect(isDeadlineClose(deadline, now)).toBe(false); // 31 hours to go
    expect(isDeadlineClose(deadline, new Date('2026-11-29T13:00:00Z'))).toBe(true);
    expect(isDeadlineClose(deadline, new Date('2026-11-30T13:00:01Z'))).toBe(false);
  });
});
