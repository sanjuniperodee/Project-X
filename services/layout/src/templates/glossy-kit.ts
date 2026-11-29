import type { DraftArt, HeroName, MagazineRubric } from '@px/contracts';
import { luminance } from '../domain/color';
import { A4, BLEED, mm, type Box, type Page, type TextStyle } from '../domain/document';
import { fitText, typeset } from '../domain/text';
import type { GlossyTheme } from './glossy-themes';
import type { Composer } from './template';

/** Page geometry and shared editorial components of the Cover Me templates. */

export const MARGIN = mm(15);
export const TOP = mm(18);
export const BOTTOM = mm(18);
export const GUTTER = mm(6);
export const CONTENT: Box = { x: MARGIN, y: TOP, w: A4.w - 2 * MARGIN, h: A4.h - TOP - BOTTOM };
export const FULL_BLEED: Box = { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: A4.h + 2 * BLEED };

/** Page background roles decided by the issue's rhythm plan. */
export type Surface = 'paper' | 'tint' | 'dark' | 'accent' | 'photo';

/** Resolved colours for setting type, rules and running feet on one surface of a theme. */
export interface SurfaceColors {
  surface: Surface;
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  rule: string;
  folio: string;
  /** Fill and text colour for bar-style kickers (tabloid) on this surface. */
  kickerBar: string;
  kickerOnBar: string;
  /** True when the surface background is visually dark. */
  isDark: boolean;
}

/** Palette of a theme on a given page surface: every component reads colours from here. */
export function palette(t: GlossyTheme, surface: Surface = 'paper'): SurfaceColors {
  switch (surface) {
    case 'tint':
      return {
        surface,
        bg: t.soft,
        ink: t.ink,
        muted: t.muted,
        accent: t.accent,
        rule: t.hairline,
        folio: t.muted,
        kickerBar: t.accent,
        kickerOnBar: t.onAccent,
        isDark: luminance(t.soft) < 0.35,
      };
    case 'dark': {
      const darkIsLight = luminance(t.dark) > 0.4;
      return {
        surface,
        bg: t.dark,
        ink: t.onDark,
        muted: darkIsLight ? t.muted : t.darkAccent,
        accent: t.darkAccent,
        rule: t.darkRule,
        folio: darkIsLight ? t.muted : t.id === 'tabloid' ? t.darkAccent : t.muted,
        kickerBar: t.id === 'tabloid' ? '#000000' : t.darkAccent,
        kickerOnBar: t.id === 'tabloid' ? t.soft : t.dark,
        isDark: !darkIsLight,
      };
    }
    case 'accent': {
      const accentHighlight =
        t.id === 'tabloid' ? t.soft : t.id === 'noir' ? t.paper : t.id === 'tender' ? t.soft : t.darkAccent;
      return {
        surface,
        bg: t.accent,
        ink: t.onAccent,
        muted: t.onAccent,
        accent: accentHighlight,
        rule: t.onAccent,
        folio: t.onAccent,
        kickerBar: t.id === 'tabloid' ? '#000000' : t.onAccent,
        kickerOnBar: t.id === 'tabloid' ? t.soft : t.accent,
        isDark: luminance(t.accent) < 0.35,
      };
    }
    case 'photo':
      return {
        surface,
        bg: t.shadow,
        ink: t.onPhoto,
        muted: t.onPhoto,
        accent: t.id === 'noir' ? t.accent : t.onPhoto,
        rule: t.onPhoto,
        folio: t.onPhoto,
        kickerBar: t.accent,
        kickerOnBar: t.onAccent,
        isDark: true,
      };
    default:
      return {
        surface: 'paper',
        bg: t.paper,
        ink: t.ink,
        muted: t.muted,
        accent: t.accent,
        rule: t.hairline,
        folio: t.muted,
        kickerBar: t.accent,
        kickerOnBar: t.onAccent,
        isDark: luminance(t.paper) < 0.35,
      };
  }
}

/** Split two or more entries into two non-empty columns of similar measured height. */
export function balancedColumnBreak(heights: number[]): number {
  const half = heights.reduce((sum, height) => sum + height, 0) / 2;
  let height = heights[0]!;
  for (let i = 1; i < heights.length - 1; i++) {
    const next = height + heights[i]!;
    if (Math.abs(next - half) >= Math.abs(height - half)) return i;
    height = next;
  }
  return heights.length - 1;
}

/** Everything a page builder needs to know about the issue being set. */
export interface Issue {
  /** The name as on the cover (nominative). */
  hero: string;
  /** The same name declined for phrases («знаете Ерлана»), with the hero's kind (she, he, a pair, a company). */
  name: HeroName;
  occasion: string;
  eventDate: string;
  /** "Декабрь 2026" */
  month: string;
  templateDraft: boolean;
  art: DraftArt | undefined;
  /** The age the hero turns at the event, for birthday and jubilee issues. */
  age?: number;
  birthYear?: string;
}

export type Styles = ReturnType<typeof styles>;

/** Type styles of one theme; `scale` shrinks running text when an issue is long. */
export function styles(t: GlossyTheme, scale: number) {
  const f = t.fonts;
  // A book serif reads larger than Inter Tight at the same size.
  const bookBody = f.body !== f.sans;
  const body: TextStyle = { font: f.body, size: (bookBody ? 9 : 9.4) * scale, leading: bookBody ? 1.55 : 1.5, color: t.ink, align: 'left', paragraphSpacing: 4.5 * scale };
  // Thin serifs (Cormorant) read smaller than Playfair at the same size.
  const serifBoost = f.serif.startsWith('cormorant') ? 1.18 : 1;
  return {
    t,
    /** What is left of the issue's decoration (see GlossyTheme.restraint): spent page by page in reading order. */
    budget: { script: t.restraint.script, stickers: t.restraint.stickers },
    body,
    lede: { font: f.serif, size: 13 * scale * serifBoost, leading: 1.42, color: t.ink, paragraphSpacing: 6 } satisfies TextStyle,
    question: { font: f.sansBold, size: 9.4 * scale, leading: 1.4, color: t.accent } satisfies TextStyle,
    kicker: { font: f.sansBold, size: 7.5, leading: 1.2, color: t.kickerColor === 'ink' ? t.ink : t.accent, tracking: t.kickerColor === 'ink' ? 2.6 : 1.8, uppercase: true } satisfies TextStyle,
    headline: {
      font: f.display,
      size: 54,
      leading: t.headlineUppercase ? 1 : 0.98,
      color: t.ink,
      uppercase: t.headlineUppercase,
      tracking: t.headlineTracking,
    } satisfies TextStyle,
    deck: { font: f.serifItalic, size: 15 * serifBoost, leading: 1.3, color: t.ink } satisfies TextStyle,
    pull: { font: f.serifItalic, size: 20 * serifBoost, leading: 1.22, color: t.accent } satisfies TextStyle,
    label: { font: f.sansBold, size: 7, leading: 1.3, color: t.muted, tracking: 1.4, uppercase: true } satisfies TextStyle,
    caption: { font: f.sansSemi, size: 7, leading: 1.3, color: t.muted, tracking: 1.2, uppercase: true } satisfies TextStyle,
    value: { font: f.serifBold, size: 14 * serifBoost, leading: 1.25, color: t.ink } satisfies TextStyle,
    author: { font: f.serifBold, size: 15 * scale * serifBoost, leading: 1.15, color: t.ink } satisfies TextStyle,
    wish: { font: f.serifItalic, size: 11.5 * scale * serifBoost, leading: 1.4, color: t.accent } satisfies TextStyle,
    folio: { font: f.sansSemi, size: 6.5, leading: 1, color: t.muted, tracking: 1.4, uppercase: true } satisfies TextStyle,
  };
}

export interface KickerOptions {
  surface?: Surface;
  color?: string;
  align?: 'left' | 'center' | 'right';
  size?: number;
}

/**
 * Rubric label. Plain tracked capitals in most styles; the tabloid sets it as white
 * capitals on an accent bar, sized to the text. Parametrised by theme and surface.
 */
export function kicker(c: Composer, s: Styles, page: Page, text: string, box: Box, options?: string | KickerOptions): number {
  const opts: KickerOptions = typeof options === 'string' ? { color: options } : (options ?? {});
  const p = palette(s.t, opts.surface);
  const align = opts.align ?? 'left';
  if (s.t.kicker === 'bar') {
    const style = { ...s.kicker, size: opts.size ?? 8 };
    const upper = text.toLocaleUpperCase('ru-RU');
    const width = c.metrics.width(style.font, upper, style.size) + (style.tracking ?? 0) * upper.length + mm(4);
    const w = Math.min(box.w, width);
    const x = align === 'center' ? box.x + (box.w - w) / 2 : align === 'right' ? box.x + box.w - w : box.x;
    const fill = opts.color ?? p.kickerBar;
    const onBar = opts.color ? (luminance(opts.color) > 0.45 ? s.t.ink : s.t.onAccent) : p.kickerOnBar;
    c.rect(page, { x, y: box.y - mm(1.2), w, h: mm(5.6) }, fill);
    c.fit(page, text, { ...style, color: onBar, align: 'center' }, { x: x + mm(1.5), y: box.y + mm(0.1), w: w - mm(3), h: mm(4) }, { minSize: 5, maxLines: 1 });
    return mm(5);
  }
  const defaultColor = opts.surface && opts.surface !== 'paper' && opts.surface !== 'tint'
    ? (opts.surface === 'dark' ? p.accent : p.ink)
    : (s.t.kickerColor === 'ink' ? p.ink : p.accent);
  return c.fit(
    page,
    text,
    { ...s.kicker, ...(opts.size ? { size: opts.size } : {}), color: opts.color ?? defaultColor, align },
    box,
    { minSize: 5.5, maxLines: 1 },
  );
}

export interface RuleOptions {
  variant?: 'hairline' | 'accent' | 'strong';
  surface?: Surface;
  color?: string;
  thickness?: number;
  dash?: number[];
}

/**
 * Editorial horizontal rule (hairline, accent bar, or strong divider), parametrised by theme and surface.
 */
export function rule(c: Composer, s: Styles, page: Page, x: number, y: number, width: number, options: RuleOptions = {}): void {
  const p = palette(s.t, options.surface);
  const variant = options.variant ?? 'hairline';
  const defaultColor = variant === 'accent' ? p.accent : variant === 'strong' ? p.ink : p.rule;
  const color = options.color ?? defaultColor;
  const tabloid = s.t.id === 'tabloid';
  const defaultThickness =
    variant === 'accent' ? (tabloid ? 2.2 : 0.9) : variant === 'strong' ? (tabloid ? 1.4 : 0.75) : (tabloid ? 0.8 : 0.55);
  const thickness = options.thickness ?? defaultThickness;
  if (options.dash) {
    page.elements.push({ type: 'line', from: { x, y }, to: { x: x + width, y }, color, width: thickness, dash: options.dash });
    return;
  }
  c.line(page, { x, y }, { x: x + width, y }, color, thickness);
}

export interface RubricHeaderOptions {
  kicker?: string;
  title: string;
  deck?: string;
  x?: number;
  y?: number;
  w?: number;
  surface?: Surface;
  size?: number;
  minSize?: number;
  maxLines?: number;
  titleMaxH?: number;
  deckSize?: number;
  deckMaxLines?: number;
  deckWidthRatio?: number;
  align?: 'left' | 'center' | 'right';
  /** Draw a rule below the header: 'hairline' (full width), 'accent' (full width), 'strong' (full width ink), or 'short' (accent tick). */
  rule?: 'hairline' | 'accent' | 'strong' | 'short';
  /** Optional editorial credit line set next to a 'short' rule (e.g. interview). */
  credit?: string;
  /** Continuation page header: smaller headline, lighter rhythm. */
  continuation?: boolean;
  /** Breathing room below the header before returned y. Defaults to mm(8). */
  gapAfter?: number;
}

/**
 * Shared rubric header component: optional kicker, display title, optional italic deck,
 * and optional rule/credit. Used by every rubric page so the whole issue speaks one typographic language.
 * Returns the y coordinate where the page's content begins.
 */
export function rubricHeader(c: Composer, s: Styles, page: Page, opts: RubricHeaderOptions): number {
  const p = palette(s.t, opts.surface);
  const x = opts.x ?? MARGIN;
  let y = opts.y ?? TOP;
  const w = opts.w ?? CONTENT.w;
  const align = opts.align ?? 'left';

  if (opts.kicker) {
    kicker(c, s, page, opts.kicker, { x, y, w, h: mm(5) }, { surface: opts.surface, align });
    y += mm(8);
  }

  const titleSize = opts.size ?? (opts.continuation ? 28 : 44);
  const titleMaxH = opts.titleMaxH ?? (opts.continuation ? mm(20) : mm(38));
  const titleUsed = c.fit(
    page,
    opts.title,
    { ...s.headline, size: titleSize, color: p.ink, align },
    { x, y, w, h: titleMaxH },
    { minSize: opts.minSize ?? (opts.continuation ? 16 : 20), maxLines: opts.maxLines ?? 2 },
  );
  y += titleUsed;

  if (opts.deck) {
    const deckW = w * (opts.deckWidthRatio ?? (align === 'center' ? 0.88 : 0.92));
    const deckX = align === 'center' ? x + (w - deckW) / 2 : align === 'right' ? x + w - deckW : x;
    y += mm(3);
    const deckStyle = {
      ...s.deck,
      ...(opts.deckSize ? { size: opts.deckSize } : {}),
      color: opts.surface === 'dark' || opts.surface === 'accent' || opts.surface === 'photo' ? p.ink : p.ink,
      align,
    };
    const deckUsed = c.fit(
      page,
      opts.deck,
      deckStyle,
      { x: deckX, y, w: deckW, h: mm(16) },
      { minSize: 9, maxLines: opts.deckMaxLines ?? 2 },
    );
    y += deckUsed;
  }

  if (opts.rule === 'short') {
    const ruleY = y + mm(4.5);
    const barW = mm(22);
    const barX = align === 'center' ? x + (w - barW) / 2 : align === 'right' ? x + w - barW : x;
    rule(c, s, page, barX, ruleY, barW, { variant: 'accent', surface: opts.surface });
    if (opts.credit && align === 'left') {
      photoCaption(c, s, page, opts.credit, { x: x + barW + mm(6), y: ruleY - mm(1.6), w: w - barW - mm(6), h: mm(4) }, { surface: opts.surface, credit: true });
    }
    y = ruleY + mm(2);
  } else if (opts.rule) {
    const ruleY = y + mm(4.5);
    rule(c, s, page, x, ruleY, w, { variant: opts.rule, surface: opts.surface });
    y = ruleY + mm(2);
  }

  return y + (opts.gapAfter ?? mm(8));
}

export interface PhotoCaptionOptions {
  surface?: Surface;
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** Editorial credit style (slightly smaller, wider tracking). */
  credit?: boolean;
  maxLines?: number;
}

/**
 * Photo caption or editorial credit line, set in the theme's caption style on the current surface.
 */
export function photoCaption(c: Composer, s: Styles, page: Page, text: string, box: Box, options: PhotoCaptionOptions = {}): number {
  const p = palette(s.t, options.surface);
  const color = options.color ?? (options.surface === 'photo' ? p.ink : p.muted);
  const style: TextStyle = {
    ...s.caption,
    size: options.credit ? 6.5 : s.caption.size,
    tracking: options.credit ? 1.4 : s.caption.tracking,
    color,
    align: options.align ?? 'left',
  };
  return c.fit(page, text, style, box, { minSize: 5, maxLines: options.maxLines ?? 2 });
}

export interface PullQuoteOptions {
  surface?: Surface;
  author?: string;
  align?: 'left' | 'center';
  size?: number;
  minSize?: number;
  maxLines?: number;
  /** Rule accent above the quote: 'bar' (short), 'full' (box width), 'center' (centred tick), or 'none'. */
  rule?: 'bar' | 'full' | 'center' | 'none';
  /** Wrap text in Russian guillemets («…»). Defaults to true. */
  guillemets?: boolean;
  color?: string;
  authorColor?: string;
}

/**
 * Shared pull-quote component: accent rule, italic display/serif quote in «guillemets», optional attribution.
 * Parametrised by theme and surface. Returns the height used from `box.y`.
 */
export function pullQuote(c: Composer, s: Styles, page: Page, text: string, box: Box, options: PullQuoteOptions = {}): number {
  const p = palette(s.t, options.surface);
  const align = options.align ?? 'left';
  const ruleKind = options.rule ?? (align === 'center' ? 'center' : 'bar');
  const clean = text.trim().replace(/^[«"]|[»"]$/g, '');
  if (!clean) return 0;
  const quoted = options.guillemets === false ? clean : `«${clean}»`;

  let y = box.y;
  if (ruleKind !== 'none') {
    const rw = ruleKind === 'full' ? box.w : ruleKind === 'center' ? mm(20) : mm(22);
    const rx = ruleKind === 'center' ? box.x + (box.w - rw) / 2 : box.x;
    rule(c, s, page, rx, y, rw, { variant: 'accent', surface: options.surface });
    y += mm(5);
  }

  const authorReserve = options.author ? mm(9) : 0;
  const quoteColor = options.color ?? (options.surface === 'dark' || options.surface === 'accent' || options.surface === 'photo' ? p.ink : p.accent);
  const style: TextStyle = {
    ...s.pull,
    size: options.size ?? s.pull.size,
    leading: 1.18,
    color: quoteColor,
    align,
    uppercase: s.t.cover === 'tabloid',
  };
  const used = c.fit(
    page,
    quoted,
    style,
    { x: box.x, y, w: box.w, h: Math.max(mm(12), box.y + box.h - y - authorReserve) },
    { minSize: options.minSize ?? 12, maxLines: options.maxLines ?? 5 },
  );
  y += used;

  if (options.author) {
    y += mm(4);
    const byColor = options.authorColor ?? (options.surface === 'dark' || options.surface === 'accent' ? p.accent : p.muted);
    const byUsed = c.fit(
      page,
      `— ${options.author}`,
      { ...s.kicker, size: 7.5, color: byColor, align },
      { x: box.x, y, w: box.w, h: mm(5) },
      { minSize: 5.5, maxLines: 1 },
    );
    y += byUsed;
  }

  return y - box.y;
}

/**
 * A drop cap at the start of `text`: the first letter set over `lines` lines of the paragraph,
 * those lines narrowed beside it. Returns the rest of the paragraph (to continue in the
 * article's story at full width) and the height taken from the top of `frame`. Text that does
 * not start with a letter, or is too short, gets no cap (rest = text, used = 0).
 */
export function dropCap(
  c: Composer,
  s: Styles,
  page: Page,
  text: string,
  style: TextStyle,
  frame: Box,
  lines = 3,
  surface: Surface = 'paper',
): { rest: string; used: number } {
  const first = text.trimStart();
  const letter = first.charAt(0);
  if (!/\p{L}/u.test(letter) || first.length < 120) return { rest: text, used: 0 };
  const t = s.t;
  const p = palette(t, surface);
  const lineH = style.size * style.leading;
  // The cap spans the lines from the top of the first to the baseline of the last.
  const capSize = (lineH * (lines - 1) + style.size * 0.72) / 0.7;
  const capFont = t.fonts.display;
  const capW = c.metrics.width(capFont, letter.toLocaleUpperCase('ru-RU'), capSize) + mm(1.4);
  const narrow = frame.w - capW;
  const words = first.slice(1).split(/\s+/).filter(Boolean);
  // As many words as fill `lines` lines beside the cap (greedy, like the typesetter).
  let count = 0;
  while (count < words.length && typeset(c.metrics, words.slice(0, count + 1).join(' '), style, narrow).length <= lines) count++;
  if (count === 0 || count === words.length) return { rest: text, used: 0 };
  const head = words.slice(0, count).join(' ');
  const capColor = surface === 'dark' || surface === 'accent' ? p.accent : t.kickerColor === 'ink' ? p.ink : p.accent;
  c.fit(page, letter.toLocaleUpperCase('ru-RU'), { font: capFont, size: capSize, leading: 0.82, color: capColor }, { x: frame.x - mm(0.6), y: frame.y - capSize * 0.06, w: capW + mm(2), h: capSize }, { minSize: capSize * 0.8, maxLines: 1 });
  // A word glued to the cap ("М" + "ы") starts right after it, without a space.
  c.text(page, [{ text: head, style }], { x: frame.x + capW, y: frame.y, w: narrow, h: lineH * lines + 1 });
  return { rest: words.slice(count).join(' '), used: lineH * lines };
}

/**
 * Title and deck of a rubric: the AI art direction's personal wording when there is one,
 * otherwise the template's own.
 */
export function rubric(issue: Issue, id: MagazineRubric, fallback: { title: string; deck?: string }): { title: string; deck: string } {
  const own = issue.art?.rubrics.find((r) => r.rubric === id);
  return {
    title: own?.title.trim() || fallback.title,
    deck: own?.deck.trim() || fallback.deck || '',
  };
}

/** Soft gradient over a photo for legible type. `up` is darkest at the bottom. */
export function shade(c: Composer, s: Styles, page: Page, from: number, to: number, max: number, direction: 'up' | 'down') {
  // Ease-in stops, so the gradient has no visible start edge.
  const stops: Array<[number, number]> = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const strength = direction === 'up' ? t : 1 - t;
    return [t, Math.round(max * strength * strength * 1000) / 1000];
  });
  c.rect(page, { x: -BLEED, y: from, w: A4.w + 2 * BLEED, h: to - from }, undefined, { gradient: { color: s.t.shadow, stops } });
}

/** Darkens the photo from the left edge to `width`, under cover lines, fading out to the right. */
export function sideShade(c: Composer, s: Styles, page: Page, width: number, max: number) {
  const stops: Array<[number, number]> = [0, 0.35, 0.7, 1].map((t) => [t, Math.round(max * (1 - t) ** 1.6 * 1000) / 1000]);
  c.rect(page, { x: -BLEED, y: -BLEED, w: width + BLEED, h: A4.h + 2 * BLEED }, undefined, { gradient: { color: s.t.shadow, stops, horizontal: true } });
}

export interface FolioOptions {
  surface?: Surface;
  color?: string;
}

/**
 * Running foot with alternating folio alignment (even left, odd right), parametrised by theme and surface.
 */
export function folio(c: Composer, s: Styles, page: Page, issue: Issue | undefined, number = c.pages.indexOf(page) + 1, options?: string | FolioOptions) {
  const opts: FolioOptions = typeof options === 'string' ? { color: options } : (options ?? {});
  const p = palette(s.t, opts.surface);
  const color = opts.color ?? p.folio;
  const even = number % 2 === 0;
  const text = ['Cover Me', issue?.month].filter(Boolean).join('  ·  ');
  const box = { x: MARGIN, y: A4.h - mm(11), w: CONTENT.w, h: mm(4) };
  c.fit(page, even ? `${number}     ${text}` : `${text}     ${number}`, { ...s.folio, color, align: even ? 'left' : 'right' }, box, { minSize: 5, maxLines: 1 });
}

/** Decorative EAN-like barcode derived from the hero's name (not a scannable code). */
export function barcode(c: Composer, s: Styles, page: Page, box: Box, seed: string, color: string) {
  let hash = 2166136261;
  for (const ch of seed) hash = Math.imul(hash ^ ch.codePointAt(0)!, 16777619) >>> 0;
  const unit = box.w / 95;
  let x = box.x;
  const barsH = box.h - mm(4);
  for (let i = 0; i < 95 && x < box.x + box.w; i++) {
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0;
    const guard = i < 3 || i > 91 || (i > 45 && i < 49);
    const on = guard ? i % 2 === 0 : (hash & 3) !== 0;
    const width = unit * (guard ? 1 : 1 + (hash % 2));
    if (on) c.rect(page, { x, y: box.y, w: width * 0.9, h: guard ? barsH + mm(1.5) : barsH }, color);
    x += width;
  }
  c.fit(page, `4 607${String(hash % 1_000_000).padStart(6, '0')} 01`, { font: s.t.fonts.sansSemi, size: 6.5, leading: 1, color, align: 'center', tracking: 1 }, { x: box.x, y: box.y + barsH + mm(1.2), w: box.w, h: mm(3) }, { minSize: 4, maxLines: 1 });
}

/** Measures the height `c.fit` would take without adding an element to a page (for optical vertical centering). */
export function fitHeight(
  c: Composer,
  text: string,
  style: TextStyle,
  box: Box,
  options: { minSize: number; maxLines?: number },
): number {
  if (!text.trim()) return 0;
  const element = fitText(c.metrics, text, style, box, options);
  if (!element) return 0;
  const last = element.lines.at(-1)!;
  return last.y + last.height;
}

export function plural(n: number, forms: [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}
