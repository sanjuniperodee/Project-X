import { describe, expect, it } from 'vitest';
import { Materials } from '../src/domain/materials';
import { arrangement, DEFAULT_ORDER } from '../src/templates/glossy-plan';
import * as f from './fixtures/materials';

const materials = (issue: Record<string, unknown> = {}) => new Materials(f.products.glossy, { hero: { heroName: 'Айгерим' }, issue });

describe('arrangement with the art direction’s highlights', () => {
  it('keeps the default order without highlights', () => {
    expect(arrangement(materials()).order).toEqual([...DEFAULT_ORDER]);
    expect(arrangement(materials(), { highlights: [] }).order).toEqual([...DEFAULT_ORDER]);
  });

  it('sets the highlights right after the interview, in the model’s order', () => {
    const order = arrangement(materials(), { highlights: ['places', 'bag', 'rules'] }).order;
    const i = order.indexOf('interview');
    expect(order.slice(i + 1, i + 4)).toEqual(['places', 'bag', 'rules']);
    expect(order.at(-1)).toBe('letter');
    expect(new Set(order).size).toBe(DEFAULT_ORDER.length);
  });

  it('takes three at most and ignores unknown, duplicate and unmovable ids', () => {
    const order = arrangement(materials(), { highlights: ['letter', 'photos', 'nonsense', 'people', 'people', 'tastes', 'friends', 'timeline'] }).order;
    const i = order.indexOf('interview');
    expect(order.slice(i + 1, i + 4)).toEqual(['people', 'tastes', 'friends']);
    expect(order.indexOf('timeline')).toBeGreaterThan(order.indexOf('friends'));
    expect(order.at(-1)).toBe('letter');
  });

  it('leaves a highlight that already comes earlier where it is', () => {
    const order = arrangement(materials(), { highlights: ['dossier', 'rules'] }).order;
    expect(order.slice(0, 3)).toEqual(['dossier', 'interview', 'rules']);
  });

  it('lets the customer’s choices win', () => {
    // The customer picked the opening rubrics: the highlights change nothing.
    const chosen = materials({ firstRubrics: ['timeline', 'friends'] });
    expect(arrangement(chosen, { highlights: ['bag'] }).order).toEqual(arrangement(chosen).order);
    // Skipped rubrics stay skipped.
    const skipped = arrangement(materials({ skipRubrics: ['bag'] }), { highlights: ['bag', 'rules'] }).order;
    expect(skipped).not.toContain('bag');
    expect(skipped[skipped.indexOf('interview') + 1]).toBe('rules');
    // «Больше фото» keeps the photo story right after the interview; the highlights follow it.
    const photos = arrangement(materials({ focus: 'photos' }), { highlights: ['rules'] }).order;
    const i = photos.indexOf('interview');
    expect(photos.slice(i + 1, i + 3)).toEqual(['photos', 'rules']);
  });
});
