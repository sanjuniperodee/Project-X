import { A4, BLEED, mm, type Box, type PhotoRef } from '../domain/document';
import type { Flowable } from '../domain/text';
import { aura, label, lockup, motif, print, rng, scriptWord, sprinkle, tape, tilt } from './glossy-decor';
import { CONTENT, folio, GUTTER, kicker, MARGIN, TOP, BOTTOM, type Issue, type Styles } from './glossy-kit';
import { paragraphs, photoGrid, type Composer } from './template';

/**
 * Cover Me rubrics added for the fuller issue (blitz, close circle, places, family album, the customer's
 * letter), the full-page posters made of the hero's own words and the photo spreads.
 */

type Rubric = { title: string; deck: string };

/** Rubric header on the first page: kicker, headline, deck. Returns the y where the content starts. */
function header(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, label: string, r: Rubric, width = CONTENT.w): number {
  kicker(c, s, page, label, { x: MARGIN, y: TOP, w: width, h: mm(5) });
  const used = c.fit(page, r.title, s.headline, { x: MARGIN, y: TOP + mm(8), w: width, h: mm(40) }, { minSize: 26, maxLines: 2 });
  const deckUsed = r.deck ? c.fit(page, r.deck, s.deck, { x: MARGIN, y: TOP + mm(11) + used, w: width, h: mm(14) }, { minSize: 10, maxLines: 2 }) : 0;
  return TOP + mm(22) + used + deckUsed;
}

/** Title lockup of an extras rubric with the rubric's own (AI) title under it. Returns the y where the content starts. */
function poster(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, big: string, script: string, r: Rubric, colors: { ink?: string; script?: string } = {}): number {
  const used = lockup(c, s, page, big, script, { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { maxSize: 92, color: colors.ink, scriptColor: colors.script });
  // A title that only repeats the lockup («Места силы») gives way to the deck.
  const line = r.title.toLocaleLowerCase('ru-RU').includes(big.toLocaleLowerCase('ru-RU')) ? r.deck : r.title;
  const sub = line ? c.fit(page, line, { ...s.deck, size: 15, ...(colors.ink ? { color: colors.ink } : {}) }, { x: MARGIN, y: TOP + used + mm(1), w: CONTENT.w * 0.78, h: mm(14) }, { minSize: 10, maxLines: 2 }) : 0;
  return TOP + used + sub + mm(8);
}

const INK = '#2b2622';

/** «Блиц»: quick questions as a chat — the question in a grey bubble, the answer shot back in the issue's colour. */
export function blitzPage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: Array<{ question: string; answer: string }>) {
  const t = s.t;
  const page = c.addPage('blitz', A4, t.soft);
  aura(page, A4.w * 0.88, mm(34), mm(90), t.cover === 'tabloid' ? t.card : t.accent, 0.22);
  const top = poster(c, s, page, 'Блиц', 'без раздумий', r);
  const list = items.slice(0, 10);
  const rows = Math.ceil(list.length / 2);
  const cellW = (CONTENT.w - GUTTER * 2) / 2;
  const cellH = Math.min(mm(52), (A4.h - BOTTOM - mm(2) - top) / rows);
  const f = (v: number) => v.toFixed(2);
  list.forEach((item, i) => {
    const x = MARGIN + (i % 2) * (cellW + GUTTER * 2);
    const y = top + Math.floor(i / 2) * cellH;
    // The question, from the left.
    const big = cellH > mm(40);
    const qStyle = { font: t.fonts.sans, size: big ? 10.5 : 9, leading: 1.2, color: INK };
    const qw = Math.min(cellW * 0.9, c.metrics.width(qStyle.font, item.question, qStyle.size) + mm(10));
    const qh = big ? mm(10) : mm(8.5);
    c.rect(page, { x, y, w: qw, h: qh }, t.decor.print, { radius: qh / 2 });
    c.fit(page, item.question, qStyle, { x: x + mm(4.5), y, w: qw - mm(8), h: qh }, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
    // The answer, from the right, sized to its text.
    const aStyle = { font: t.fonts.display, size: big ? 20 : 15.5, leading: 1.12, color: t.onAccent, uppercase: t.headlineUppercase };
    const maxW = cellW * 0.94;
    const natural = c.metrics.width(aStyle.font, t.headlineUppercase ? item.answer.toLocaleUpperCase('ru-RU') : item.answer, aStyle.size) + mm(11);
    const aw = Math.min(maxW, Math.max(mm(30), natural));
    const lines = Math.min(3, Math.ceil(natural / maxW));
    const ah = Math.min(cellH - qh - mm(8), mm(7) + lines * aStyle.size * aStyle.leading);
    const ax = x + cellW - aw;
    const ay = y + qh + mm(2.5);
    page.elements.push({ type: 'rect', box: { x: ax + mm(0.8), y: ay + mm(1.2), w: aw, h: ah }, fill: '#000000', opacity: 0.13, radius: mm(5) });
    c.rect(page, { x: ax, y: ay, w: aw, h: ah }, t.accent, { radius: mm(5) });
    const tx = ax + aw - mm(5);
    const ty = ay + ah;
    page.elements.push({ type: 'path', d: `M${f(tx - mm(6))} ${f(ty - mm(2.5))} Q${f(tx)} ${f(ty)} ${f(tx + mm(4.5))} ${f(ty + mm(3))} Q${f(tx - mm(0.5))} ${f(ty + mm(0.5))} ${f(tx - mm(0.5))} ${f(ty - mm(5))} Z`, fill: t.accent });
    c.fit(page, item.answer, aStyle, { x: ax + mm(5), y: ay + mm(1), w: aw - mm(10), h: ah - mm(2) }, { minSize: 9, maxLines: 3, verticalAlign: 'middle' });
  });
  sprinkle(page, s, `${issue.hero}:blitz`, [{ x: A4.w - MARGIN - mm(12), y: TOP + mm(30) }, { x: A4.w / 2, y: top + cellH * rows - mm(2) }], mm(15));
  folio(c, s, page, issue);
}

export interface Person {
  name: string;
  who: string;
  about: string;
  photo?: PhotoRef;
}

/** «Близкий круг»: the people closest to the hero as pasted-in prints, four to a page (two when there is room). */
export function peoplePages(c: Composer, s: Styles, issue: Issue, r: Rubric, people: Person[], room: boolean) {
  const t = s.t;
  const perPage = room ? 2 : 4;
  for (let start = 0; start < people.length; start += perPage) {
    const page = c.addPage('people', A4, t.soft);
    aura(page, A4.w * 0.12, A4.h * 0.5, mm(95), t.cover === 'tabloid' ? t.card : t.accent, 0.16);
    const top = start === 0 ? poster(c, s, page, 'Близкий', 'круг', r) : TOP + mm(4);
    const group = people.slice(start, start + perPage);
    const area: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
    // One or two people on a page get a row each, the print beside the words; four share a two-by-two grid.
    const wide = room || group.length <= 2;
    const rows = wide ? group.length : 2;
    const cellH = (area.h - GUTTER * (rows - 1)) / rows;
    group.forEach((person, i) => {
      const index = start + i;
      const cellW = wide ? area.w : (area.w - GUTTER) / 2;
      const x = wide ? area.x : area.x + (i % 2) * (cellW + GUTTER);
      const y = area.y + (wide ? i : Math.floor(i / 2)) * (cellH + GUTTER);
      const angle = (index % 2 === 0 ? -1 : 1) * (2 + (index % 3));
      const w = wide ? Math.min(cellW * 0.5, (cellH - mm(8)) / 1.145) : Math.min(cellW * 0.8, (cellH - mm(30)) / 1.145);
      const h = w * (0.055 + 0.89 + 0.2);
      // Wide rows alternate: the print on the left, then on the right.
      const flip = wide && index % 2 === 1;
      const cx = wide ? (flip ? x + cellW - w / 2 - mm(3) : x + w / 2 + mm(3)) : x + cellW / 2;
      const cy = y + h / 2 + mm(3);
      if (person.photo) print(c, s, page, person.photo, { cx, cy, w, angle, caption: person.name, ratio: 1, tape: true });
      else {
        // No photo: the print carries the initial.
        tilt(page, angle, { x: cx, y: cy }, (layer) => {
          layer.elements.push({ type: 'rect', box: { x: cx - w / 2 + mm(1.1), y: cy - h / 2 + mm(1.6), w, h }, fill: '#000000', opacity: 0.16 });
          c.rect(layer, { x: cx - w / 2, y: cy - h / 2, w, h }, t.decor.print);
          c.rect(layer, { x: cx - w * 0.445, y: cy - h / 2 + w * 0.055, w: w * 0.89, h: w * 0.89 }, t.accent);
          c.fit(layer, person.name.charAt(0), { font: t.fonts.display, size: w * 0.5, leading: 1, color: t.onAccent, align: 'center', uppercase: true }, { x: cx - w * 0.445, y: cy - h / 2 + w * 0.055, w: w * 0.89, h: w * 0.89 }, { minSize: 30, maxLines: 1, verticalAlign: 'middle' });
          c.fit(layer, person.name, { font: t.fonts.hand, size: w * 0.1, leading: 1, color: INK, align: 'center' }, { x: cx - w * 0.445, y: cy + h / 2 - w * 0.17, w: w * 0.89, h: w * 0.13 }, { minSize: 7, maxLines: 1, verticalAlign: 'middle' });
        });
      }
      const textBox: Box = wide ? { x: flip ? x : x + w + mm(14), y: y + mm(14), w: cellW - w - mm(16), h: cellH - mm(16) } : { x: x + mm(3), y: y + h + mm(8), w: cellW - mm(6), h: cellH - h - mm(9) };
      const align = wide ? ('left' as const) : ('center' as const);
      let ty = textBox.y;
      if (wide) ty += c.fit(page, person.name, { ...s.headline, size: 42 }, { ...textBox, h: mm(34) }, { minSize: 18, maxLines: 2 }) + mm(3);
      if (person.who) ty += c.fit(page, person.who, { ...s.label, color: t.kickerColor === 'ink' ? t.ink : t.accent, align }, { ...textBox, y: ty, h: mm(4) }, { minSize: 5, maxLines: 1 }) + mm(2.5);
      if (person.about) c.fit(page, person.about, wide ? { ...s.lede, size: s.lede.size * 1.35 } : { ...s.body, size: s.body.size * 1.08, align }, { ...textBox, y: ty, h: textBox.y + textBox.h - ty }, { minSize: 7, maxLines: wide ? 10 : 4, verticalAlign: 'top' });
    });
    if (start === 0) motif(page, s, A4.w - MARGIN - mm(10), TOP + mm(30), mm(18), { angle: 14 });
    folio(c, s, page, issue);
  }
}

export interface Place {
  name: string;
  story: string;
  photos: PhotoRef[];
}

/** «Места силы»: every place as a travel print with its name on a label and the story under it. */
export function placesPages(c: Composer, s: Styles, issue: Issue, r: Rubric, places: Place[], room: boolean) {
  const t = s.t;
  const perPage = room ? 1 : 2;
  for (let start = 0; start < places.length; start += perPage) {
    const page = c.addPage('places', A4, t.soft);
    aura(page, A4.w * 0.9, A4.h * 0.6, mm(100), t.cover === 'tabloid' ? t.card : t.accent, 0.16);
    const top = start === 0 ? poster(c, s, page, 'Места', 'силы', r) : TOP + mm(4);
    const group = places.slice(start, start + perPage);
    // A place alone on the last page takes the whole page rather than leaving half of it empty.
    const blockH = (A4.h - BOTTOM - top - GUTTER * (group.length - 1)) / group.length;
    group.forEach((place, i) => {
      const index = start + i;
      const y = top + i * (blockH + GUTTER);
      const [main, second] = place.photos;
      const lone = group.length === 1;
      const textH = lone ? mm(64) : mm(34);
      let photoBottom = y;
      if (main) {
        // The main photo as a wide print, a second one pasted over its corner.
        const w = Math.min(CONTENT.w - (second ? mm(26) : mm(6)), (blockH - textH - mm(6)) / 0.87);
        const ratio = Math.min(lone ? 1.05 : 0.78, Math.max(0.5, (blockH - textH - mm(6)) / w - 0.195) / 0.89);
        const h = w * (0.055 + 0.89 * ratio + 0.14);
        const cx = MARGIN + w / 2 + mm(2);
        const tiltBy = index % 2 === 0 ? -1.6 : 1.4;
        print(c, s, page, main, { cx, cy: y + h / 2 + mm(2), w, angle: tiltBy, ratio, tape: true, focusY: 0.5 });
        if (second) {
          const sw = Math.min(mm(62), CONTENT.w * 0.36);
          print(c, s, page, second, { cx: A4.w - MARGIN - sw / 2, cy: y + h - sw * 0.42, w: sw, angle: -tiltBy * 3, ratio: 1, tape: true });
        }
        photoBottom = y + h + mm(2);
        label(c, s, page, place.name, MARGIN + mm(8) + Math.min(mm(70), w * 0.32), photoBottom - mm(5), { size: lone ? 19 : 16, fill: t.accent, color: t.onAccent, angle: -tiltBy * 1.5, maxWidth: CONTENT.w * 0.7 });
      } else {
        c.fit(page, place.name, { font: t.fonts.display, size: 30, leading: 1.02, color: t.ink, uppercase: t.headlineUppercase }, { x: MARGIN, y, w: CONTENT.w, h: mm(14) }, { minSize: 14, maxLines: 1 });
        photoBottom = y + mm(14);
      }
      if (place.story) {
        const storyY = photoBottom + mm(9);
        c.fit(page, place.story, { ...s.lede, size: s.lede.size * (lone ? 1.5 : 1) }, { x: MARGIN, y: storyY, w: CONTENT.w * 0.86, h: y + blockH - storyY }, { minSize: 8, maxLines: lone ? 10 : 4, verticalAlign: 'top' });
      }
    });
    folio(c, s, page, issue);
  }
}

/** «Семейный альбом»: the childhood photos that did not go to «Тогда и сейчас», pasted in as prints. */
export function albumPage(c: Composer, s: Styles, issue: Issue, r: Rubric, photos: PhotoRef[]) {
  const t = s.t;
  const page = c.addPage('album', A4, t.panel);
  aura(page, A4.w * 0.85, A4.h * 0.35, mm(100), t.cover === 'tabloid' ? t.card : t.accent, 0.16);
  const top = poster(c, s, page, 'Семейный', 'альбом', r);
  const frame: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top - mm(4) };
  const boxes = photoGrid(frame, photos.length, mm(5));
  const random = rng(`${issue.hero}:album`);
  photos.forEach((photo, i) => {
    const box = boxes[i]!;
    const w = Math.min(box.w * 0.95, (box.h * 0.95) / 0.86);
    const ratio = Math.min(1.3, Math.max(0.6, ((box.h * 0.95) / w - 0.195) / 0.89));
    print(c, s, page, photo, { cx: box.x + box.w / 2, cy: box.y + box.h / 2, w, angle: (i % 2 === 0 ? -1 : 1) * (1.5 + random() * 2), ratio, tape: i % 2 === 0, focusY: 0.35 });
  });
  sprinkle(page, s, `${issue.hero}:album:s`, [{ x: A4.w - MARGIN - mm(8), y: top - mm(4) }, { x: MARGIN + mm(6), y: A4.h - BOTTOM - mm(8) }], mm(17));
  folio(c, s, page, issue);
}

/**
 * «Письмо герою»: the customer's own words as a handwritten letter on a sheet of paper, their
 * photo taped to its corner, signed in script; closes the issue.
 */
export function heroLetterPages(c: Composer, s: Styles, issue: Issue, r: Rubric, letter: { text: string; signature: string }, photo: PhotoRef | undefined) {
  const t = s.t;
  const sheetW = CONTENT.w + mm(4);
  const width = sheetW - mm(30);
  // A short letter is written large: it should fill its sheet like a real note would.
  const firstRoom = A4.h - BOTTOM - TOP - mm(22) - mm(photo ? 88 : 54) - mm(26);
  const set = (size: number) => paragraphs(letter.text).map((p) => ({ text: p, style: { font: t.fonts.hand, size, leading: 1.28, color: INK, paragraphSpacing: size * 0.45 } }));
  const size = [32, 28, 24, 21, 19].find((k) => c.measure(set(k), width) <= firstRoom) ?? 17;
  const story = c.story(set(size), width);
  let first = true;
  while (first || !story.done) {
    const page = c.addPage('hero-letter', A4, t.soft);
    aura(page, A4.w * 0.15, A4.h * 0.2, mm(95), t.cover === 'tabloid' ? t.card : t.accent, 0.18);
    const sheet = { x: (A4.w - sheetW) / 2, y: TOP + mm(first ? 16 : 2), w: sheetW, h: A4.h - BOTTOM - TOP - mm(first ? 22 : 8) };
    const x = sheet.x + mm(15);
    let textTop = sheet.y + mm(14);
    const pw = mm(58);
    tilt(page, first ? -1 : 0.8, { x: A4.w / 2, y: sheet.y + sheet.h / 2 }, (layer) => {
      layer.elements.push({ type: 'rect', box: { x: sheet.x + mm(1.4), y: sheet.y + mm(2), w: sheet.w, h: sheet.h }, fill: '#000000', opacity: 0.15 });
      c.rect(layer, sheet, t.decor.print, { stroke: { color: '#d8d2ca', width: 0.3 } });
      if (first) {
        const ph = photo ? print(c, s, layer, photo, { cx: sheet.x + sheet.w - pw / 2 - mm(8), cy: sheet.y + mm(10) + (pw * 1.2) / 2, w: pw, angle: 5, ratio: 1.05, tape: true }) : 0;
        c.fit(layer, r.title || 'Письмо герою', { ...s.label, color: '#8d8782' }, { x, y: sheet.y + mm(12), w: width - (photo ? pw + mm(8) : 0), h: mm(4) }, { minSize: 5, maxLines: 1 });
        scriptWord(c, s, layer, `${issue.hero},`, { x: x - mm(2), y: sheet.y + mm(20), w: width - (photo ? pw + mm(10) : 0), h: mm(26) }, { angle: -3 });
        textTop = sheet.y + Math.max(mm(54), photo ? ph + mm(18) : 0);
      }
      const frame = { x, y: textTop, w: width, h: sheet.y + sheet.h - textTop - mm(26) };
      const used = c.flow(layer, story, [frame]);
      if (story.done && letter.signature) scriptWord(c, s, layer, letter.signature, { x: x + width - mm(96), y: Math.min(textTop + used + mm(5), sheet.y + sheet.h - mm(24)), w: mm(96), h: mm(18) }, { angle: -4, align: 'right' });
      tape(layer, s, sheet.x + mm(22), sheet.y + mm(0.5), mm(34), -6);
    });
    motif(page, s, sheet.x + mm(10), sheet.y + sheet.h - mm(2), mm(18), { angle: -14 });
    folio(c, s, page, issue);
    first = false;
  }
}

/** A full-page poster made of the hero's or a friend's own words. */
export type Poster =
  | { kind: 'quote'; text: string; author: string; anchor: string; own: boolean }
  | { kind: 'words'; words: string[]; anchor: string; own: boolean };

export function posterPage(c: Composer, s: Styles, issue: Issue, poster: Poster, dark: boolean) {
  if (poster.kind === 'quote') return quotePage(c, s, poster, dark);
  // Manifesto: the three words about the hero, one per line, as large as the page allows.
  const t = s.t;
  // «Глянец» keeps its posters black and white: ink on paper, or paper on ink.
  const editorial = t.quotes === 'editorial';
  const bg = dark ? t.dark : editorial ? t.paper : t.accent;
  const ink = dark ? t.onDark : editorial ? t.ink : t.onAccent;
  const second = dark ? t.darkAccent : editorial ? t.accent : t.cover === 'tabloid' ? t.soft : t.cover === 'noir' ? t.paper : t.ink;
  const page = c.addPage('manifesto', A4, bg);
  kicker(c, s, page, `${issue.hero} в трёх словах`, { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(5) }, t.kicker === 'bar' ? '#000000' : ink);
  const words = poster.words.slice(0, 4);
  const top = TOP + mm(30);
  const rowH = (A4.h - BOTTOM - mm(10) - top) / words.length;
  words.forEach((word, i) => {
    c.fit(page, word, { font: i % 2 === 0 ? t.fonts.display : t.fonts.displayItalic, size: 110, leading: 1, color: i % 2 === 0 ? ink : second, align: i % 2 === 0 ? 'left' : 'right', uppercase: t.headlineUppercase }, { x: MARGIN, y: top + i * rowH, w: CONTENT.w, h: rowH * 0.9 }, { minSize: 28, maxLines: 1, verticalAlign: 'middle' });
  });
  folio(c, s, page, undefined, undefined, dark ? t.darkRule : ink);
}

/**
 * A full-page quote. Quote pages of one issue take turns between four looks, so a run of them
 * never repeats: the style's own page (light or dark, as the caller alternates them), a
 * handwritten note taped to tinted paper, and a page in the issue's colour.
 */
export function quotePage(c: Composer, s: Styles, quote: { text: string; author: string }, dark: boolean) {
  const t = s.t;
  const turn = c.pages.filter((p) => p.kind === 'quote').length % 4;
  if (turn === 1) return noteQuotePage(c, s, quote);
  if (turn === 3) {
    const colours = t.quotes === 'editorial'
      ? { bg: t.accent, ink: t.onAccent, rule: t.onAccent, by: t.onAccent, sticker: t.onAccent }
      : { bg: t.soft, ink: t.ink, rule: t.accent, by: t.muted, sticker: t.accent };
    return centredQuotePage(c, s, quote, colours);
  }
  if (t.quotes === 'editorial') {
    return centredQuotePage(c, s, quote, dark
      ? { bg: t.dark, ink: t.onDark, rule: t.onDark, by: t.darkAccent, sticker: t.accent, folio: t.darkRule }
      : { bg: t.paper, ink: t.ink, rule: t.accent, by: t.muted, sticker: t.accent });
  }
  const bg = dark ? t.dark : t.accent;
  const text = dark ? t.onDark : t.onAccent;
  const mark = dark ? t.darkAccent : t.onAccent;
  const page = c.addPage('quote', A4, bg);
  c.fit(page, '«', { font: t.fonts.display, size: 200, leading: 1, color: mark }, { x: MARGIN - mm(2), y: mm(36), w: mm(60), h: mm(60) }, { minSize: 100, maxLines: 1 });
  const used = c.fit(page, quote.text, { font: t.fonts.displayItalic, size: 44, leading: 1.12, color: text, uppercase: t.headlineUppercase }, { x: MARGIN, y: mm(96), w: CONTENT.w, h: mm(130) }, { minSize: 18, maxLines: 8 });
  c.fit(page, `— ${quote.author}`, { ...s.kicker, color: dark ? t.darkAccent : text, size: 9 }, { x: MARGIN, y: mm(104) + used, w: CONTENT.w, h: mm(6) }, { minSize: 6, maxLines: 1 });
  sprinkle(page, s, `${quote.author}:${quote.text.length}`, [
    { x: A4.w - MARGIN - mm(22), y: A4.h - BOTTOM - mm(30) },
    { x: A4.w - MARGIN - mm(48), y: A4.h - BOTTOM - mm(14) },
    { x: A4.w - MARGIN - mm(14), y: mm(52) },
  ], mm(24), [mark, text]);
  folio(c, s, page, undefined, undefined, dark ? t.darkRule : t.onAccent);
}

/**
 * One photo across two facing pages. Called on a left-hand (even) page: the same photo is drawn on both
 * pages, positioned over the whole spread and clipped to each page with its outer bleed.
 */
export function spreadPages(c: Composer, s: Styles, photo: PhotoRef) {
  const W = 2 * A4.w + 2 * BLEED;
  const H = A4.h + 2 * BLEED;
  const scale = Math.max(W / photo.width, H / photo.height);
  const w = photo.width * scale;
  const h = photo.height * scale;
  const crop: Box = { x: -BLEED + (W - w) / 2, y: -BLEED + (H - h) * 0.4, w, h };
  // Each half runs into the bleed on the spine side too, so no edge shows if the fold is a hair off.
  const left = c.addPage('spread', A4, s.t.shadow);
  c.image(left, photo, { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: H }, { crop });
  const right = c.addPage('spread', A4, s.t.shadow);
  c.image(right, photo, { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: H }, { crop: { ...crop, x: crop.x - A4.w } });
}

interface QuoteColours {
  bg: string;
  ink: string;
  rule: string;
  by: string;
  sticker: string;
  folio?: string;
}

/** A quote as a fashion-magazine page: centred display type, a hairline, the byline, the style's sticker. */
function centredQuotePage(c: Composer, s: Styles, quote: { text: string; author: string }, k: QuoteColours) {
  const t = s.t;
  const page = c.addPage('quote', A4, k.bg);
  aura(page, A4.w * 0.1, A4.h * 0.12, mm(90), k.sticker, 0.16);
  aura(page, A4.w * 0.92, A4.h * 0.9, mm(105), k.sticker, 0.2);
  const w = CONTENT.w - mm(24);
  const x = MARGIN + mm(12);
  c.fit(page, 'Цитата номера', { ...s.kicker, color: k.ink, align: 'center' }, { x, y: mm(70), w, h: mm(5) }, { minSize: 6, maxLines: 1 });
  c.line(page, { x: A4.w / 2 - mm(10), y: mm(80) }, { x: A4.w / 2 + mm(10), y: mm(80) }, k.rule, 0.8);
  const box = { x, y: mm(92), w, h: mm(120) };
  const used = c.fit(page, `«${quote.text.replace(/^[«"]|[»"]$/g, '')}»`, { font: t.fonts.display, size: 40, leading: 1.14, color: k.ink, align: 'center', uppercase: t.headlineUppercase }, box, { minSize: 18, maxLines: 7 });
  c.fit(page, quote.author, { ...s.kicker, color: k.by, align: 'center', size: 8 }, { x, y: box.y + used + mm(12), w, h: mm(5) }, { minSize: 6, maxLines: 1 });
  motif(page, s, A4.w / 2, box.y + used + mm(32), mm(20), { angle: -12, color: k.sticker });
  folio(c, s, page, undefined, undefined, k.folio ?? k.by);
}

/** The quote as a note by hand, taped to tinted paper at an angle, with a script word and stickers around it. */
function noteQuotePage(c: Composer, s: Styles, quote: { text: string; author: string }) {
  const t = s.t;
  const page = c.addPage('quote', A4, t.soft);
  const seed = `${quote.author}:${quote.text.length}`;
  const w = mm(150);
  const h = mm(160);
  const cx = A4.w / 2;
  const cy = A4.h / 2 + mm(8);
  const x = cx - w / 2;
  const y = cy - h / 2;
  const ink = '#2b2622';
  tilt(page, -2.5, { x: cx, y: cy }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: x + mm(1.4), y: y + mm(2), w, h }, fill: '#000000', opacity: 0.15 });
    layer.elements.push({ type: 'rect', box: { x, y, w, h }, fill: t.decor.print, stroke: { color: '#d8d2ca', width: 0.3 } });
    // A margin line, like a page from a notebook.
    c.line(layer, { x: x + mm(16), y: y + mm(8) }, { x: x + mm(16), y: y + h - mm(8) }, t.accent, 0.4);
    const used = c.fit(layer, quote.text.replace(/^[«"]|[»"]$/g, ''), { font: t.fonts.hand, size: 36, leading: 1.12, color: ink }, { x: x + mm(22), y: y + mm(20), w: w - mm(34), h: h - mm(52) }, { minSize: 16, maxLines: 9 });
    c.fit(layer, `— ${quote.author}`, { font: t.fonts.hand, size: 20, leading: 1, color: t.accent === t.decor.print ? ink : t.accent, align: 'right' }, { x: x + mm(22), y: y + mm(26) + used, w: w - mm(34), h: mm(10) }, { minSize: 11, maxLines: 1 });
    tape(layer, s, cx - mm(30), y + mm(1), mm(34), -8);
    tape(layer, s, cx + mm(36), y + mm(0.5), mm(30), 6);
  });
  scriptWord(c, s, page, 'от души', { x: MARGIN, y: TOP + mm(4), w: mm(100), h: mm(26) }, { angle: -6 });
  sprinkle(page, s, seed, [
    { x: A4.w - MARGIN - mm(16), y: TOP + mm(22) },
    { x: MARGIN + mm(14), y: A4.h - BOTTOM - mm(20) },
    { x: A4.w - MARGIN - mm(20), y: A4.h - BOTTOM - mm(12) },
  ], mm(22));
  folio(c, s, page, undefined, undefined, t.muted);
}
