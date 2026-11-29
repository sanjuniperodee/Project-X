/**
 * @px/contracts — the single source of truth for data exchanged between
 * Project-X services and the frontend. Contains only schemas and pure functions.
 *
 * `z` is re-exported so every consumer uses the same zod instance.
 */
export { z } from 'zod';

export * from './money';
export * from './fields';
export * from './validation';
export * from './products';
export * from './quote';
export * from './referral';
export * from './drafts';
export * from './layouts';
export * from './projects';
export * from './contribution-deadline';
export * from './upsell';
export * from './payments';
export * from './media';
export * from './events';
export * from './errors';
export * from './sales';
export * from './admin';
export * from './interview';
export * from './interview-script';
export * from './voice';
export * from './template-draft';
export * from './names';
