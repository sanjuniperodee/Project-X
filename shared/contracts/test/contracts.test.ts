import { describe, expect, it } from 'vitest';
import { calculateQuote, canTransition, formatTenge, normalizeReferralCode, QuoteError, textToneOf, validateStep, type WizardStep } from '../src';
import { WizardStep as WizardStepSchema } from '../src';

const product = {
  deposit: 10_000,
  formats: [{ id: 'a4-24', name: 'A4, 24 стр.', description: '', price: 25_000, specs: [], recommended: false }],
  extras: [{ id: 'copy', name: 'Доп. экземпляр', description: '', unitPrice: 7_000, maxQuantity: 5 }],
};

describe('calculateQuote', () => {
  it('sums format and extras and splits deposit / balance', () => {
    const quote = calculateQuote(product, { formatId: 'a4-24', extras: { copy: 3 } });
    expect(quote.total).toBe(46_000);
    expect(quote.deposit).toBe(10_000);
    expect(quote.balance).toBe(36_000);
    expect(quote.lines).toHaveLength(2);
  });

  it('rejects unknown formats and quantities above the limit', () => {
    expect(() => calculateQuote(product, { formatId: 'nope' })).toThrow(QuoteError);
    expect(() => calculateQuote(product, { formatId: 'a4-24', extras: { copy: 6 } })).toThrow(QuoteError);
  });

  describe('referral discount', () => {
    const withReferral = { ...product, referral: { enabled: true, discount: 3_000 } };

    it('comes off the balance, never off the deposit', () => {
      const quote = calculateQuote(withReferral, { formatId: 'a4-24', extras: { copy: 1 } }, { referral: true });
      expect(quote.discount).toBe(3_000);
      expect(quote.total).toBe(29_000);
      expect(quote.deposit).toBe(10_000);
      expect(quote.balance).toBe(19_000);
      // The lines keep the full prices: the discount is its own figure.
      expect(quote.lines.reduce((sum, line) => sum + line.total, 0)).toBe(32_000);
    });

    it('is absent without a code, when the product has it off or has none', () => {
      for (const quote of [
        calculateQuote(withReferral, { formatId: 'a4-24' }),
        calculateQuote({ ...product, referral: { enabled: false, discount: 3_000 } }, { formatId: 'a4-24' }, { referral: true }),
        calculateQuote(product, { formatId: 'a4-24' }, { referral: true }),
      ]) {
        expect(quote.discount).toBeUndefined();
        expect(quote.total).toBe(25_000);
        expect(quote.balance).toBe(15_000);
      }
    });

    it('never takes the balance below zero', () => {
      const big = { ...product, referral: { enabled: true, discount: 50_000 } };
      const quote = calculateQuote(big, { formatId: 'a4-24' }, { referral: true });
      expect(quote).toMatchObject({ discount: 15_000, total: 10_000, deposit: 10_000, balance: 0 });
    });
  });
});

describe('normalizeReferralCode', () => {
  it('accepts what a guest types: lower case, spaces, dashes, Cyrillic look-alikes', () => {
    expect(normalizeReferralCode('k7m-p3q ')).toBe('K7MP3Q');
    expect(normalizeReferralCode(' ам2 ВХС')).toBe('AM2BXC');
  });

  it('rejects anything that cannot be a code', () => {
    expect(normalizeReferralCode('')).toBeNull();
    expect(normalizeReferralCode('K7MP3')).toBeNull();
    expect(normalizeReferralCode('K7MP3QZ')).toBeNull();
    // 0, O, 1, I, L are never in a code.
    expect(normalizeReferralCode('K7MP3O')).toBeNull();
    expect(normalizeReferralCode('K7MP31')).toBeNull();
  });
});

describe('validateStep', () => {
  const step: WizardStep = WizardStepSchema.parse({
    id: 'hero',
    title: 'Герой',
    audience: 'owner',
    fields: [
      { id: 'name', type: 'text', label: 'Имя', required: true },
      { id: 'mood', type: 'choice', label: 'Настроение', options: [{ value: 'bold', label: 'Дерзко' }] },
      {
        id: 'friends',
        type: 'list',
        label: 'Друзья',
        itemLabel: 'Друг',
        addLabel: 'Добавить',
        fields: [{ id: 'name', type: 'text', label: 'Имя', required: true }],
      },
    ],
  });

  it('allows empty required fields in draft mode', () => {
    expect(validateStep(step, {}, 'draft').ok).toBe(true);
  });

  it('reports dot-path errors in final mode', () => {
    const result = validateStep(step, { friends: [{ name: '' }] }, 'final');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.name).toBeDefined();
      expect(result.errors['friends.0.name']).toBeDefined();
    }
  });

  it('strips unknown keys', () => {
    const result = validateStep(step, { name: 'Айгерим', hack: 1 }, 'final');
    expect(result.ok && result.data).toEqual({ name: 'Айгерим', mood: '', friends: [] });
  });
});

describe('project lifecycle', () => {
  it('only allows declared transitions', () => {
    expect(canTransition('draft', 'deposit_paid')).toBe(true);
    expect(canTransition('draft', 'paid')).toBe(false);
    expect(canTransition('delivered', 'cancelled')).toBe(false);
  });
});

it('formats tenge', () => {
  expect(formatTenge(25000)).toBe('25 000 ₸');
});

describe('choice fields with a role and an order', () => {
  const step = WizardStepSchema.parse({
    id: 'issue',
    title: 'Подача',
    audience: 'owner',
    fields: [
      { id: 'voice', type: 'choice', role: 'textTone', label: 'Тон', options: [{ value: 'warm', label: 'Тёплый', description: 'С любовью' }] },
      { id: 'order', type: 'choice', multiple: true, ordered: true, label: 'Порядок', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      { id: 'plain', type: 'choice', label: 'Старое поле', options: [{ value: 'x', label: 'X' }] },
    ],
  });

  it('stay backward compatible: fields without the new keys parse as before', () => {
    const plain = step.fields[2]!;
    expect(plain.type === 'choice' && plain.ordered).toBe(false);
    expect(plain.type === 'choice' ? plain.role : 'not a choice').toBeUndefined();
  });

  it('keep the order of the picks', () => {
    const result = validateStep(step, { order: ['b', 'a'] }, 'draft');
    expect(result.ok && result.data.order).toEqual(['b', 'a']);
  });

  it('give the chosen tone with its description, or nothing', () => {
    expect(textToneOf({ steps: [step] }, { issue: { voice: 'warm' } })).toEqual({ label: 'Тёплый', description: 'С любовью' });
    expect(textToneOf({ steps: [step] }, { issue: {} })).toBeUndefined();
  });
});
