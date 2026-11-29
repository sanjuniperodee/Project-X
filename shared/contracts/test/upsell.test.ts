import { describe, expect, it } from 'vitest';
import {
  arrivesBy,
  balanceOffer,
  calculateQuote,
  extraUnitPrice,
  extrasOpen,
  formatDayMonth,
  Product,
  QuoteError,
  withExtras,
  type ProductInput,
  type Quote,
} from '../src';

const now = new Date('2026-11-29T06:00:00Z'); // Sunday 29 November, 11:00 in Almaty

const input: ProductInput = {
  id: 'glossy',
  name: 'Cover Me',
  domain: 'coverme.kz',
  tagline: 'Журнал',
  deposit: 10_000,
  productionDays: 7,
  formats: [{ id: 'a4-24', name: 'Журнал', description: 'Журнал', price: 25_000 }],
  extras: [
    {
      id: 'guest-copy',
      name: 'Экземпляр для гостей',
      description: 'Такой же журнал',
      unitPrice: 6_000,
      maxQuantity: 20,
      priceTiers: [{ minQuantity: 5, unitPrice: 5_000 }],
    },
    { id: 'gift-box', name: 'Коробка', description: 'Коробка', unitPrice: 3_500, maxQuantity: 5 },
    { id: 'express', name: 'Срочно', description: 'Срочно', unitPrice: 7_000, maxQuantity: 1, productionDays: 3 },
  ],
  balanceUpsell: { perContributor: 'guest-copy', toggles: ['gift-box'] },
  collaboration: { enabled: false, contributorNoun: 'друзья', inviteTitle: 'x', inviteDescription: 'x' },
  steps: [
    {
      id: 'hero',
      title: 'Герой',
      audience: 'owner',
      fields: [{ id: 'eventDate', type: 'date', label: 'Дата праздника', role: 'eventDate' }],
    },
  ],
};
const product = Product.parse(input);
const guestCopy = product.extras[0]!;

describe('volume prices', () => {
  it('uses the base price below the tier and the tier price from its quantity on', () => {
    expect(extraUnitPrice(guestCopy, 1)).toBe(6_000);
    expect(extraUnitPrice(guestCopy, 4)).toBe(6_000);
    expect(extraUnitPrice(guestCopy, 5)).toBe(5_000);
    expect(extraUnitPrice(guestCopy, 20)).toBe(5_000);
    expect(extraUnitPrice({ unitPrice: 10, priceTiers: [{ minQuantity: 10, unitPrice: 6 }, { minQuantity: 3, unitPrice: 8 }] }, 12)).toBe(6);
    expect(extraUnitPrice({ unitPrice: 10, priceTiers: [{ minQuantity: 10, unitPrice: 6 }, { minQuantity: 3, unitPrice: 8 }] }, 4)).toBe(8);
  });

  it('prices the order with the tier', () => {
    const four = calculateQuote(product, { formatId: 'a4-24', extras: { 'guest-copy': 4 } });
    expect(four.total).toBe(25_000 + 24_000);
    const five = calculateQuote(product, { formatId: 'a4-24', extras: { 'guest-copy': 5 } });
    expect(five.lines[1]).toEqual({ id: 'guest-copy', name: 'Экземпляр для гостей', quantity: 5, unitPrice: 5_000, total: 25_000 });
    expect(five).toMatchObject({ total: 50_000, deposit: 10_000, balance: 40_000 });
  });

  it('refuses a tier that is never reached or not cheaper', () => {
    const bad = structuredClone(input);
    bad.extras![0]!.priceTiers = [{ minQuantity: 30, unitPrice: 5_000 }];
    expect(Product.safeParse(bad).success).toBe(false);
    bad.extras![0]!.priceTiers = [{ minQuantity: 5, unitPrice: 6_500 }];
    expect(Product.safeParse(bad).success).toBe(false);
    const unknown = structuredClone(input);
    unknown.balanceUpsell = { toggles: ['nope'] };
    expect(Product.safeParse(unknown).success).toBe(false);
  });
});

describe('withExtras', () => {
  const placed = calculateQuote(product, { formatId: 'a4-24', extras: { 'gift-box': 1 } });

  it('adds extras at catalog prices, keeps the rest and the paid deposit', () => {
    const quote = withExtras(product, placed, { 'guest-copy': 6, express: 1 });
    expect(quote.lines.map((l) => [l.id, l.quantity, l.total])).toEqual([
      ['a4-24', 1, 25_000],
      ['guest-copy', 6, 30_000],
      ['gift-box', 1, 3_500],
      ['express', 1, 7_000],
    ]);
    expect(quote).toMatchObject({ formatId: 'a4-24', total: 65_500, deposit: 10_000, balance: 55_500 });
  });

  it('keeps the referral discount of a referred order', () => {
    const referred: Quote = { ...placed, discount: 3_000, total: placed.total - 3_000, balance: placed.balance - 3_000 };
    const quote = withExtras(product, referred, { 'guest-copy': 6 });
    expect(quote).toMatchObject({ discount: 3_000, total: 25_000 + 30_000 + 3_500 - 3_000, deposit: 10_000 });
    expect(quote.balance).toBe(quote.total - 10_000);
  });

  it('keeps snapshot prices of untouched lines even when the catalog changed', () => {
    const old: Quote = {
      ...placed,
      lines: [placed.lines[0]!, { id: 'gift-box', name: 'Коробка', quantity: 1, unitPrice: 3_000, total: 3_000 }],
      total: 28_000,
      balance: 18_000,
    };
    expect(withExtras(product, old, { 'gift-box': 1, 'guest-copy': 0 }).total).toBe(28_000);
    expect(withExtras(product, old, { 'gift-box': 2 }).total).toBe(25_000 + 7_000);
  });

  it('removes an extra with 0 and refuses unknown extras and quantities over the limit', () => {
    expect(withExtras(product, placed, { 'gift-box': 0 }).lines).toHaveLength(1);
    expect(() => withExtras(product, placed, { nope: 1 })).toThrow(QuoteError);
    expect(() => withExtras(product, placed, { 'guest-copy': 21 })).toThrow(QuoteError);
    expect(() => withExtras(product, placed, { 'guest-copy': -1 })).toThrow(QuoteError);
  });
});

describe('balanceOffer', () => {
  const quote = calculateQuote(product, { formatId: 'a4-24' });
  const project = (over: Partial<Parameters<typeof balanceOffer>[1]> = {}) => ({
    status: 'awaiting_approval' as const,
    paidAmount: 10_000,
    quote,
    answers: {},
    contributions: [{}, {}, {}],
    ...over,
  });

  it('suggests a copy per friend who wrote and the gift box', () => {
    const offer = balanceOffer(product, project(), now)!;
    expect(offer.copies).toMatchObject({ contributors: 3, suggested: 3, extra: { id: 'guest-copy' } });
    expect(offer.toggles.map((e) => e.id)).toEqual(['gift-box']);
    expect(offer.express).toBeNull();
  });

  it('starts at zero without friends and keeps a bigger quantity already ordered', () => {
    expect(balanceOffer(product, project({ contributions: [] }), now)!.copies!.suggested).toBe(0);
    const ordered = calculateQuote(product, { formatId: 'a4-24', extras: { 'guest-copy': 8, 'gift-box': 1 } });
    const offer = balanceOffer(product, project({ quote: ordered }), now)!;
    expect(offer.copies!.suggested).toBe(8);
    expect(offer.toggles).toEqual([]);
  });

  it('offers express only when the normal speed misses the event and express makes it', () => {
    const on = (eventDate: string) => balanceOffer(product, project({ answers: { hero: { eventDate } } }), now)!.express;
    expect(on('2026-12-06')).toBeNull(); // 7 days: arrives on the day
    expect(on('2026-12-05')).toMatchObject({ eventDate: '2026-12-05', extra: { id: 'express' } });
    expect(on('2026-12-02')).toMatchObject({ extra: { id: 'express' } }); // 3 days: just in time
    expect(on('2026-12-01')).toBeNull(); // even express is late
    const withExpress = calculateQuote(product, { formatId: 'a4-24', extras: { express: 1 } });
    expect(balanceOffer(product, project({ quote: withExpress, answers: { hero: { eventDate: '2026-12-04' } } }), now)!.express).toBeNull();
  });

  it('offers nothing once the balance is paid or outside the approval', () => {
    expect(balanceOffer(product, project({ paidAmount: 25_000 }), now)).toBeNull();
    expect(balanceOffer(product, project({ status: 'paid' }), now)).toBeNull();
    expect(balanceOffer(product, project({ status: 'in_design' }), now)).toBeNull();
    expect(extrasOpen({ status: 'awaiting_approval', paidAmount: 10_000, quote })).toBe(true);
    expect(extrasOpen({ status: 'printing', paidAmount: 25_000, quote })).toBe(false);
  });
});

describe('dates', () => {
  it('formats the event day and counts Almaty days', () => {
    expect(formatDayMonth('2026-12-12')).toBe('12 декабря');
    expect(arrivesBy('2026-12-06', 7, now)).toBe(true);
    expect(arrivesBy('2026-12-05', 7, now)).toBe(false);
    // 00:30 in Almaty is already the next day there, while it is still the 29th in UTC.
    expect(arrivesBy('2026-12-06', 7, new Date('2026-11-29T18:30:00Z'))).toBe(true);
    expect(arrivesBy('2026-12-06', 7, new Date('2026-11-29T19:30:00Z'))).toBe(false);
  });
});
