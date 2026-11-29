import { z } from 'zod';

/**
 * AI-assembled content draft. One generic shape for every product:
 *  - glossy:    sections = articles (interview, rules of life, friends' insights), cards = cover lines
 *  - shezhire:  sections = family chronicle chapters, cards = short bios of relatives
 *  - boardgame: sections = rules, cards = the game deck (questions / conflict cards / squares)
 * Designers use it as the starting point for the layout.
 */
export const DraftSection = z.object({
  heading: z.string(),
  body: z.string(),
});

export const DraftCard = z.object({
  title: z.string(),
  text: z.string(),
});

/** Rubrics of a Cover Me issue that the art direction can retitle. */
export const MAGAZINE_RUBRICS = [
  'dossier',
  'interview',
  'tastes',
  'timeline',
  'numbers',
  'thenNow',
  'rules',
  'friends',
  'words',
  'photos',
  'horoscope',
  'blitz',
  'people',
  'places',
  'album',
  'bag',
  'playlist',
  'facts',
  'letter',
] as const;
export const MagazineRubric = z.enum(MAGAZINE_RUBRICS);
export type MagazineRubric = z.infer<typeof MagazineRubric>;

/**
 * Rubrics the art direction can bring forward (art.highlights): the ones the issue can open with after the
 * interview. Not the interview itself, the photo story, the guest games or the letter (it closes the issue).
 */
export const HIGHLIGHT_RUBRICS = [
  'dossier',
  'blitz',
  'tastes',
  'bag',
  'playlist',
  'facts',
  'timeline',
  'thenNow',
  'people',
  'places',
  'numbers',
  'horoscope',
  'rules',
  'friends',
] as const satisfies readonly MagazineRubric[];

/** Who the issue is about: she, he, a couple, a family or a company ('' when unknown). */
export const HERO_KINDS = ['she', 'he', 'pair', 'group'] as const;
export type HeroKind = (typeof HERO_KINDS)[number];

/**
 * The hero's name as written on the cover, declined for the phrases of the layout («знаете Ерлана»,
 * «из жизни Ерлана», «об Айгерим»). Empty strings: the layout declines by itself or keeps the name as is.
 */
export const DraftHero = z.object({
  kind: z.enum([...HERO_KINDS, '']).default(''),
  genitive: z.string().default(''),
  dative: z.string().default(''),
  accusative: z.string().default(''),
  prepositional: z.string().default(''),
});
export type DraftHero = z.infer<typeof DraftHero>;

/**
 * Art direction written by the AI for this one issue: personal rubric titles instead of
 * the generic ones, a line under the masthead, a playful horoscope, a quiz. Layouts fall back to
 * their own wording for anything empty, so every field is optional.
 */
export const DraftArt = z.object({
  rubrics: z
    .array(z.object({ rubric: z.string(), title: z.string(), deck: z.string() }))
    .default([]),
  tagline: z.string().default(''),
  horoscope: z.string().default(''),
  /** Short facts about the hero, each retold from one answer, for the «N facts» page. Empty: no such page. */
  facts: z.array(z.string()).default([]),
  /**
   * Quiz for the party guests: questions about the hero with exactly three options each and the
   * index of the right one. Empty when the AI wrote none: the layout builds its own from the answers.
   */
  quiz: z.array(z.object({ question: z.string(), options: z.array(z.string()), answer: z.number().int() })).default([]),
  /** The hero's kind and declined name (see DraftHero). */
  hero: DraftHero.default({ kind: '', genitive: '', dative: '', accusative: '', prepositional: '' }),
  /**
   * Up to three rubrics (HIGHLIGHT_RUBRICS) where this hero's material is the most alive, best first:
   * the layout sets them right after the interview unless the customer chose the opening rubrics.
   */
  highlights: z.array(z.string()).default([]),
});
export type DraftArt = z.infer<typeof DraftArt>;

export const Draft = z.object({
  title: z.string(),
  lead: z.string(),
  sections: z.array(DraftSection),
  cards: z.array(DraftCard),
  art: DraftArt.optional(),
  generator: z.string(),
  generatedAt: z.iso.datetime(),
});
export type Draft = z.infer<typeof Draft>;

/** The part of a draft an AI model must produce (metadata is added by the ai service). */
export const DraftContent = Draft.omit({ generator: true, generatedAt: true });
export type DraftContent = z.infer<typeof DraftContent>;
