import { normalizeReferralCode } from '@px/contracts';
import { describe, expect, it } from 'vitest';
import { generateReferralCode } from '../src/domain/keys';
import { assertReferralAllowed, ProjectRuleViolation } from '../src/domain/project';

const digits = (phone: string) => phone.replace(/\D/g, '');
const referrer = { productId: 'glossy' as const, status: 'delivered' as const, customer: { name: 'Динара', phone: '+77012345678' } };
const order = (phone: string, productId: 'glossy' | 'shezhire' = 'glossy') => ({ productId, customer: { phone } });

describe('referral codes', () => {
  it('are six typeable characters that survive normalisation', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateReferralCode();
      expect(normalizeReferralCode(code.toLowerCase())).toBe(code);
    }
  });

  it('take a paid issue of the same product from another customer', () => {
    expect(() => assertReferralAllowed(referrer, order('+77770001122'), digits)).not.toThrow();
    expect(() => assertReferralAllowed({ ...referrer, status: 'paid' }, order('+77770001122'), digits)).not.toThrow();
  });

  it('refuse the referrer’s own code', () => {
    expect(() => assertReferralAllowed(referrer, order('+77012345678'), digits)).toThrow(/вашего же журнала/);
  });

  it('refuse an unknown code, an unpaid or cancelled issue and another product', () => {
    for (const [r, o] of [
      [null, order('+77770001122')],
      [{ ...referrer, status: 'awaiting_approval' as const }, order('+77770001122')],
      [{ ...referrer, status: 'cancelled' as const }, order('+77770001122')],
      [referrer, order('+77770001122', 'shezhire')],
    ] as const) {
      expect(() => assertReferralAllowed(r, o, digits)).toThrow(ProjectRuleViolation);
    }
  });
});
