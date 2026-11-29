import { luminance } from '../domain/color';
import { mm, type Box, type Page, type PhotoRef, type TextStyle } from '../domain/document';
import type { Styles } from './glossy-kit';
import type { Composer } from './template';

/**
 * Scrapbook details of Cover Me: tilted prints with tape, stickers in the style's motif, a script
 * word laid over a headline, type set up the side of a photo. Everything is vector and derived
 * from a seed, so a repeated build of the same order gives the same page.
 */

/** Deterministic random numbers 0…1 from a seed (the hero's name and the page). */
export function rng(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 4294967296;
  };
}

/** Draws into a layer that is then turned `angle` degrees around `origin`. */
export function tilt(page: Page, angle: number, origin: { x: number; y: number }, draw: (layer: Page) => void): void {
  const layer: Page = { kind: page.kind, size: page.size, elements: [] };
  draw(layer);
  if (layer.elements.length > 0) page.elements.push({ type: 'group', rotate: angle, origin, elements: layer.elements });
}

/** Path templates in a unit square (-1…1), absolute M/L/C/Q/Z commands only. */
const SHAPES = {
  heart:
    'M0,0.9 C-0.25,0.65 -1,0.2 -1,-0.35 C-1,-0.75 -0.7,-0.95 -0.45,-0.95 C-0.2,-0.95 -0.05,-0.8 0,-0.6 C0.05,-0.8 0.2,-0.95 0.45,-0.95 C0.7,-0.95 1,-0.75 1,-0.35 C1,0.2 0.25,0.65 0,0.9 Z',
  sparkle: 'M0,-1 Q0.1,-0.1 1,0 Q0.1,0.1 0,1 Q-0.1,0.1 -1,0 Q-0.1,-0.1 0,-1 Z',
  // A lipstick kiss: the upper lip with its bow, the lower lip, a sliver of paper between them.
  kiss:
    'M-1,0 C-0.72,-0.2 -0.42,-0.52 -0.2,-0.48 C-0.09,-0.46 -0.03,-0.4 0,-0.34 C0.03,-0.4 0.09,-0.46 0.2,-0.48 C0.42,-0.52 0.72,-0.2 1,0 C0.62,-0.07 0.3,-0.1 0,-0.03 C-0.3,-0.1 -0.62,-0.07 -1,0 Z ' +
    'M-0.9,0.07 C-0.6,0.03 -0.3,0 0,0.07 C0.3,0 0.6,0.03 0.9,0.07 C0.66,0.44 0.32,0.6 0,0.6 C-0.32,0.6 -0.66,0.44 -0.9,0.07 Z',
  bow:
    'M0,0 C-0.3,-0.55 -1,-0.62 -1,-0.15 C-1,0.32 -0.4,0.3 0,0 Z M0,0 C0.3,-0.55 1,-0.62 1,-0.15 C1,0.32 0.4,0.3 0,0 Z ' +
    'M-0.06,0.05 C-0.2,0.42 -0.5,0.8 -0.78,1 L-0.5,1.04 C-0.3,0.76 -0.1,0.42 0.03,0.14 Z M0.06,0.05 C0.2,0.42 0.5,0.8 0.78,1 L0.5,1.04 C0.3,0.76 0.1,0.42 -0.03,0.14 Z ' +
    'M-0.15,-0.13 L0.15,-0.13 L0.15,0.15 L-0.15,0.15 Z',
  star: (() => {
    const points: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1 : 0.42;
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      points.push(`${i === 0 ? 'M' : 'L'}${(r * Math.cos(a)).toFixed(3)},${(r * Math.sin(a)).toFixed(3)}`);
    }
    return `${points.join(' ')} Z`;
  })(),
} as const;

export type Motif = keyof typeof SHAPES;

function place(shape: string, cx: number, cy: number, scale: number): string {
  return shape.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g, (_, x: string, y: string) => `${(cx + Number(x) * scale).toFixed(2)} ${(cy + Number(y) * scale).toFixed(2)}`);
}

/** One sticker: `size` is its full width. */
export function sticker(page: Page, motif: Motif, cx: number, cy: number, size: number, color: string, options: { angle?: number; opacity?: number } = {}): void {
  const draw = (layer: Page) => layer.elements.push({ type: 'path', d: place(SHAPES[motif], cx, cy, size / 2), fill: color, ...(options.opacity !== undefined ? { opacity: options.opacity } : {}) });
  if (options.angle) tilt(page, options.angle, { x: cx, y: cy }, draw);
  else draw(page);
}

/** The style's own sticker (a kiss, a star, a heart, a sparkle), while the issue's sticker budget lasts. */
export function motif(page: Page, s: Styles, cx: number, cy: number, size: number, options: { color?: string; angle?: number; opacity?: number } = {}): void {
  if (s.budget.stickers <= 0) return;
  s.budget.stickers--;
  sticker(page, s.t.decor.motif, cx, cy, size, options.color ?? s.t.accent, options);
}

/**
 * A sticker of the style at the first anchor point (size and angle from the seed), within the issue's budget.
 * The other anchors are alternatives kept by the callers; one sticker on a page is an accent, three are wallpaper.
 */
export function sprinkle(page: Page, s: Styles, seed: string, anchors: Array<{ x: number; y: number }>, size: number, colors: string[] = [s.t.accent]): void {
  const a = anchors[0];
  if (!a) return;
  const random = rng(seed);
  motif(page, s, a.x, a.y, size * (0.8 + random() * 0.3), { color: colors[0]!, angle: (random() - 0.5) * 40 });
}

/** A strip of translucent washi tape centred at (cx, cy). */
export function tape(page: Page, s: Styles, cx: number, cy: number, width: number, angle: number, color = s.t.decor.tape): void {
  if (!s.t.restraint.tape) return;
  const h = mm(6.5);
  tilt(page, angle, { x: cx, y: cy }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: cx - width / 2, y: cy - h / 2, w: width, h }, fill: color, opacity: 0.72 });
    // Torn ends: two small notches in paper white.
    for (const side of [-1, 1]) {
      const x = cx + (side * width) / 2;
      layer.elements.push({ type: 'path', d: `M${x.toFixed(2)} ${(cy - h / 2).toFixed(2)} L${(x - side * mm(1.2)).toFixed(2)} ${cy.toFixed(2)} L${x.toFixed(2)} ${(cy + h / 2).toFixed(2)} Z`, fill: color, opacity: 0.35 });
    }
  });
}

export interface PrintOptions {
  /** Centre of the print and its full width (frame included). */
  cx: number;
  cy: number;
  w: number;
  angle?: number;
  /** Handwritten line on the white lip under the photo. */
  caption?: string;
  /** Photo height as a multiple of its width; by default follows the photo's own orientation. */
  ratio?: number;
  tape?: boolean;
  focusY?: number;
}

/**
 * A photo as an instant print: white frame with a wider lip, a soft shadow, an optional strip of
 * tape and a handwritten caption, turned a few degrees. Returns the height of the print.
 */
export function print(c: Composer, s: Styles, page: Page, photo: PhotoRef, o: PrintOptions): number {
  const t = s.t;
  const pad = o.w * 0.055;
  const pw = o.w - 2 * pad;
  const ratio = o.ratio ?? (photo.height > photo.width * 1.05 ? 1.2 : photo.width > photo.height * 1.05 ? 0.78 : 1);
  const ph = pw * ratio;
  const lip = o.w * (o.caption ? 0.2 : 0.14);
  const h = pad + ph + lip;
  const x = o.cx - o.w / 2;
  const y = o.cy - h / 2;
  // Prints lie nearly straight: a tilt on every photo reads as a filter, not as a hand.
  const angle = Math.max(-1.5, Math.min(1.5, (o.angle ?? 0) * t.restraint.tilt));
  tilt(page, angle, { x: o.cx, y: o.cy }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: x + mm(1.1), y: y + mm(1.6), w: o.w, h }, fill: '#000000', opacity: 0.16 });
    layer.elements.push({ type: 'rect', box: { x, y, w: o.w, h }, fill: t.decor.print, stroke: { color: '#d8d2ca', width: 0.3 } });
    c.image(layer, photo, { x: x + pad, y: y + pad, w: pw, h: ph }, { focusY: o.focusY ?? 0.3 });
    if (o.caption) {
      c.fit(layer, o.caption, { font: t.fonts.hand, size: o.w * 0.1, leading: 1, color: '#2b2622', align: 'center' }, { x: x + pad, y: y + pad + ph + lip * 0.2, w: pw, h: lip * 0.66 }, { minSize: 7, maxLines: 1, verticalAlign: 'middle' });
    }
    if (o.tape) tape(layer, s, o.cx, y + mm(0.5), o.w * 0.36, -3);
  });
  return h;
}

/** Height a print of this photo takes at width `w` (see `print`). */
export function printHeight(photo: PhotoRef, w: number, caption: boolean, ratio?: number): number {
  const r = ratio ?? (photo.height > photo.width * 1.05 ? 1.2 : photo.width > photo.height * 1.05 ? 0.78 : 1);
  return w * 0.055 + (w - 2 * w * 0.055) * r + w * (caption ? 0.2 : 0.14);
}

/**
 * A word in the script face laid at an angle over a headline or a photo, the signature of the
 * scrapbook issues («Фото» in Didone, «на память» in red script across it).
 */
export function scriptWord(c: Composer, s: Styles, page: Page, text: string, box: Box, options: { color?: string; angle?: number; align?: TextStyle['align']; size?: number } = {}): void {
  const t = s.t;
  const upper = t.fonts.script.startsWith('caveat');
  const style: TextStyle = { font: t.fonts.script, size: options.size ?? box.h * 0.9, leading: 1, color: options.color ?? t.accent, align: options.align ?? 'left', uppercase: upper && t.headlineUppercase };
  tilt(page, options.angle ?? -5, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, (layer) => {
    c.fit(layer, text, style, box, { minSize: 12, maxLines: 1, verticalAlign: 'middle' });
  });
}

/** Type set up the side of a page: read top to bottom (90°) like a magazine spine. */
export function verticalType(c: Composer, page: Page, text: string, style: TextStyle, box: Box, minSize = 20): void {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  tilt(page, 90, { x: cx, y: cy }, (layer) => {
    c.fit(layer, text, style, { x: cx - box.h / 2, y: cy - box.w / 2, w: box.h, h: box.w }, { minSize, maxLines: 1, verticalAlign: 'middle' });
  });
}

// ---------- Composition blocks ----------

/** Vertical stripes filling `box`: one path, `step` wide pairs with the coloured half `ratio` of it. */
export function stripes(page: Page, box: Box, step: number, color: string, ratio = 0.5, opacity?: number): void {
  const parts: string[] = [];
  for (let x = box.x; x < box.x + box.w; x += step) {
    const w = Math.min(step * ratio, box.x + box.w - x);
    parts.push(`M${x.toFixed(2)} ${box.y.toFixed(2)} h${w.toFixed(2)} v${box.h.toFixed(2)} h${(-w).toFixed(2)} Z`);
  }
  page.elements.push({ type: 'path', d: parts.join(' '), fill: color, ...(opacity !== undefined ? { opacity } : {}) });
}

/** Outline of an arch (a window with a round top) filling `box`. */
export function archPath(box: Box): string {
  const r = box.w / 2;
  const f = (v: number) => v.toFixed(2);
  return `M${f(box.x)} ${f(box.y + box.h)} L${f(box.x)} ${f(box.y + r)} A${f(r)} ${f(r)} 0 0 1 ${f(box.x + box.w)} ${f(box.y + r)} L${f(box.x + box.w)} ${f(box.y + box.h)} Z`;
}

/** A sheet of paper with torn edges: the rectangle `box` with every side jittered by the seed. */
export function tornPath(box: Box, seed: string, amplitude = mm(1.1), step = mm(3.2)): string {
  const random = rng(seed);
  const points: Array<[number, number]> = [];
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const count = Math.max(2, Math.round(length / step));
    const nx = -(y1 - y0) / length;
    const ny = (x1 - x0) / length;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const d = (random() - 0.5) * 2 * amplitude;
      points.push([x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d]);
    }
  };
  edge(box.x, box.y, box.x + box.w, box.y);
  edge(box.x + box.w, box.y, box.x + box.w, box.y + box.h);
  edge(box.x + box.w, box.y + box.h, box.x, box.y + box.h);
  edge(box.x, box.y + box.h, box.x, box.y);
  return `${points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')} Z`;
}

/** A photo good for a cut-out figure: a clear person filling a fair part of the frame. */
export function hasFigure(photo: PhotoRef | undefined): photo is PhotoRef & { silhouette: NonNullable<PhotoRef['silhouette']> } {
  const sil = photo?.silhouette;
  return Boolean(sil && sil.area > 0.1 && sil.area < 0.85 && sil.box.h > 0.5);
}

/**
 * The hero on a collage page: the photo as a straight panel standing on the bottom of `box`, cropped around the
 * person when the photo has a traced silhouette. The person is not cut out of the photo: an automatic mask with a
 * paper edge on a colour field is the «photoshop» look the issue avoids (only the cover lifts the head over the
 * masthead). Returns the box actually covered.
 */
export function figure(c: Composer, s: Styles, page: Page, photo: PhotoRef, box: Box, options: { outline?: string } = {}): Box {
  const w = Math.min(box.w, box.h * 0.8);
  const frame = { x: box.x + (box.w - w) / 2, y: box.y, w, h: box.h };
  const scale = Math.max(frame.w / photo.width, frame.h / photo.height);
  const cw = photo.width * scale;
  const ch = photo.height * scale;
  const sil = hasFigure(photo) ? photo.silhouette : undefined;
  // Centre the person; keep the head a little under the top edge.
  const centerX = sil ? (sil.box.x + sil.box.w / 2) * cw : cw / 2;
  const headY = sil ? sil.box.y * ch : ch * 0.12;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const crop = {
    x: clamp(frame.x + frame.w / 2 - centerX, frame.x + frame.w - cw, frame.x),
    y: clamp(frame.y + frame.h * 0.06 - headY, frame.y + frame.h - ch, frame.y),
    w: cw,
    h: ch,
  };
  c.image(page, photo, frame, { crop, ...(options.outline ? { stroke: { color: options.outline, width: 2.4 } } : {}) });
  return frame;
}

/** Script halves of lockups that only decorate («Любимое навсегда»): without the script they are simply left out. */
const DECORATIVE_SCRIPT = new Set(['навсегда', 'и факты', 'без раздумий', 'этого номера', 'на память']);

/**
 * The title lockup of the collage pages: one word huge in the display face, and the second line under it. While the
 * issue's script budget lasts the second line is a script word laid across the lower right of the big one (the
 * scrapbook signature); after that it is set as a plain italic deck, or left out when it is only decoration.
 * Returns the height taken from the top of `box`.
 */
export function lockup(
  c: Composer,
  s: Styles,
  page: Page,
  big: string,
  script: string,
  box: Box,
  options: { color?: string; scriptColor?: string; maxSize?: number; align?: 'left' | 'center'; essential?: boolean } = {},
): number {
  const t = s.t;
  const maxSize = options.maxSize ?? 104;
  if (t.lockup === 'italic') {
    // Both words in the italic Didone: the first in ink, the second lower and in the issue's colour.
    const style: TextStyle = { font: t.fonts.displayItalic, size: maxSize, leading: 0.92, color: options.color ?? t.ink, uppercase: true, align: options.align ?? 'left' };
    c.fit(page, big, style, { ...box, h: maxSize * 1.05 }, { minSize: 40, maxLines: 1 });
    const set = page.elements.at(-1);
    const line = set?.type === 'text' ? set.lines[0] : undefined;
    const size = line?.style.size ?? maxSize;
    const width = line?.width ?? box.w;
    const left = options.align === 'center' ? box.x + (box.w - width) / 2 : box.x;
    // A second word that only decorates («Любимое навсегда») is rationed like the script words of the other styles.
    if (!script.trim()) return size * 0.92;
    if (DECORATIVE_SCRIPT.has(script)) {
      if (s.budget.script <= 0) return size * 0.92;
      s.budget.script--;
    }
    const second = size * 0.82;
    const sw = Math.max(width, mm(80));
    c.fit(page, script, { font: t.fonts.displayItalic, size: second, leading: 1, color: options.scriptColor ?? t.accent }, { x: Math.min(left + width * 0.22, box.x + box.w - sw), y: box.y + size * 0.7, w: sw, h: second * 1.2 }, { minSize: 24, maxLines: 1 });
    return size * 0.7 + second * 1.12;
  }
  const style: TextStyle = { font: t.fonts.display, size: maxSize, leading: 0.92, color: options.color ?? t.ink, uppercase: true, tracking: t.headlineTracking, align: options.align ?? 'left' };
  const used = c.fit(page, big, style, { ...box, h: maxSize * 1.05 }, { minSize: 40, maxLines: 1 });
  const set = page.elements.at(-1);
  const line = set?.type === 'text' ? set.lines[0] : undefined;
  const size = line?.style.size ?? maxSize;
  const width = line?.width ?? box.w;
  const left = options.align === 'center' ? box.x + (box.w - width) / 2 : box.x;
  if (!script.trim()) return used;
  if (s.budget.script <= 0) {
    if (DECORATIVE_SCRIPT.has(script)) return used;
    if (!options.essential) {
      // The second half of a title («Близкий круг», «Места силы»): a second line in the same face, smaller.
      const second = c.fit(page, script, { ...style, size: size * 0.62 }, { x: box.x, y: box.y + used + mm(0.5), w: box.w, h: size * 0.7 }, { minSize: 24, maxLines: 1 });
      return used + second + mm(1);
    }
    const deckSize = Math.max(14, Math.min(24, size * 0.26));
    const deck = c.fit(page, script, { font: t.fonts.serifItalic, size: deckSize, leading: 1.15, color: options.color ?? t.ink, align: options.align ?? 'left' }, { x: box.x, y: box.y + used + mm(1), w: box.w, h: deckSize * 2.4 }, { minSize: 10, maxLines: 2 });
    return used + deck + mm(2);
  }
  s.budget.script--;
  const scriptSize = size * (t.fonts.script.startsWith('caveat') ? 0.5 : 0.66);
  const sw = Math.max(width * 0.9, mm(70));
  const bigColor = options.color ?? t.ink;
  const scriptColor = options.scriptColor ?? t.accent;
  // A marker hand or monochrome script sits below the capitals rather than colliding through their strokes.
  const sameTone = Math.abs(luminance(bigColor) - luminance(scriptColor)) < 0.18;
  const drop = size * (t.fonts.script.startsWith('caveat') || sameTone ? 0.8 : 0.52);
  scriptWord(c, s, page, script, { x: Math.min(left + width * 0.3, box.x + box.w - sw), y: box.y + drop, w: sw, h: scriptSize * 1.25 }, { color: scriptColor, angle: -6, size: scriptSize, align: 'left' });
  return Math.max(used, drop + scriptSize * 1.2);
}

/**
 * «TOP 6 фактов о тебе»: a word in the italic display face, a huge numeral in the issue's colour
 * hanging off its lower right, a caption in small italic capitals under the word and two hearts
 * beside it. Returns the height taken from the top of `box`.
 */
export function countLockup(
  c: Composer,
  s: Styles,
  page: Page,
  word: string,
  count: string,
  caption: [string, string],
  box: Box,
  options: { color?: string; countColor?: string; size?: number } = {},
): number {
  const t = s.t;
  const size = options.size ?? 100;
  const ink = options.color ?? t.ink;
  const hot = options.countColor ?? t.accent;
  const italic = t.fonts.displayItalic;
  c.fit(page, word, { font: italic, size, leading: 0.92, color: ink, uppercase: true }, { ...box, h: size * 1.05 }, { minSize: size * 0.6, maxLines: 1 });
  const set = page.elements.at(-1);
  const wordW = (set?.type === 'text' ? set.lines[0]?.width : undefined) ?? size * 2;
  const big = size * 1.7;
  const nx = box.x + wordW * 0.74;
  c.fit(page, count, { font: italic, size: big, leading: 0.9, color: hot }, { x: nx, y: box.y + size * 0.36, w: big * 1.3, h: big }, { minSize: big * 0.7, maxLines: 1 });
  // The caption in two centred lines under the numeral; the hearts beside it, under the word.
  const capFont = italic.startsWith('bodoni') || italic.startsWith('playfair') ? 'cormorant-600-italic' : italic;
  const capSize = size * 0.2;
  const numberW = c.metrics.width(italic, count, big);
  const cx = nx + numberW * 0.42;
  const cw = Math.max(numberW * 1.6, size * 1.5);
  const capTop = box.y + size * 0.36 + big * 0.84;
  caption.forEach((text, i) => {
    c.fit(page, text, { font: capFont, size: capSize, leading: 1, color: ink, uppercase: true, tracking: 1.2, align: 'center' }, { x: cx - cw / 2, y: capTop + i * capSize * 1.1, w: cw, h: capSize * 1.2 }, { minSize: capSize * 0.7, maxLines: 1 });
  });
  sticker(page, 'heart', box.x + size * 0.3, box.y + size * 1.36, size * 0.46, hot, { angle: -10 });
  sticker(page, 'heart', box.x + size * 0.86, box.y + size * 1.2, size * 0.27, hot, { angle: 14 });
  return size * 0.36 + big * 0.84 + capSize * 2.5;
}

/**
 * A word on a sticker label (a pill or a rectangle sized to the text), turned `angle` degrees,
 * with an optional handwritten line under it. Centred at (cx, cy).
 */
export function label(
  c: Composer,
  s: Styles,
  page: Page,
  text: string,
  cx: number,
  cy: number,
  options: { size: number; fill: string; color: string; angle?: number; pill?: boolean; note?: string; noteColor?: string; maxWidth?: number },
): void {
  const t = s.t;
  const upper = text.toLocaleUpperCase('ru-RU');
  let size = options.size;
  const measure = () => c.metrics.width(t.fonts.display, upper, size) + (t.headlineTracking ?? 0) * upper.length;
  while (options.maxWidth && size > 12 && measure() + size * 1.4 > options.maxWidth) size -= 1;
  const w = measure() + size * 1.4;
  const h = size * 1.75;
  tilt(page, options.angle ?? 0, { x: cx, y: cy }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: cx - w / 2 + mm(0.9), y: cy - h / 2 + mm(1.2), w, h }, fill: '#000000', opacity: 0.18, radius: options.pill ? h / 2 : 2 });
    layer.elements.push({ type: 'rect', box: { x: cx - w / 2, y: cy - h / 2, w, h }, fill: options.fill, radius: options.pill ? h / 2 : 2 });
    c.fit(layer, text, { font: t.fonts.display, size, leading: 1, color: options.color, align: 'center', uppercase: true, tracking: t.headlineTracking }, { x: cx - w / 2, y: cy - h / 2, w, h }, { minSize: size * 0.8, maxLines: 1, verticalAlign: 'middle' });
    if (options.note) {
      c.fit(layer, options.note, { font: t.fonts.hand, size: Math.max(11, size * 0.5), leading: 1, color: options.noteColor ?? options.fill, align: 'center' }, { x: cx - mm(40), y: cy + h / 2 + mm(1.5), w: mm(80), h: mm(7) }, { minSize: 8, maxLines: 1 });
    }
  });
}
