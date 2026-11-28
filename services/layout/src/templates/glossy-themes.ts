import { accentFrom, hexToRgb, hslToHex, rgbToHsl } from '../domain/color';
import type { FontKey } from '../domain/document';

/**
 * Cover Me styles. The customer picks one in the questionnaire («Настроение номера»);
 * the same rubrics are then set in a different visual language: palette, typefaces,
 * how headlines and labels behave, and the composition of the cover.
 */
export type GlossyStyle = 'vogue' | 'tabloid' | 'tender' | 'noir';
export const GLOSSY_STYLES: readonly GlossyStyle[] = ['vogue', 'tabloid', 'tender', 'noir'];

export interface GlossyTheme {
  id: GlossyStyle;
  /** Page and text. */
  paper: string;
  ink: string;
  muted: string;
  hairline: string;
  /** The issue's signature colour and the text set on it. */
  accent: string;
  onAccent: string;
  /** Tinted panel (dossier) and neutral panel (tastes) with its cards. */
  soft: string;
  panel: string;
  card: string;
  /** Dramatic pages (in numbers, back cover, quotes): background, text, highlight, rules. */
  dark: string;
  onDark: string;
  darkAccent: string;
  darkRule: string;
  /** Type set over photos and the shade behind it. */
  onPhoto: string;
  shadow: string;
  fonts: {
    masthead: FontKey;
    display: FontKey;
    displayItalic: FontKey;
    serif: FontKey;
    serifBold: FontKey;
    serifItalic: FontKey;
    sans: FontKey;
    sansSemi: FontKey;
    sansBold: FontKey;
    numeral: FontKey;
    /** Running text: sans in most styles, a book serif in «Глянец». */
    body: FontKey;
    /** Scrapbook lettering: a script word laid over headlines, a marker hand for captions on prints. */
    script: FontKey;
    hand: FontKey;
  };
  /**
   * Scrapbook details that make the issue feel handmade: the sticker motif (a kiss, stars,
   * hearts, sparkles), the colour of the washi tape and of the paper of pasted-in prints.
   */
  decor: { motif: 'kiss' | 'star' | 'heart' | 'sparkle'; tape: string; print: string };
  /**
   * How much of that decoration one issue may carry. Repeating the same sticker, script word and taped print on
   * every page is what makes a generated issue look generated: a real art director uses them as accents.
   * `script` — title lockups with a script word, per issue; `stickers` — stickers per issue; `tape` — prints are
   * taped in; `tilt` — how much of the planned angle a pasted print keeps (0 straight, 1 as planned).
   */
  restraint: { script: number; stickers: number; tape: boolean; tilt: number };
  masthead: string;
  mastheadTracking: number;
  headlineUppercase: boolean;
  headlineTracking: number;
  /** Rubric labels as plain coloured text, or white text on an accent bar. */
  kicker: 'text' | 'bar';
  /** Colour of text kickers: the accent, or ink with the accent kept for rules and details. */
  kickerColor: 'accent' | 'ink';
  /**
   * Friends' wishes between photo pages: a coloured poster with a huge quote mark, or an
   * editorial page — centred Didone type on paper, hairlines, like a fashion magazine.
   */
  quotes: 'poster' | 'editorial';
  /** Articles open with a drop cap. */
  dropCap: boolean;
  /**
   * Title lockups of the collage pages: a script word across an upright one, or the fashion
   * monthly's own — both words in the italic Didone, the second in the issue's colour.
   */
  lockup: 'script' | 'italic';
  /** Single portraits on text pages: rectangles, or circles for the tender style. */
  portraitShape: 'rect' | 'circle';
  cover: 'classic' | 'tabloid' | 'airy' | 'noir';
}

/**
 * «Глянец»: a high-fashion monthly. White paper, black Didone type, one colour used sparingly
 * (taken from the cover photo), hairlines instead of bars, a book serif for reading.
 */
const VOGUE: GlossyTheme = {
  id: 'vogue',
  paper: '#ffffff',
  ink: '#111111',
  muted: '#76706d',
  hairline: '#dedad7',
  accent: '#c8102e',
  onAccent: '#ffffff',
  soft: '#f6f3f0',
  panel: '#f6f3f0',
  card: '#ffffff',
  dark: '#111111',
  onDark: '#ffffff',
  darkAccent: '#e8dfd6',
  darkRule: '#3a3a3a',
  onPhoto: '#ffffff',
  shadow: '#000000',
  fonts: {
    masthead: 'bodoni-700',
    display: 'prata-400',
    displayItalic: 'bodoni-italic',
    serif: 'playfair-400',
    serifBold: 'prata-400',
    serifItalic: 'playfair-italic',
    sans: 'inter-400',
    sansSemi: 'inter-600',
    sansBold: 'inter-600',
    numeral: 'bodoni-500',
    body: 'literata-400',
    script: 'greatvibes-400',
    hand: 'caveat-600',
  },
  masthead: 'COVER ME',
  mastheadTracking: 0,
  headlineUppercase: false,
  headlineTracking: -0.2,
  kicker: 'text',
  kickerColor: 'ink',
  quotes: 'editorial',
  dropCap: true,
  lockup: 'italic',
  portraitShape: 'rect',
  cover: 'classic',
  decor: { motif: 'kiss', tape: '#e3d6c1', print: '#ffffff' },
  restraint: { script: 2, stickers: 0, tape: false, tilt: 0.4 },
};

const TABLOID: GlossyTheme = {
  id: 'tabloid',
  paper: '#ffffff',
  ink: '#111111',
  muted: '#4d4d4d',
  hairline: '#111111',
  accent: '#e10600',
  onAccent: '#ffffff',
  soft: '#ffe600',
  panel: '#ffe600',
  card: '#ffffff',
  dark: '#e10600',
  onDark: '#ffffff',
  darkAccent: '#ffe600',
  darkRule: '#ff5a4f',
  onPhoto: '#ffffff',
  shadow: '#000000',
  fonts: {
    masthead: 'dela-400',
    display: 'oswald-700',
    displayItalic: 'oswald-700',
    serif: 'inter-600',
    serifBold: 'oswald-700',
    serifItalic: 'oswald-500',
    sans: 'inter-400',
    sansSemi: 'inter-600',
    sansBold: 'inter-700',
    numeral: 'dela-400',
    body: 'inter-400',
    script: 'caveat-700',
    hand: 'caveat-700',
  },
  masthead: 'COVER ME',
  mastheadTracking: 0,
  headlineUppercase: true,
  headlineTracking: 0.4,
  kicker: 'bar',
  kickerColor: 'accent',
  quotes: 'poster',
  lockup: 'script',
  dropCap: false,
  portraitShape: 'rect',
  cover: 'tabloid',
  decor: { motif: 'star', tape: '#111111', print: '#ffffff' },
  restraint: { script: 2, stickers: 3, tape: true, tilt: 0.7 },
};

const TENDER: GlossyTheme = {
  id: 'tender',
  paper: '#fdfaf7',
  ink: '#3b302c',
  muted: '#8c7d76',
  hairline: '#e5d9d1',
  accent: '#b86f6a',
  onAccent: '#ffffff',
  soft: '#f4e7e2',
  panel: '#f6efe9',
  card: '#fffdfb',
  dark: '#efe2db',
  onDark: '#3b302c',
  darkAccent: '#b86f6a',
  darkRule: '#dccbc2',
  onPhoto: '#ffffff',
  shadow: '#2a201c',
  fonts: {
    masthead: 'cormorant-300-italic',
    display: 'cormorant-600',
    displayItalic: 'cormorant-600-italic',
    serif: 'cormorant-400',
    serifBold: 'cormorant-600',
    serifItalic: 'cormorant-italic',
    sans: 'inter-400',
    sansSemi: 'inter-600',
    sansBold: 'inter-600',
    numeral: 'cormorant-300-italic',
    body: 'inter-400',
    script: 'greatvibes-400',
    hand: 'caveat-600',
  },
  masthead: 'cover me',
  mastheadTracking: 0,
  headlineUppercase: false,
  headlineTracking: 0,
  kicker: 'text',
  kickerColor: 'accent',
  quotes: 'poster',
  lockup: 'script',
  dropCap: true,
  portraitShape: 'circle',
  cover: 'airy',
  decor: { motif: 'heart', tape: '#e6c3bd', print: '#ffffff' },
  restraint: { script: 3, stickers: 3, tape: true, tilt: 0.6 },
};

const NOIR: GlossyTheme = {
  id: 'noir',
  paper: '#0f0e0d',
  ink: '#eee7dc',
  muted: '#948a7d',
  hairline: '#3b352d',
  accent: '#c9a24a',
  onAccent: '#0f0e0d',
  soft: '#181614',
  panel: '#161412',
  card: '#1f1c19',
  dark: '#000000',
  onDark: '#eee7dc',
  darkAccent: '#c9a24a',
  darkRule: '#2e2a24',
  onPhoto: '#eee7dc',
  shadow: '#000000',
  fonts: {
    masthead: 'cormorant-600',
    display: 'cormorant-600',
    displayItalic: 'cormorant-600-italic',
    serif: 'cormorant-400',
    serifBold: 'cormorant-600',
    serifItalic: 'cormorant-italic',
    sans: 'inter-400',
    sansSemi: 'inter-600',
    sansBold: 'inter-600',
    numeral: 'playfair-italic',
    body: 'inter-400',
    script: 'greatvibes-400',
    hand: 'caveat-600',
  },
  masthead: 'COVER ME',
  mastheadTracking: 9,
  headlineUppercase: true,
  headlineTracking: 1.6,
  kicker: 'text',
  kickerColor: 'accent',
  quotes: 'poster',
  lockup: 'script',
  dropCap: true,
  portraitShape: 'rect',
  cover: 'noir',
  decor: { motif: 'sparkle', tape: '#c9a24a', print: '#f1ece2' },
  restraint: { script: 1, stickers: 0, tape: false, tilt: 0.3 },
};

const THEMES: Record<GlossyStyle, GlossyTheme> = { vogue: VOGUE, tabloid: TABLOID, tender: TENDER, noir: NOIR };

export function isGlossyStyle(value: string): value is GlossyStyle {
  return (GLOSSY_STYLES as readonly string[]).includes(value);
}

/**
 * The theme of one issue. «Глянец» and «Нежность» take their accent from the cover photo
 * (a red sweater gives a deep red issue); «Таблоид» and «Нуар» keep their signature colours.
 */
export function themeFor(style: string, coverVivid?: string): GlossyTheme {
  const base = THEMES[isGlossyStyle(style) ? style : 'vogue'];
  if (!coverVivid || (base.id !== 'vogue' && base.id !== 'tender')) return base;
  const hsl = rgbToHsl(hexToRgb(coverVivid));
  if (base.id === 'vogue') {
    const accent = accentFrom(hsl);
    // The colour marks details only (exclusive line, rules, numbers); pages stay white and warm grey.
    return { ...base, accent, soft: hslToHex({ h: hsl.h, s: 0.18, l: 0.955 }) };
  }
  // Tender: the same hue, powdered.
  const accent = hslToHex({ h: hsl.h, s: 0.35, l: 0.55 });
  return {
    ...base,
    accent,
    darkAccent: accent,
    soft: hslToHex({ h: hsl.h, s: 0.35, l: 0.93 }),
    dark: hslToHex({ h: hsl.h, s: 0.3, l: 0.9 }),
    decor: { ...base.decor, tape: hslToHex({ h: hsl.h, s: 0.4, l: 0.82 }) },
  };
}
