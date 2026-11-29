import { luminance } from '../domain/color';
import { A4, BLEED, mm, type Box, type PhotoRef } from '../domain/document';
import { label, print, rng } from './glossy-decor';
import {
  balancedColumnBreak,
  BOTTOM,
  CONTENT,
  folio,
  GUTTER,
  kicker,
  MARGIN,
  palette,
  pullQuote,
  rubricHeader,
  rule,
  TOP,
  type Issue,
  type Styles,
  type Surface,
} from './glossy-kit';
import { paragraphs, photoGrid, type Composer } from './template';

/**
 * Cover Me rubrics added for the fuller issue (blitz, close circle, places, family album, the customer's
 * letter), the full-page posters made of the hero's own words and the photo spreads.
 */

type Rubric = { title: string; deck: string };

const INK = '#2b2622';

type BlitzItem = { question: string; answer: string };

/** Each question stays with its answer. A longer answer takes more of its column. */
function blitzColumn(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, items: BlitzItem[], box: Box, size: number, display: boolean, surface: Surface) {
  const t = s.t;
  const p = palette(t, surface);
  const question = { ...s.question, font: t.fonts.sansSemi, size: display ? 13 : 11, color: p.ink, leading: 1.15 };
  const answer = { font: display ? t.fonts.display : t.fonts.serif, size, leading: display ? 1.04 : 1.16, color: p.ink };
  const heights = items.map(item => c.measure([{ text: item.question, style: question }], box.w)
    + mm(6) + c.measure([{ text: item.answer, style: answer }], box.w));
  const total = heights.reduce((sum, h) => sum + h, 0);
  let y = box.y;
  items.forEach((item, i) => {
    const h = box.h * heights[i]! / total;
    rule(c, s, page, box.x, y, box.w, { surface, thickness: 0.6 });
    const qh = c.fit(page, item.question, question, { ...box, y: y + mm(3), h: mm(13) }, { minSize: 8, maxLines: 2 });
    const answerY = y + mm(5) + qh;
    c.fit(page, item.answer, answer, { ...box, y: answerY, h: y + h - answerY - mm(3) }, { minSize: 9, maxLines: 12 });
    y += h;
  });
}

export function blitzPage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: BlitzItem[], surface?: Surface) {
  const shortList = items.length <= 3;
  const interview = !shortList && items.reduce((n, item) => n + item.answer.length, 0) > 44 * items.length;
  const resolved: Surface = surface ?? (interview ? 'paper' : 'tint');
  const p = palette(s.t, resolved);
  const page = c.addPage('blitz', A4, p.bg);
  const hasKicker = !/блиц/i.test(r.title);
  let y = rubricHeader(c, s, page, {
    kicker: hasKicker ? 'Блиц' : undefined,
    title: r.title,
    deck: r.deck,
    surface: resolved,
    size: interview ? 52 : 38,
    minSize: 19,
    maxLines: 2,
    titleMaxH: mm(39),
    gapAfter: mm(9),
  });
  let rest = items;
  if (shortList) {
    blitzColumn(c, s, page, items, { x: MARGIN, y, w: CONTENT.w, h: A4.h - BOTTOM - y }, 94, true, resolved);
  } else {
    if (!interview) {
      // The snappiest reply opens the page at display scale; its question travels with it.
      const lead = items.reduce((best, item) => item.answer.length < best.answer.length ? item : best);
      const h = (A4.h - BOTTOM - y) * 0.31;
      blitzColumn(c, s, page, [lead], { x: MARGIN, y, w: CONTENT.w, h }, 70, true, resolved);
      rest = items.filter(item => item !== lead);
      y += h;
    }
    const w = (CONTENT.w - 2 * GUTTER) / 2;
    const size = interview ? 23 : 26;
    // Balance the two columns by their copy, preserving reading order down each one.
    const weights = rest.map(item => mm(14) + c.measure([{ text: item.answer, style: { ...s.lede, size } }], w));
    const split = balancedColumnBreak(weights);
    [rest.slice(0, split), rest.slice(split)].forEach((group, col) => {
      blitzColumn(c, s, page, group, { x: MARGIN + col * (w + 2 * GUTTER), y, w, h: A4.h - BOTTOM - y }, size, false, resolved);
    });
  }
  folio(c, s, page, issue, undefined, { surface: resolved });
}

export interface Person {
  name: string;
  who: string;
  about: string;
  photo?: PhotoRef;
}

/** «Близкий круг»: the people closest to the hero, four to a page (two when there is room). */
export function peoplePages(c: Composer, s: Styles, issue: Issue, r: Rubric, people: Person[], room: boolean, nextSurface?: () => Surface) {
  const t = s.t;
  const perPage = room ? 2 : 4;
  for (let start = 0; start < people.length; start += perPage) {
    const surface: Surface = nextSurface ? nextSurface() : 'tint';
    const p = palette(t, surface);
    const page = c.addPage('people', A4, p.bg);
    const top = start === 0
      ? rubricHeader(c, s, page, {
          kicker: /близкий круг/i.test(r.title) ? undefined : 'Близкий круг',
          title: r.title,
          deck: r.deck,
          surface,
          gapAfter: mm(8),
        })
      : rubricHeader(c, s, page, { title: r.title, surface, continuation: true, gapAfter: mm(6) });
    const group = people.slice(start, start + perPage);
    const area: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
    // One or two people on a page get a row each, the photo beside the words; four share a two-by-two grid.
    const wide = room || group.length <= 2;
    const rows = wide ? group.length : 2;
    const cellH = (area.h - GUTTER * (rows - 1)) / rows;
    group.forEach((person, i) => {
      const index = start + i;
      let ty0 = 0;
      const cellW = wide ? area.w : (area.w - GUTTER) / 2;
      const x = wide ? area.x : area.x + (i % 2) * (cellW + GUTTER);
      const y = area.y + (wide ? i : Math.floor(i / 2)) * (cellH + GUTTER);
      const angle = (index % 2 === 0 ? -1 : 1) * (1.2 + (index % 2) * 0.6);
      // Without a photo the words take the whole cell: a placeholder print with an initial reads as a template.
      const w = !person.photo ? 0 : wide ? Math.min(cellW * 0.5, (cellH - mm(8)) / 1.145) : Math.min(cellW * 0.8, (cellH - mm(30)) / 1.145);
      const h = w * (0.055 + 0.89 + 0.2);
      // Wide rows alternate: the photo on the left, then on the right.
      const flip = wide && index % 2 === 1;
      const cx = wide ? (flip ? x + cellW - w / 2 - mm(3) : x + w / 2 + mm(3)) : x + cellW / 2;
      const cy = y + h / 2 + mm(3);
      if (person.photo) print(c, s, page, person.photo, { cx, cy, w, angle, caption: person.name, ratio: 1, tape: false });
      const textBox: Box = !person.photo
        ? { x: x + mm(2), y: y + mm(4), w: cellW - mm(4), h: cellH - mm(6) }
        : wide
          ? { x: flip ? x : x + w + mm(14), y: y + mm(14), w: cellW - w - mm(16), h: cellH - mm(16) }
          : { x: x + mm(3), y: y + h + mm(8), w: cellW - mm(6), h: cellH - h - mm(9) };
      const align = wide || !person.photo ? ('left' as const) : ('center' as const);
      if (!person.photo) {
        rule(c, s, page, textBox.x, y, textBox.w, { variant: 'strong', surface });
        ty0 = textBox.y + c.fit(page, person.name, { ...s.headline, size: wide ? 42 : 30, color: p.ink }, { ...textBox, h: mm(28) }, { minSize: 16, maxLines: 2 }) + mm(3);
      }
      let ty = person.photo ? textBox.y : ty0;
      if (wide && person.photo) ty += c.fit(page, person.name, { ...s.headline, size: 42, color: p.ink }, { ...textBox, h: mm(34) }, { minSize: 18, maxLines: 2 }) + mm(3);
      if (person.who) ty += c.fit(page, person.who, { ...s.label, color: t.kickerColor === 'ink' ? p.ink : p.accent, align }, { ...textBox, y: ty, h: mm(4) }, { minSize: 5, maxLines: 1 }) + mm(2.5);
      if (person.about) c.fit(page, person.about, wide || !person.photo ? { ...s.lede, size: s.lede.size * (wide ? 1.35 : 1.1), color: p.ink } : { ...s.body, size: s.body.size * 1.08, color: p.ink, align }, { ...textBox, y: ty, h: textBox.y + textBox.h - ty }, { minSize: 7, maxLines: wide ? 10 : 4, verticalAlign: 'top' });
    });
    folio(c, s, page, issue, undefined, { surface });
  }
}

export interface Place {
  name: string;
  story: string;
  photos: PhotoRef[];
}

/** «Места силы»: every place with its photo, name and story. */
export function placesPages(c: Composer, s: Styles, issue: Issue, r: Rubric, places: Place[], room: boolean, nextSurface?: () => Surface) {
  const t = s.t;
  // Places without photos are a list of names and stories: one page holds them all.
  const perPage = places.some((p) => p.photos.length > 0) ? (room ? 1 : 2) : 4;
  for (let start = 0; start < places.length; start += perPage) {
    const surface: Surface = nextSurface ? nextSurface() : 'paper';
    const p = palette(t, surface);
    const page = c.addPage('places', A4, p.bg);
    const top = start === 0
      ? rubricHeader(c, s, page, {
          kicker: /места силы/i.test(r.title) ? undefined : 'Места силы',
          title: r.title,
          deck: r.deck,
          surface,
          gapAfter: mm(8),
        })
      : rubricHeader(c, s, page, { title: r.title, surface, continuation: true, gapAfter: mm(6) });
    const group = places.slice(start, start + perPage);
    // A place alone on the last page takes the whole page rather than leaving half of it empty.
    const blockH = (A4.h - BOTTOM - top - GUTTER * (group.length - 1)) / group.length;
    group.forEach((place, i) => {
      const index = start + i;
      const y = top + i * (blockH + GUTTER);
      const [main, second] = place.photos;
      const lone = group.length === 1 && Boolean(main);
      const tiltBy = index % 2 === 0 ? -1.6 : 1.4;
      if (main && !lone && !second) {
        // Two places on a page, single photo: print beside its story so the row uses the full width.
        const w = Math.min(CONTENT.w * 0.48, (blockH - mm(10)) / 0.87);
        const ratio = Math.min(0.85, Math.max(0.62, ((blockH - mm(10)) / w - 0.195) / 0.89));
        const h = w * (0.055 + 0.89 * ratio + 0.14);
        const flip = index % 2 === 1;
        const cx = flip ? A4.w - MARGIN - w / 2 - mm(2) : MARGIN + w / 2 + mm(2);
        const cy = y + blockH / 2;
        print(c, s, page, main, { cx, cy, w, angle: tiltBy, ratio, tape: true, focusY: 0.5 });
        const tx = flip ? MARGIN : MARGIN + w + mm(12);
        const tw = CONTENT.w - w - mm(12);
        const ly = cy - h / 2 + mm(10);
        label(c, s, page, place.name, tx + Math.min(tw / 2, mm(44)), ly, { size: 15, fill: t.accent, color: t.onAccent, angle: -tiltBy * 1.2, maxWidth: tw });
        if (place.story) {
          const storyY = ly + mm(13);
          c.fit(page, place.story, { ...s.lede, size: s.lede.size * 1.05 }, { x: tx, y: storyY, w: tw, h: y + blockH - storyY - mm(2) }, { minSize: 8.5, maxLines: 6, verticalAlign: 'top' });
        }
        return;
      }
      const textH = lone ? mm(64) : mm(30);
      let photoBottom = y;
      if (main) {
        // The main photo as a wide print, a second one placed cleanly beside its corner.
        const w = Math.min(CONTENT.w - (second ? mm(26) : mm(6)), (blockH - textH - mm(6)) / 0.87);
        const ratio = Math.min(lone ? 1.05 : 0.78, Math.max(0.5, (blockH - textH - mm(6)) / w - 0.195) / 0.89);
        const h = w * (0.055 + 0.89 * ratio + 0.14);
        const cx = MARGIN + w / 2 + mm(2);
        const tiltBy = index % 2 === 0 ? -1 : 1;
        print(c, s, page, main, { cx, cy: y + h / 2 + mm(2), w, angle: tiltBy, ratio, tape: false, focusY: 0.5 });
        if (second) {
          const sw = Math.min(mm(62), CONTENT.w * 0.36);
          print(c, s, page, second, { cx: A4.w - MARGIN - sw / 2, cy: y + h - sw * 0.42, w: sw, angle: -tiltBy * 1.5, ratio: 1, tape: false });
        }
        photoBottom = y + h + mm(2);
        label(c, s, page, place.name, MARGIN + mm(8) + Math.min(mm(70), w * 0.32), photoBottom - mm(5), { size: lone ? 19 : 16, fill: t.accent, color: t.onAccent, angle: 0, maxWidth: CONTENT.w * 0.7 });
      } else {
        rule(c, s, page, MARGIN, y, CONTENT.w, { surface });
        c.fit(page, place.name, { font: t.fonts.display, size: 30, leading: 1.02, color: p.ink, uppercase: t.headlineUppercase }, { x: MARGIN, y: y + mm(3), w: CONTENT.w, h: mm(14) }, { minSize: 14, maxLines: 1 });
        photoBottom = y + mm(17);
      }
      if (place.story) {
        const storyY = photoBottom + mm(8);
        c.fit(page, place.story, { ...s.lede, size: s.lede.size * (lone ? 1.5 : 1), color: p.ink }, { x: MARGIN, y: storyY, w: CONTENT.w * 0.86, h: y + blockH - storyY }, { minSize: 8, maxLines: lone ? 10 : 4, verticalAlign: 'top' });
      }
    });
    folio(c, s, page, issue, undefined, { surface });
  }
}

/** «Семейный альбом»: the childhood photos that did not go to «Тогда и сейчас». */
export function albumPage(c: Composer, s: Styles, issue: Issue, r: Rubric, photos: PhotoRef[], surface: Surface = 'tint') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('album', A4, p.bg);
  const top = rubricHeader(c, s, page, {
    kicker: /семейный альбом/i.test(r.title) ? undefined : 'Семейный альбом',
    title: r.title,
    deck: r.deck,
    surface,
    gapAfter: mm(8),
  });
  const frame: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top - mm(4) };
  const boxes = photoGrid(frame, photos.length, mm(5));
  const random = rng(`${issue.hero}:album`);
  photos.forEach((photo, i) => {
    const box = boxes[i]!;
    const w = Math.min(box.w * 0.95, (box.h * 0.95) / 0.86);
    const ratio = Math.min(1.3, Math.max(0.6, ((box.h * 0.95) / w - 0.195) / 0.89));
    print(c, s, page, photo, { cx: box.x + box.w / 2, cy: box.y + box.h / 2, w, angle: (i % 2 === 0 ? -1 : 1) * (0.8 + random() * 1), ratio, tape: false, focusY: 0.35 });
  });
  folio(c, s, page, issue, undefined, { surface });
}

/**
 * «Письмо герою»: the customer's own words on an editorial stationery sheet, with their photo and signature;
 * closes the issue. Uses the handwritten body font (not the display script face, which is rationed to 2 pages).
 */
export function heroLetterPages(c: Composer, s: Styles, issue: Issue, r: Rubric, letter: { text: string; signature: string }, photo: PhotoRef | undefined, nextSurface?: () => Surface) {
  const t = s.t;
  const sheetW = CONTENT.w + mm(4);
  const width = sheetW - mm(30);
  // A short letter is written large: it should fill its sheet like a real note would.
  const firstRoom = A4.h - BOTTOM - TOP - mm(22) - mm(photo ? 84 : 52) - mm(26);
  const set = (size: number) => paragraphs(letter.text).map((p) => ({ text: p, style: { font: t.fonts.hand, size, leading: 1.28, color: INK, paragraphSpacing: size * 0.45 } }));
  const size = [32, 28, 24, 21, 19].find((k) => c.measure(set(k), width) <= firstRoom) ?? 17;
  const story = c.story(set(size), width);
  let first = true;
  while (first || !story.done) {
    const surface: Surface = nextSurface ? nextSurface() : 'tint';
    const p = palette(t, surface);
    const page = c.addPage('hero-letter', A4, p.bg);
    const sheet = { x: (A4.w - sheetW) / 2, y: TOP + mm(first ? 10 : 2), w: sheetW, h: A4.h - BOTTOM - TOP - mm(first ? 16 : 8) };
    const x = sheet.x + mm(15);
    let textTop = sheet.y + mm(14);
    const pw = mm(54);
    const sheetAccent = luminance(t.accent) > 0.35 || t.accent === t.decor.print ? INK : t.accent;
    c.rect(page, sheet, t.decor.print, { stroke: { color: t.hairline, width: 0.5 } });
    if (first) {
      const ph = photo ? pw * 1.15 : 0;
      if (photo) c.image(page, photo, { x: sheet.x + sheet.w - pw - mm(12), y: sheet.y + mm(12), w: pw, h: ph }, { focusY: 0.25 });
      const headW = width - (photo ? pw + mm(10) : 0);
      kicker(c, s, page, r.title || 'Письмо герою', { x, y: sheet.y + mm(12), w: headW, h: mm(5) }, { color: t.kicker === 'bar' ? t.accent : '#6d6762' });
      c.fit(page, `${issue.hero},`, { font: t.fonts.displayItalic, size: 42, leading: 1, color: sheetAccent }, { x, y: sheet.y + mm(21), w: headW, h: mm(20) }, { minSize: 22, maxLines: 1 });
      rule(c, s, page, x, sheet.y + mm(44), Math.min(mm(24), headW), { color: sheetAccent, thickness: 0.8 });
      textTop = sheet.y + Math.max(mm(54), photo ? ph + mm(22) : 0);
    }
    const frame = { x, y: textTop, w: width, h: sheet.y + sheet.h - textTop - mm(26) };
    const used = c.flow(page, story, [frame]);
    if (story.done && letter.signature) {
      c.fit(page, letter.signature, { font: t.fonts.hand, size: 24, leading: 1.1, color: sheetAccent, align: 'right' }, { x: x + width - mm(96), y: Math.min(textTop + used + mm(6), sheet.y + sheet.h - mm(22)), w: mm(96), h: mm(16) }, { minSize: 14, maxLines: 1 });
    }
    folio(c, s, page, issue, undefined, { surface });
    first = false;
  }
}

/** A full-page poster made of the hero's or a friend's own words. */
export type Poster =
  | { kind: 'quote'; text: string; author: string; anchor: string; own: boolean }
  | { kind: 'words'; words: string[]; anchor: string; own: boolean };

export function posterPage(c: Composer, s: Styles, issue: Issue, poster: Poster, surface: Surface) {
  if (poster.kind === 'quote') return quotePage(c, s, issue, poster, surface);
  // Manifesto: the three words about the hero, one per line, as large as the page allows.
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('manifesto', A4, p.bg);
  kicker(c, s, page, `${issue.hero} в трёх словах`, { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(5) }, { surface });
  const words = poster.words.slice(0, 4);
  const top = TOP + mm(30);
  const rowH = (A4.h - BOTTOM - mm(10) - top) / words.length;
  words.forEach((word, i) => {
    c.fit(page, word, { font: i % 2 === 0 ? t.fonts.display : t.fonts.displayItalic, size: 110, leading: 1, color: i % 2 === 0 ? p.ink : p.accent, align: i % 2 === 0 ? 'left' : 'right', uppercase: t.headlineUppercase }, { x: MARGIN, y: top + i * rowH, w: CONTENT.w, h: rowH * 0.9 }, { minSize: 28, maxLines: 1, verticalAlign: 'middle' });
  });
  folio(c, s, page, issue, undefined, { surface });
}

/**
 * A full-page quote driven by the rhythm plan's surface: editorial centred Didone on quiet/tinted pages,
 * bold typographic poster on dark/accent pages. Uses shared kicker, rule, pullQuote and folio components.
 */
export function quotePage(c: Composer, s: Styles, issue: Issue, quote: { text: string; author: string }, surface: Surface) {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('quote', A4, p.bg);
  const editorial = t.quotes === 'editorial' || surface === 'paper' || surface === 'tint';

  if (editorial) {
    const w = CONTENT.w - mm(24);
    const x = MARGIN + mm(12);
    kicker(c, s, page, 'Цитата номера', { x, y: mm(70), w, h: mm(5) }, { surface, align: 'center' });
    pullQuote(c, s, page, quote.text, { x, y: mm(82), w, h: mm(140) }, {
      surface,
      author: quote.author,
      align: 'center',
      rule: 'center',
      size: 40,
      minSize: 18,
      maxLines: 7,
      color: p.ink,
    });
    folio(c, s, page, issue, undefined, { surface });
    return;
  }

  kicker(c, s, page, 'Цитата номера', { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(5) }, { surface });
  c.fit(page, '«', { font: t.fonts.display, size: 180, leading: 1, color: p.accent }, { x: MARGIN - mm(2), y: mm(38), w: mm(60), h: mm(56) }, { minSize: 90, maxLines: 1 });
  pullQuote(c, s, page, quote.text, { x: MARGIN, y: mm(98), w: CONTENT.w, h: mm(140) }, {
    surface,
    author: quote.author,
    align: 'left',
    rule: 'none',
    guillemets: false,
    size: 44,
    minSize: 18,
    maxLines: 8,
    color: p.ink,
  });
  folio(c, s, page, issue, undefined, { surface });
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
