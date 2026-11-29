import { luminance } from '../domain/color';
import { A4, BLEED, mm, type Box, type PhotoRef } from '../domain/document';
import { figure, hasFigure, label, lockup, rng, sprinkle } from './glossy-decor';
import { BOTTOM, CONTENT, folio, GUTTER, MARGIN, TOP, type Issue, type Styles } from './glossy-kit';
import { tasteObject } from './glossy-objects';
import type { Composer } from './template';

type Rubric = { title: string; deck: string };

/** Subtitle under a lockup: the rubric's own (AI) title in italic. */
function subtitle(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, text: string, y: number, color: string, width = CONTENT.w * 0.78): number {
  return c.fit(page, text, { ...s.deck, size: 15, color }, { x: MARGIN, y, w: width, h: mm(14) }, { minSize: 10, maxLines: 2 });
}

type Favourite = { label: string; value: string };

export function tastesCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: Favourite[], first: boolean) {
  const t = s.t;
  const page = c.addPage('tastes', A4, t.paper);
  const longest = items.reduce((best, item) => item.value.length > best.value.length ? item : best);
  const custom = first && issue.art?.rubrics.some(entry => entry.rubric === 'tastes' && entry.title.trim());
  const title = custom ? r.title : 'Любимое';
  let y = TOP;
  if (custom) y += c.fit(page, 'Любимое', s.kicker, { x: MARGIN, y, w: CONTENT.w, h: mm(6) }, { minSize: 7, maxLines: 1 }) + mm(3);
  y += c.fit(page, title, { ...s.headline, size: first ? 46 : 28 }, { x: MARGIN, y, w: CONTENT.w, h: mm(35) }, { minSize: 17, maxLines: 2 });
  if (first && r.deck) y += mm(3) + c.fit(page, r.deck, s.deck, { x: MARGIN, y: y + mm(3), w: CONTENT.w, h: mm(15) }, { minSize: 9, maxLines: 2 });
  y += mm(10);
  if (items.length <= 3) {
    // A small selection reads as a composed spread: a full-bleed lead panel and full-height editorial bands beneath.
    const lead = items.find(item => item.label === 'Коронная фраза') ?? items.find(item => item.label === 'Место') ?? longest;
    const pair = items.filter(item => item !== lead);
    const totalH = A4.h - BOTTOM - y;
    const bandBg = t.id === 'noir' ? t.card : t.dark;
    const bandInk = t.onDark;
    const bandLabel = t.id === 'noir' ? t.accent : t.onDark;
    const bandRule = t.id === 'noir' ? t.accent : t.id === 'tender' ? t.darkRule : undefined;
    const leadRatio = pair.length === 0 ? 1 : pair.length === 1 ? 0.52 : 0.46;
    const h = totalH * leadRatio;
    c.rect(page, { x: -BLEED, y, w: A4.w + 2 * BLEED, h }, bandBg);
    if (bandRule) {
      c.line(page, { x: -BLEED, y }, { x: A4.w + BLEED, y }, bandRule, 0.6);
      c.line(page, { x: -BLEED, y: y + h }, { x: A4.w + BLEED, y: y + h }, bandRule, 0.6);
    }
    c.fit(page, lead.label, { ...s.label, size: 9.5, color: bandLabel, align: 'center' },
      { x: MARGIN, y: y + mm(8), w: CONTENT.w, h: mm(5.5) }, { minSize: 7.5, maxLines: 1 });
    c.line(page, { x: A4.w / 2 - mm(8), y: y + mm(15) }, { x: A4.w / 2 + mm(8), y: y + mm(15) }, bandLabel, 0.5);
    c.fit(page, lead.value, { font: t.fonts.displayItalic, size: 92, color: bandInk, leading: 1.06, align: 'center' },
      { x: MARGIN, y: y + mm(18), w: CONTENT.w, h: h - mm(26) }, { minSize: 14, maxLines: 6, verticalAlign: 'middle' });
    y += h;
    if (pair.length === 1) {
      const item = pair[0]!;
      const rem = A4.h - BOTTOM - y;
      c.fit(page, item.label, { ...s.label, size: 9.5, color: t.id === 'noir' ? t.accent : t.muted, align: 'center' },
        { x: MARGIN, y: y + mm(10), w: CONTENT.w, h: mm(5.5) }, { minSize: 7.5, maxLines: 1 });
      c.line(page, { x: A4.w / 2 - mm(8), y: y + mm(17) }, { x: A4.w / 2 + mm(8), y: y + mm(17) }, t.hairline, 0.6);
      c.fit(page, item.value, { font: t.fonts.display, size: 78, leading: 1.06, color: t.ink, align: 'center' },
        { x: MARGIN, y: y + mm(20), w: CONTENT.w, h: rem - mm(28) }, { minSize: 14, maxLines: 5, verticalAlign: 'middle' });
      c.line(page, { x: MARGIN, y: A4.h - BOTTOM }, { x: A4.w - MARGIN, y: A4.h - BOTTOM }, t.hairline, 0.6);
    } else if (pair.length > 1) {
      const rowH = (A4.h - BOTTOM - y) / pair.length;
      const labelW = CONTENT.w * 0.24;
      pair.forEach((item, i) => {
        const row = y + i * rowH;
        if (i > 0) c.line(page, { x: MARGIN, y: row }, { x: A4.w - MARGIN, y: row }, t.hairline, 0.6);
        c.fit(page, item.label, { ...s.label, size: 9.5, color: t.id === 'noir' ? t.accent : t.ink },
          { x: MARGIN, y: row + mm(4), w: labelW, h: rowH - mm(8) }, { minSize: 7.5, maxLines: 2, verticalAlign: 'middle' });
        c.fit(page, item.value, { font: t.fonts.display, size: 58, leading: 1.06, color: t.ink },
          { x: MARGIN + labelW + GUTTER, y: row + mm(4), w: CONTENT.w - labelW - GUTTER, h: rowH - mm(8) }, { minSize: 12, maxLines: 4, verticalAlign: 'middle' });
      });
      c.line(page, { x: MARGIN, y: A4.h - BOTTOM }, { x: A4.w - MARGIN, y: A4.h - BOTTOM }, t.hairline, 0.6);
    }
    folio(c, s, page, issue);
    return;
  }
  // The tabloid leads with a cinema ticket when both cinema and music were supplied.
  const priorities = t.cover === 'tabloid' ? ['Кино', 'Музыка'] : ['Музыка', 'Кино'];
  const object = priorities.map(label => items.find(item => item.label === label && item.value.length <= 24)).find(Boolean);
  const feature = longest.value.length > 38 ? longest : object;
  let rest = items;
  if (feature) {
    const h = (A4.h - BOTTOM - y) * 0.43;
    if (feature === object) {
      tasteObject(c, s, page, feature.label === 'Музыка' ? 'music' : 'film',
        { x: MARGIN + mm(2), y, w: CONTENT.w - mm(4), h: Math.min(h, mm(74)) }, feature.label, feature.value, 0);
      y += Math.min(h, mm(74));
    } else {
      c.rect(page, { x: -BLEED, y, w: A4.w + 2 * BLEED, h }, t.soft);
      c.fit(page, feature.label, { ...s.label, color: t.ink }, { x: MARGIN, y: y + mm(5), w: CONTENT.w, h: mm(5) }, { minSize: 7, maxLines: 1 });
      c.fit(page, feature.value, { font: t.fonts.displayItalic, color: t.ink, size: 46, leading: 1.08 },
        { x: MARGIN, y: y + mm(12), w: CONTENT.w, h: h - mm(18) }, { minSize: 14, maxLines: 7, verticalAlign: 'middle' });
      y += h + mm(4);
    }
    rest = items.filter(item => item !== feature);
  }
  const rowH = (A4.h - BOTTOM - y) / rest.length;
  const labelW = CONTENT.w * 0.23;
  rest.forEach((item, i) => {
    const row = y + i * rowH;
    c.line(page, { x: MARGIN, y: row }, { x: A4.w - MARGIN, y: row }, t.hairline);
    c.fit(page, item.label, { ...s.label, size: 9, color: t.ink }, { x: MARGIN, y: row, w: labelW, h: rowH }, { minSize: 7, maxLines: 2, verticalAlign: 'middle' });
    c.fit(page, item.value, { font: t.fonts.display, size: feature ? 28 : 58, leading: 1.05, color: t.ink },
      { x: MARGIN + labelW + GUTTER, y: row + mm(2), w: CONTENT.w - labelW - GUTTER, h: rowH - mm(4) }, { minSize: 10, maxLines: 6, verticalAlign: 'middle' });
  });
  folio(c, s, page, issue);
}

type Fact = { value: string; label: string };

export function numbersCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, facts: Fact[], photo: PhotoRef | undefined, first: boolean) {
  const t = s.t;
  const poster = facts.length <= 3;
  const portrait = !poster && facts.length <= 6 && photo;
  const page = c.addPage('numbers', A4, portrait ? t.paper : t.dark);
  const ink = portrait ? t.ink : t.onDark;
  const highlight = portrait ? t.accent : t.darkAccent;
  const rule = portrait ? t.hairline : t.darkRule;
  let top = TOP + c.fit(page, r.title, { ...s.headline, size: first ? 42 : 26, color: ink },
    { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(36) }, { minSize: 17, maxLines: 2 });
  if (first && r.deck) top += mm(3) + subtitle(c, s, page, r.deck, top + mm(3), ink);
  top += mm(10);
  const area = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
  const setFact = (fact: Fact, box: Box, size: number, accented: boolean) => {
    c.line(page, { x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, rule, 0.75);
    const caption = { font: t.fonts.sansSemi, size: Math.min(21, Math.max(12, size / 5)), leading: 1.15, color: ink };
    const captionH = c.measure([{ text: fact.label, style: { ...caption, size: 9 } }], box.w);
    const numeralH = Math.min(box.h * 0.62, box.h - captionH - mm(10));
    const numH = c.fit(page, fact.value, { font: t.fonts.numeral, size, leading: 1.08, color: accented ? highlight : ink },
      { ...box, y: box.y + mm(2), h: numeralH }, { minSize: 10, maxLines: 1 });
    const y = box.y + numH + mm(4) + Math.min(numH * 0.06, mm(4));
    c.fit(page, fact.label, caption,
      { ...box, y, h: box.y + box.h - y - mm(2) }, { minSize: 8, maxLines: 6 });
  };
  if (poster) {
    const h = area.h / facts.length;
    facts.forEach((fact, i) => setFact(fact, { ...area, y: top + i * h, h }, 232, i === 0));
  } else {
    // Give the widest numeral an uninterrupted line. A portrait and the smaller numbers share the rest.
    const width = (fact: Fact) => c.metrics.width(t.fonts.numeral, fact.value, 50);
    const lead = facts.reduce((best, fact) => width(fact) > width(best) ? fact : best);
    const leadH = area.h * (portrait ? 0.37 : 0.33);
    setFact(lead, { ...area, h: leadH }, 152, true);
    const rest = facts.filter(fact => fact !== lead);
    const y = top + leadH;
    const h = area.h - leadH;
    let x = MARGIN, w = CONTENT.w;
    if (portrait) {
      const photoW = Math.min(CONTENT.w * 0.46, h * 0.8);
      figure(c, s, page, portrait, { x, y, w: photoW, h });
      x += photoW + GUTTER;
      w -= photoW + GUTTER;
    }
    const cols = portrait ? 1 : 2;
    const rows = Math.ceil(rest.length / cols);
    const cellW = (w - GUTTER * (cols - 1)) / cols;
    const rowH = h / rows;
    rest.forEach((fact, i) => setFact(fact, {
      x: x + (i % cols) * (cellW + GUTTER), y: y + Math.floor(i / cols) * rowH, w: cellW, h: rowH,
    }, 75, false));
  }
  folio(c, s, page, issue, undefined, portrait ? t.muted : ink);
}

/** «Одним словом»: every friend's word on a sticker label around the hero, on the issue's colour. */
export function wordsCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, words: Array<{ word: string; author: string }>, photo: PhotoRef | undefined) {
  const t = s.t;
  const page = c.addPage('words', A4, t.accent);
  const darkBg = luminance(t.accent) < 0.15;
  const second = t.cover === 'tabloid' ? t.soft : t.cover === 'noir' ? t.paper : darkBg ? t.dark : t.ink;
  const used = lockup(c, s, page, 'Одним', 'словом', { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { color: t.onAccent, scriptColor: second, maxSize: 96 });
  const sub = subtitle(c, s, page, `Друзья описали ${issue.name.acc} — каждому дали одно слово`, TOP + used + mm(1), t.onAccent);
  const top = TOP + used + sub + mm(10);
  const list = words.slice(0, 8);
  if (photo) {
    const fw = A4.w * 0.46;
    figure(c, s, page, photo, { x: (A4.w - fw) / 2, y: top + mm(26), w: fw, h: A4.h + BLEED - top - mm(26) + (hasFigure(photo) ? 0 : -BLEED - BOTTOM - mm(6)) });
  }
  const fills = (darkBg ? [t.decor.print, t.dark, t.soft] : [t.decor.print, '#1c1a19', t.soft]).filter((v, i, a) => a.indexOf(v) === i);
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
