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

/** The style's own sticker (a kiss, a star, a heart, a sparkle). */
export function motif(page: Page, s: Styles, cx: number, cy: number, size: number, options: { color?: string; angle?: number; opacity?: number } = {}): void {
  sticker(page, s.t.decor.motif, cx, cy, size, options.color ?? s.t.accent, options);
}

/**
 * A few stickers of the style around anchor points: sizes and angles vary with the seed, the
 * second colour (when given) alternates with the accent.
 */
export function sprinkle(page: Page, s: Styles, seed: string, anchors: Array<{ x: number; y: number }>, size: number, colors: string[] = [s.t.accent]): void {
  const random = rng(seed);
  const companion: Motif = s.t.decor.motif === 'kiss' ? 'heart' : s.t.decor.motif === 'star' ? 'sparkle' : s.t.decor.motif === 'heart' ? 'sparkle' : 'star';
  anchors.forEach((a, i) => {
    const kind = i % 3 === 2 ? companion : s.t.decor.motif;
    const scale = 0.7 + random() * 0.6;
    sticker(page, kind, a.x + (random() - 0.5) * mm(4), a.y + (random() - 0.5) * mm(4), size * scale * (kind === s.t.decor.motif ? 1 : 0.6), colors[i % colors.length]!, { angle: (random() - 0.5) * 50 });
  });
}

/** A strip of translucent washi tape centred at (cx, cy). */
export function tape(page: Page, s: Styles, cx: number, cy: number, width: number, angle: number, color = s.t.decor.tape): void {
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
  tilt(page, o.angle ?? 0, { x: o.cx, y: o.cy }, (layer) => {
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

/** Handwritten captions for prints without their own: the template's, picked by the seed. */
const CAPTIONS = ['на память', 'тот самый день', 'любимый кадр', 'вот это взгляд', 'в рамку!', 'сохранить навсегда', 'и это тоже ты', 'настроение: такое'];
export function captions(seed: string, hero: string): () => string {
  const random = rng(seed);
  const pool = [`${hero} ♥`.replace(' ♥', ''), ...CAPTIONS];
  let last = -1;
  return () => {
    let i = Math.floor(random() * pool.length);
    if (i === last) i = (i + 1) % pool.length;
    last = i;
    return pool[i]!;
  };
}
