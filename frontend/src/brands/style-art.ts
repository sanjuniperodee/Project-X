import type { ComponentType } from 'react';
import type { ProductId } from '@px/contracts';
import { GlossyStyleCover } from './glossy/style-cover';

/** How a variant of the product's style looks (a real cover for Cover Me). Products without one show text cards. */
export type StyleArt = ComponentType<{ value: string; label: string; active: boolean; heroName?: string }>;

export const STYLE_ART: Partial<Record<ProductId, StyleArt>> = { glossy: GlossyStyleCover };
