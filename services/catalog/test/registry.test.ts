import { describe, expect, it } from 'vitest';
import { calculateQuote, ownerSteps } from '@px/contracts';
import { ProductRegistry } from '../src/products';

describe('ProductRegistry', () => {
  const registry = new ProductRegistry();

  it('loads and validates all product definitions', () => {
    expect(registry.list().map((p) => p.id)).toEqual(['glossy', 'shezhire', 'boardgame']);
  });

  it('prices every format above the deposit', () => {
    for (const product of registry.list()) {
      for (const format of product.formats) {
        const quote = calculateQuote(product, { formatId: format.id });
        expect(quote.balance).toBeGreaterThanOrEqual(0);
        expect(quote.deposit).toBe(product.deposit);
      }
    }
  });

  it('gives Cover Me guests 3 000 ₸ off the balance by a referral code', () => {
    const glossy = registry.get('glossy')!;
    expect(glossy.referral).toEqual({ enabled: true, discount: 3_000 });
    const quote = calculateQuote(glossy, { formatId: glossy.formats[0]!.id }, { referral: true });
    expect(quote.deposit).toBe(glossy.deposit);
    expect(quote.total).toBe(glossy.formats[0]!.price - 3_000);
  });

  it('sells Cover Me guest copies cheaper from five and offers them next to the balance', () => {
    const glossy = registry.list().find((p) => p.id === 'glossy')!;
    const four = calculateQuote(glossy, { formatId: 'a4-24', extras: { 'guest-copy': 4 } });
    const five = calculateQuote(glossy, { formatId: 'a4-24', extras: { 'guest-copy': 5 } });
    expect(four.lines[1]!.unitPrice).toBe(6_000);
    expect(five.lines[1]).toMatchObject({ unitPrice: 5_000, total: 25_000 });
    expect(glossy.balanceUpsell).toEqual({ perContributor: 'guest-copy', toggles: ['gift-box'] });
    expect(glossy.reactionVideo?.offer).toMatch(/Пришлите видео/);
  });

  it('asks every product for the tone of its texts, once and without making it required', () => {
    for (const product of registry.list()) {
      const tones = ownerSteps(product).flatMap((s) => s.fields).filter((f) => (f.type === 'choice' || f.type === 'select') && f.role === 'textTone');
      expect(tones, product.id).toHaveLength(1);
      expect(tones[0]!.type === 'choice' && tones[0]!.multiple).toBe(false);
    }
    const glossyTone = registry.list()[0]!.steps.find((s) => s.id === 'issue')!.fields.find((f) => f.id === 'voice')!;
    expect(glossyTone.required).toBe(false);
  });

  it('lets the Cover Me customer arrange the issue with optional questions only', () => {
    const issue = registry.list()[0]!.steps.find((s) => s.id === 'issue')!;
    expect(issue.fields.every((f) => !f.required)).toBe(true);
    const first = issue.fields.find((f) => f.id === 'firstRubrics')!;
    expect(first.type === 'choice' && first.multiple && first.ordered).toBe(true);
  });
});
