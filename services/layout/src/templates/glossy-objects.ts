import { luminance } from '../domain/color';
import { mm, type Box, type Page } from '../domain/document';
import { motif, tape, tilt } from './glossy-decor';
import type { Styles } from './glossy-kit';
import type { Composer } from './template';

/**
 * «Любимое» as things, not as a table: the song plays in a player, the film is a cinema ticket,
 * the place a postcard, the drink a till receipt, the dish a plate, the catchphrase a message.
 * Each object is drawn inside `box` and turned a little, as if laid out on a table.
 */
export type Taste = 'music' | 'film' | 'place' | 'drink' | 'food' | 'phrase' | 'note';

const INK = '#1c1a19';
const GREY = '#8d8782';
const f = (v: number) => v.toFixed(2);

export function tasteObject(c: Composer, s: Styles, page: Page, kind: Taste, box: Box, labelText: string, value: string, angle: number): void {
  tilt(page, angle, { x: box.x + box.w / 2, y: box.y + box.h / 2 }, (layer) => {
    ({ music: player, film: ticket, place: postcard, drink: receipt, food: plate, phrase: bubble, note })[kind](c, s, layer, box, labelText, value);
  });
}

function shadow(layer: Page, box: Box, radius = 0) {
  layer.elements.push({ type: 'rect', box: { x: box.x + mm(1.2), y: box.y + mm(1.8), w: box.w, h: box.h }, fill: '#000000', opacity: 0.16, radius });
}

function small(s: Styles, color: string, size = 6.5) {
  return { font: s.t.fonts.sansBold, size, leading: 1.2, color, tracking: 1.6, uppercase: true } as const;
}

/** A music player: a record sleeve, the track, the progress bar and the buttons. */
function player(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const card = { x: box.x, y: box.y + box.h * 0.1, w: box.w, h: box.h * 0.8 };
  shadow(layer, card, mm(4));
  c.rect(layer, card, '#17161a', { radius: mm(4) });
  const pad = mm(5);
  const side = card.h - 2 * pad;
  const sleeve = { x: card.x + pad, y: card.y + pad, w: side, h: side };
  const hi = luminance(t.accent) < 0.15 ? (luminance(t.dark) > 0.4 ? t.dark : '#e9dfcd') : t.accent;
  // The record slides out of its sleeve to the right: drawn first, so the sleeve covers its left part.
  const r = side * 0.46;
  const cx = sleeve.x + side * 0.84;
  const cy = sleeve.y + side / 2;
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r, ry: r, fill: '#0b0b0c' });
  for (const k of [0.86, 0.72, 0.58]) layer.elements.push({ type: 'ellipse', cx, cy, rx: r * k, ry: r * k, stroke: { color: '#2c2c30', width: 0.5 } });
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r * 0.34, ry: r * 0.34, fill: hi });
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r * 0.06, ry: r * 0.06, fill: '#0b0b0c' });
  c.rect(layer, sleeve, hi, { radius: mm(1.5) });
  // The sleeve's own print: a thin ring, the record's outline seen through the paper.
  layer.elements.push({ type: 'ellipse', cx: sleeve.x + side / 2, cy, rx: side * 0.36, ry: side * 0.36, stroke: { color: luminance(hi) > 0.5 ? '#00000033' : '#ffffff40', width: 0.6 } });
  const x = cx + r + mm(6);
  const w = card.x + card.w - pad - x;
  c.fit(layer, 'Сейчас играет', small(s, '#9d9aa3', 6), { x, y: card.y + pad + mm(1), w, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, value, { font: t.fonts.display, size: 36, leading: 1.08, color: '#ffffff', uppercase: t.headlineUppercase }, { x, y: card.y + pad + mm(6), w, h: card.h * 0.42 }, { minSize: 10, maxLines: 2 });
  const barY = card.y + card.h - pad - mm(11);
  c.line(layer, { x, y: barY }, { x: x + w, y: barY }, '#3b3a40', 1.6);
  c.line(layer, { x, y: barY }, { x: x + w * 0.38, y: barY }, hi, 1.6);
  layer.elements.push({ type: 'ellipse', cx: x + w * 0.38, cy: barY, rx: mm(1.3), ry: mm(1.3), fill: '#ffffff' });
  // Previous, play, next.
  const by = barY + mm(6.5);
  const bx = x + w / 2;
  const u = mm(2.2);
  layer.elements.push({ type: 'path', d: `M${f(bx - u * 0.8)} ${f(by - u)} L${f(bx + u)} ${f(by)} L${f(bx - u * 0.8)} ${f(by + u)} Z`, fill: '#ffffff' });
  for (const side2 of [-1, 1]) {
    const ox = bx + side2 * mm(11);
    layer.elements.push({
      type: 'path',
      d: `M${f(ox - side2 * u * 0.7)} ${f(by - u * 0.7)} L${f(ox + side2 * u * 0.5)} ${f(by)} L${f(ox - side2 * u * 0.7)} ${f(by + u * 0.7)} Z M${f(ox + side2 * u * 0.6)} ${f(by - u * 0.7)} h${f(side2 * u * 0.3)} v${f(u * 1.4)} h${f(-side2 * u * 0.3)} Z`,
      fill: '#c9c7cf',
    });
  }
  void labelText;
}

/** A cinema ticket with a tear-off stub. */
function ticket(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const b = { x: box.x, y: box.y + box.h * 0.14, w: box.w, h: box.h * 0.72 };
  const px = b.x + b.w * 0.74;
  const n = mm(3);
  const r = mm(2);
  const outline = (dx: number, dy: number) =>
    `M${f(b.x + r + dx)} ${f(b.y + dy)} H${f(px - n + dx)} A${f(n)} ${f(n)} 0 0 0 ${f(px + n + dx)} ${f(b.y + dy)} H${f(b.x + b.w - r + dx)} Q${f(b.x + b.w + dx)} ${f(b.y + dy)} ${f(b.x + b.w + dx)} ${f(b.y + r + dy)} V${f(b.y + b.h - r + dy)} Q${f(b.x + b.w + dx)} ${f(b.y + b.h + dy)} ${f(b.x + b.w - r + dx)} ${f(b.y + b.h + dy)} H${f(px + n + dx)} A${f(n)} ${f(n)} 0 0 0 ${f(px - n + dx)} ${f(b.y + b.h + dy)} H${f(b.x + r + dx)} Q${f(b.x + dx)} ${f(b.y + b.h + dy)} ${f(b.x + dx)} ${f(b.y + b.h - r + dy)} V${f(b.y + r + dy)} Q${f(b.x + dx)} ${f(b.y + dy)} ${f(b.x + r + dx)} ${f(b.y + dy)} Z`;
  layer.elements.push({ type: 'path', d: outline(mm(1.2), mm(1.8)), fill: '#000000', opacity: 0.16 });
  layer.elements.push({ type: 'path', d: outline(0, 0), fill: t.accent });
  layer.elements.push({ type: 'line', from: { x: px, y: b.y + n + mm(1) }, to: { x: px, y: b.y + b.h - n - mm(1) }, color: t.onAccent, width: 0.7, dash: [2, 2] });
  const pad = mm(6);
  c.fit(layer, 'Кино · билет', small(s, t.onAccent, 6), { x: b.x + pad, y: b.y + pad, w: px - b.x - 2 * pad, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, value, { font: t.fonts.display, size: 38, leading: 1.08, color: t.onAccent, uppercase: t.headlineUppercase }, { x: b.x + pad, y: b.y + pad + mm(6), w: px - b.x - 2 * pad, h: b.h - 2 * pad - mm(13) }, { minSize: 10, maxLines: 3 });
  motif(layer, s, (px + b.x + b.w) / 2, b.y + b.h / 2, mm(13), { color: t.onAccent });
  void labelText;
}

/** A postcard: the place by hand, a stamp and a postmark. */
function postcard(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const b = { x: box.x, y: box.y + box.h * 0.08, w: box.w, h: box.h * 0.84 };
  shadow(layer, b);
  c.rect(layer, b, t.decor.print, { stroke: { color: '#d8d2ca', width: 0.3 } });
  // Airmail edge.
  const stripe = mm(2);
  const parts: string[] = [];
  for (let x = b.x, i = 0; x < b.x + b.w - 0.1; x += mm(5), i++) if (i % 2 === 0) parts.push(`M${f(x)} ${f(b.y + b.h - stripe)} h${f(Math.min(mm(5), b.x + b.w - x))} v${f(stripe)} h${f(-Math.min(mm(5), b.x + b.w - x))} Z`);
  layer.elements.push({ type: 'path', d: parts.join(' '), fill: t.accent });
  const pad = mm(6);
  // Stamp and postmark.
  const st = { x: b.x + b.w - pad - mm(15), y: b.y + pad, w: mm(15), h: mm(18) };
  c.rect(layer, st, t.soft, { stroke: { color: t.accent, width: 0.8, dash: [1.2, 1.2] } });
  motif(layer, s, st.x + st.w / 2, st.y + st.h / 2, mm(9), { angle: -8 });
  const mx = st.x - mm(4);
  const my = st.y + st.h * 0.6;
  layer.elements.push({ type: 'ellipse', cx: mx, cy: my, rx: mm(8), ry: mm(8), stroke: { color: GREY, width: 0.6 }, opacity: 0.7 });
  for (let i = 0; i < 3; i++) {
    const y = my - mm(3) + i * mm(3);
    layer.elements.push({ type: 'path', d: `M${f(mx - mm(18))} ${f(y)} q${f(mm(2.5))} ${f(-mm(1.6))} ${f(mm(5))} 0 t${f(mm(5))} 0 t${f(mm(5))} 0`, stroke: { color: GREY, width: 0.6 }, opacity: 0.7 });
  }
  c.fit(layer, 'Место силы', small(s, GREY, 6), { x: b.x + pad, y: b.y + pad, w: b.w * 0.5, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, value, { font: t.fonts.hand, size: 27, leading: 1.05, color: INK }, { x: b.x + pad, y: b.y + b.h * 0.42, w: b.w - 2 * pad, h: b.h * 0.42 }, { minSize: 13, maxLines: 2, verticalAlign: 'middle' });
  void labelText;
}

/** A till receipt with a zigzag tear at the bottom. */
function receipt(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const w = Math.min(box.w * 0.72, mm(62));
  const b = { x: box.x + (box.w - w) / 2, y: box.y + box.h * 0.02, w, h: box.h * 0.94 };
  const teeth = 12;
  const tw = b.w / teeth;
  const zig = (dx: number, dy: number) => {
    let d = `M${f(b.x + dx)} ${f(b.y + dy)} H${f(b.x + b.w + dx)} V${f(b.y + b.h + dy)}`;
    for (let i = 0; i < teeth; i++) d += ` L${f(b.x + b.w - (i + 0.5) * tw + dx)} ${f(b.y + b.h - mm(1.8) + dy)} L${f(b.x + b.w - (i + 1) * tw + dx)} ${f(b.y + b.h + dy)}`;
    return `${d} Z`;
  };
  layer.elements.push({ type: 'path', d: zig(mm(1.1), mm(1.6)), fill: '#000000', opacity: 0.15 });
  layer.elements.push({ type: 'path', d: zig(0, 0), fill: '#ffffff', stroke: { color: '#dcd7d0', width: 0.3 } });
  const pad = mm(5);
  const x = b.x + pad;
  const iw = b.w - 2 * pad;
  c.fit(layer, 'Cover Me café', { ...small(s, INK, 7), align: 'center' }, { x, y: b.y + pad, w: iw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, 'чек № 0001', { font: t.fonts.sans, size: 6.5, leading: 1.2, color: GREY, align: 'center' }, { x, y: b.y + pad + mm(4.5), w: iw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  const y1 = b.y + pad + mm(11);
  layer.elements.push({ type: 'line', from: { x, y: y1 }, to: { x: x + iw, y: y1 }, color: GREY, width: 0.5, dash: [1.5, 1.5] });
  const used = c.fit(layer, value, { font: t.fonts.sansBold, size: 13, leading: 1.2, color: INK }, { x, y: y1 + mm(3.5), w: iw, h: b.h * 0.34 }, { minSize: 8, maxLines: 3 });
  c.fit(layer, '× каждый день', { font: t.fonts.sans, size: 7.5, leading: 1.2, color: GREY }, { x, y: y1 + mm(5) + used, w: iw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  const y2 = b.y + b.h - mm(19);
  layer.elements.push({ type: 'line', from: { x, y: y2 }, to: { x: x + iw, y: y2 }, color: GREY, width: 0.5, dash: [1.5, 1.5] });
  c.fit(layer, 'Итого', small(s, INK, 7), { x, y: y2 + mm(3), w: iw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, 'бесценно', { ...small(s, t.accent === '#ffffff' ? INK : t.accent, 7), align: 'right' }, { x, y: y2 + mm(3), w: iw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  // Barcode.
  let bx = x;
  let k = 7;
  const bars: string[] = [];
  while (bx < x + iw - 1) {
    k = (k * 37 + 11) % 97;
    const bw = 0.5 + (k % 3) * 0.5;
    bars.push(`M${f(bx)} ${f(y2 + mm(9))} h${f(bw)} v${f(mm(5))} h${f(-bw)} Z`);
    bx += bw + 0.6 + (k % 2) * 0.6;
  }
  layer.elements.push({ type: 'path', d: bars.join(' '), fill: INK });
  void labelText;
}

/** The dish of the day on a plate. */
function plate(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const r = Math.min(box.w, box.h) / 2 - mm(1);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  layer.elements.push({ type: 'ellipse', cx: cx + mm(1.2), cy: cy + mm(2), rx: r, ry: r, fill: '#000000', opacity: 0.16 });
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r, ry: r, fill: '#ffffff', stroke: { color: '#dcd7d0', width: 0.4 } });
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r * 0.9, ry: r * 0.9, stroke: { color: t.accent, width: 0.9 } });
  layer.elements.push({ type: 'ellipse', cx, cy, rx: r * 0.7, ry: r * 0.7, stroke: { color: '#e6e1da', width: 0.6 } });
  c.fit(layer, 'Блюдо дня', { ...small(s, GREY, 6), align: 'center' }, { x: cx - r * 0.6, y: cy - r * 0.48, w: r * 1.2, h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, value, { font: t.fonts.serifItalic, size: 19, leading: 1.1, color: INK, align: 'center' }, { x: cx - r * 0.62, y: cy - r * 0.3, w: r * 1.24, h: r * 0.72 }, { minSize: 10, maxLines: 3, verticalAlign: 'middle' });
  motif(layer, s, cx, cy + r * 0.56, mm(7));
  void labelText;
}

/** The catchphrase as a message that was just delivered. */
function bubble(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const pad = mm(5);
  const ask = { x: box.x, y: box.y + box.h * 0.08, w: box.w * 0.62, h: mm(11) };
  c.rect(layer, ask, '#e9e6e3', { radius: mm(5.5) });
  c.fit(layer, 'Что обычно говорит?', { font: t.fonts.sans, size: 8.5, leading: 1.2, color: INK }, { x: ask.x + pad, y: ask.y, w: ask.w - 2 * pad, h: ask.h }, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
  const b = { x: box.x + box.w * 0.1, y: ask.y + ask.h + mm(4), w: box.w * 0.9, h: box.h * 0.84 - ask.h - mm(12) };
  shadow(layer, b, mm(7));
  c.rect(layer, b, t.accent, { radius: mm(7) });
  // The tail of the bubble, bottom right.
  const tx = b.x + b.w - mm(6);
  const ty = b.y + b.h;
  layer.elements.push({ type: 'path', d: `M${f(tx - mm(7))} ${f(ty - mm(3))} Q${f(tx)} ${f(ty)} ${f(tx + mm(5))} ${f(ty + mm(3.5))} Q${f(tx - mm(1))} ${f(ty + mm(1))} ${f(tx - mm(1))} ${f(ty - mm(6))} Z`, fill: t.accent });
  c.fit(layer, value.replace(/^[«"]|[»"]$/g, ''), { font: t.fonts.display, size: 22, leading: 1.1, color: t.onAccent, uppercase: t.headlineUppercase }, { x: b.x + pad + mm(1), y: b.y + pad * 0.6, w: b.w - 2 * pad - mm(2), h: b.h - pad * 1.2 }, { minSize: 10, maxLines: 3, verticalAlign: 'middle' });
  c.fit(layer, 'Доставлено · прочитано всеми', { font: t.fonts.sans, size: 6.5, leading: 1.2, color: GREY, align: 'right' }, { x: b.x, y: b.y + b.h + mm(4.5), w: b.w - mm(8), h: mm(4) }, { minSize: 5, maxLines: 1 });
  void labelText;
}

/** Anything else: a note on tape. */
function note(c: Composer, s: Styles, layer: Page, box: Box, labelText: string, value: string) {
  const t = s.t;
  const b = { x: box.x + box.w * 0.05, y: box.y + box.h * 0.1, w: box.w * 0.9, h: box.h * 0.8 };
  shadow(layer, b);
  c.rect(layer, b, t.decor.print, { stroke: { color: '#d8d2ca', width: 0.3 } });
  tape(layer, s, b.x + b.w / 2, b.y, mm(26), -4);
  c.fit(layer, labelText, small(s, GREY, 6), { x: b.x + mm(6), y: b.y + mm(8), w: b.w - mm(12), h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(layer, value, { font: t.fonts.hand, size: 24, leading: 1.08, color: INK }, { x: b.x + mm(6), y: b.y + mm(14), w: b.w - mm(12), h: b.h - mm(20) }, { minSize: 12, maxLines: 4, verticalAlign: 'middle' });
}
