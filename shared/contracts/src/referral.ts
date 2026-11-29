import { z } from 'zod';
import { Tenge } from './money';

/**
 * Referral codes: one per project, printed nowhere and shown only on its online issue («Скидка 3 000 ₸ — подарок
 * от Айгерим»). Six characters a guest can read aloud and type on a phone: no 0/O, 1/I/L.
 */
export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const REFERRAL_CODE_LENGTH = 6;
const CODE = new RegExp(`^[${REFERRAL_CODE_ALPHABET}]{${REFERRAL_CODE_LENGTH}}$`);

/** Cyrillic letters that look like Latin ones: a code typed on a Russian keyboard still works. */
const LOOKALIKES: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', Р: 'P', С: 'C', Т: 'T', Х: 'X', У: 'Y', З: '3',
};

/** "k7m-p3q " → "K7MP3Q"; null when it cannot be a code. */
export function normalizeReferralCode(raw: string): string | null {
  const code = raw
    .toLocaleUpperCase('ru-RU')
    .replace(/[\s\-_.]/g, '')
    .replace(/[А-ЯЁ]/g, (ch) => LOOKALIKES[ch] ?? ch);
  return CODE.test(code) ? code : null;
}

/** What a guest sees about a code: how much it takes off and whose issue it comes from. */
export const ReferralOffer = z.object({
  code: z.string(),
  discount: Tenge,
  /** The hero of the referring issue in the genitive, for «подарок от Айгерим». */
  from: z.string(),
});
export type ReferralOffer = z.infer<typeof ReferralOffer>;

/** The order a referral came from, for the back office: «по рекомендации Айгерим». */
export const ReferredBy = z.object({
  id: z.string(),
  subject: z.string(),
});
export type ReferredBy = z.infer<typeof ReferredBy>;
