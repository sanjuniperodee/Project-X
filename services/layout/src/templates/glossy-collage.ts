import { luminance } from '../domain/color';
import { A4, BLEED, mm, type PhotoRef } from '../domain/document';
import { aura, countLockup, figure, hasFigure, label, lockup, rng, sprinkle } from './glossy-decor';
import { plural } from './glossy-kit';
import { BOTTOM, CONTENT, folio, GUTTER, MARGIN, TOP, type Issue, type Styles } from './glossy-kit';
import { tasteObject, type Taste } from './glossy-objects';
import type { Composer } from './template';

/**
 * Collage pages of Cover Me: rubrics composed as a poster (a colour field, a huge title lockup,
 * the hero cut out as a sticker, things and labels laid around) instead of a text page.
 */
type Rubric = { title: string; deck: string };
const FULL = { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: A4.h + 2 * BLEED };

/** Subtitle under a lockup: the rubric's own (AI) title in italic. */
function subtitle(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, text: string, y: number, color: string, width = CONTENT.w * 0.78): number {
  return c.fit(page, text, { ...s.deck, size: 15, color }, { x: MARGIN, y, w: width, h: mm(14) }, { minSize: 10, maxLines: 2 });
}

const TASTES: Record<string, Taste> = { Еда: 'food', Напиток: 'drink', Музыка: 'music', Кино: 'film', Место: 'place', 'Коронная фраза': 'phrase' };

/** «Любимое»: every favourite as a thing on the table. */
export function tastesCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: Array<{ label: string; value: string }>, first: boolean) {
  const t = s.t;
  const page = c.addPage('tastes', A4, t.soft);
  const glow = t.cover === 'tabloid' ? t.card : t.accent;
  aura(page, A4.w * 0.9, mm(30), mm(95), glow, 0.28);
  aura(page, mm(10), A4.h * 0.78, mm(85), glow, 0.2);
  let top = TOP;
  if (first) {
    const used = lockup(c, s, page, 'Любимое', 'навсегда', { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { maxSize: 92 });
    const sub = subtitle(c, s, page, r.title, TOP + used + mm(1), t.ink);
    top = TOP + used + sub + mm(6);
  }
  const random = rng(`${issue.hero}:tastes:${first}`);
  const rows = Math.ceil(items.length / 2);
  const area = A4.h - BOTTOM - mm(4) - top;
  const stagger = rows > 1 ? mm(7) : 0;
  const cellH = Math.min(mm(72), (area - stagger) / rows);
  const cellW = (CONTENT.w - GUTTER) / 2;
  const offset = (area - stagger - cellH * rows) / 2;
  items.forEach((item, i) => {
    const col = i % 2;
    const lone = i === items.length - 1 && items.length % 2 === 1;
    const box = {
      x: lone ? MARGIN + cellW / 2 + GUTTER / 2 : MARGIN + col * (cellW + GUTTER) + mm(2),
      y: top + offset + Math.floor(i / 2) * cellH + (col === 1 ? stagger : 0) + mm(3),
      w: cellW - mm(4),
      h: cellH - mm(6),
    };
    const angle = (i % 2 === 0 ? -1 : 1) * (1.2 + random() * 2.6);
    tasteObject(c, s, page, TASTES[item.label] ?? 'note', box, item.label, item.value, angle);
  });
  sprinkle(page, s, `${issue.hero}:tastes:s:${first}`, [
    { x: A4.w - MARGIN - mm(8), y: top + offset + cellH * 0.96 },
    { x: MARGIN + mm(6), y: top + offset + cellH * (rows - 0.08) },
    { x: A4.w / 2, y: top + offset + cellH * (rows > 2 ? 2.02 : 1.0) },
  ], mm(15));
  folio(c, s, page, issue);
}

/**
 * «В цифрах»: the hero cut out in the middle of a dark page with a glow behind, the facts in
 * two columns either side. For up to six facts and a photo; false when it does not apply.
 */
export function numbersCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, facts: Array<{ value: string; label: string }>, photo: PhotoRef | undefined): boolean {
  if (!photo || facts.length > 6 || facts.length < 2) return false;
  const t = s.t;
  const page = c.addPage('numbers', A4, t.dark);
  const flat = t.dark === t.accent;
  const hot = flat ? t.darkAccent : t.accent;
  // «TOP 6 фактов о тебе»: the count of the facts on the page, the hero addressed directly.
  const used = countLockup(c, s, page, 'Top', String(facts.length), [plural(facts.length, ['факт', 'факта', 'фактов']), 'о тебе'], { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(60) }, { color: t.onDark, countColor: hot, size: 92 });
  const sub = subtitle(c, s, page, r.title, TOP + used + mm(2), t.onDark, CONTENT.w * 0.5);
  const top = TOP + used + sub + mm(8);
  aura(page, A4.w / 2, A4.h * 0.66, mm(118), hot, flat ? 0.3 : 0.55);
  const col = mm(47);
  const fw = A4.w - 2 * MARGIN - 2 * col + mm(10);
  figure(c, s, page, photo, { x: (A4.w - fw) / 2, y: top + mm(4), w: fw, h: A4.h + BLEED - top - mm(4) + (hasFigure(photo) ? 0 : -BLEED - BOTTOM - mm(6)) });
  const left = Math.ceil(facts.length / 2);
  const rows = Math.max(left, facts.length - left);
  const step = (A4.h - BOTTOM - mm(6) - top) / rows;
  facts.forEach((fact, i) => {
    const right = i >= left;
    const row = right ? i - left : i;
    const x = right ? A4.w - MARGIN - col : MARGIN;
    const y = top + row * step + (right ? step * 0.28 : 0);
    const align = right ? 'right' : 'left';
    const h = c.fit(page, fact.value, { font: t.fonts.numeral, size: 58, leading: 1, color: i % 2 === 0 ? t.onDark : hot, align }, { x, y, w: col, h: mm(24) }, { minSize: 26, maxLines: 1 });
    c.line(page, { x: right ? x + col - mm(12) : x, y: y + h + mm(2) }, { x: right ? x + col : x + mm(12), y: y + h + mm(2) }, hot, 1.2);
    c.fit(page, fact.label, { font: t.fonts.sansSemi, size: 9.5, leading: 1.3, color: t.onDark, align }, { x, y: y + h + mm(5), w: col, h: step - h - mm(12) }, { minSize: 7, maxLines: 4 });
  });
  folio(c, s, page, issue, undefined, t.darkRule);
  return true;
}

/** «Одним словом»: every friend's word on a sticker label around the hero, on the issue's colour. */
export function wordsCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, words: Array<{ word: string; author: string }>, photo: PhotoRef | undefined) {
  const t = s.t;
  const page = c.addPage('words', A4, t.accent);
  const second = t.cover === 'tabloid' ? t.soft : t.cover === 'noir' ? t.paper : t.ink;
  aura(page, A4.w / 2, A4.h * 0.62, mm(120), t.onAccent, 0.2);
  const used = lockup(c, s, page, 'Одним', 'словом', { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { color: t.onAccent, scriptColor: second, maxSize: 96 });
  const sub = subtitle(c, s, page, `Друзья описали ${issue.hero} — каждому дали одно слово`, TOP + used + mm(1), t.onAccent);
  const top = TOP + used + sub + mm(10);
  const list = words.slice(0, 8);
  if (photo) {
    const fw = A4.w * 0.46;
    figure(c, s, page, photo, { x: (A4.w - fw) / 2, y: top + mm(26), w: fw, h: A4.h + BLEED - top - mm(26) + (hasFigure(photo) ? 0 : -BLEED - BOTTOM - mm(6)) });
  }
  const fills = [t.decor.print, '#1c1a19', t.soft].filter((v, i, a) => a.indexOf(v) === i);
  const random = rng(`${issue.hero}:words`);
  const left = Math.ceil(list.length / 2);
  const rows = Math.max(left, list.length - left);
  const step = (A4.h - BOTTOM - mm(22) - top) / rows;
  list.forEach((w, i) => {
    const right = i >= left;
    const row = right ? i - left : i;
    // With a figure in the middle the labels keep to the sides; the top row may reach over the head.
    const cx = photo ? (right ? A4.w * 0.775 : A4.w * 0.225) + (random() - 0.5) * mm(8) : right ? A4.w * 0.7 : A4.w * 0.3;
    const cy = top + mm(8) + row * step + (right ? step * 0.45 : 0);
    const fill = fills[i % fills.length]!;
    label(c, s, page, w.word, cx, cy, {
      size: photo ? 24 : 34,
      fill,
      color: luminance(fill) > 0.4 ? '#1c1a19' : '#ffffff',
      angle: (i % 2 === 0 ? -1 : 1) * (3 + random() * 6),
      pill: i % 3 === 1,
      note: `— ${w.author}`,
      noteColor: t.onAccent,
      maxWidth: photo ? A4.w * 0.4 : A4.w * 0.46,
    });
  });
  sprinkle(page, s, `${issue.hero}:words:s`, [{ x: A4.w - MARGIN - mm(10), y: TOP + mm(8) }, { x: MARGIN + mm(8), y: A4.h - BOTTOM - mm(12) }, { x: A4.w - MARGIN - mm(12), y: A4.h - BOTTOM - mm(14) }], mm(17), [second, t.onAccent]);
  folio(c, s, page, issue, undefined, t.onAccent);
  void r;
}
