import { randomBytes, randomInt } from 'node:crypto';
import { REFERRAL_CODE_ALPHABET, REFERRAL_CODE_LENGTH } from '@px/contracts';

/**
 * Unguessable capability keys (144 bits). Owning the edit link means owning the project,
 * the invite link only lets people add contributions — like sharing links in Google Docs.
 */
export function generateKey(): string {
  return randomBytes(18).toString('base64url');
}

/**
 * A project's referral code: short enough to type from the screen («K7MP3Q»), not a capability — it grants
 * a discount, nothing about the project. Uniqueness is the database's job (the caller retries on a clash).
 */
export function generateReferralCode(): string {
  let code = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) code += REFERRAL_CODE_ALPHABET[randomInt(REFERRAL_CODE_ALPHABET.length)];
  return code;
}
