import { A4, BLEED, mm, type Box, type PhotoRef } from '../domain/document';
import { figure } from './glossy-decor';
import { BOTTOM, CONTENT, folio, GUTTER, MARGIN, palette, rubricHeader, rule, TOP, type Issue, type Styles, type Surface } from './glossy-kit';
import { tasteObject } from './glossy-objects';
import type { Composer } from './template';

type Rubric = { title: string; deck: string };

type Favourite = { label: string; value: string };

export function tastesCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: Favourite[], first: boolean, surface: Surface = 'paper') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('tastes', A4, p.bg);
  const longest = items.reduce((best, item) => item.value.length > best.value.length ? item : best);
  const custom = first && issue.art?.rubrics.some(entry => entry.rubric === 'tastes' && entry.title.trim());
  const title = custom ? r.title : 'Любимое';
  let y = rubricHeader(c, s, page, {
    kicker: custom ? 'Любимое' : undefined,
    title,
    deck: first ? r.deck : '',
    surface,
    size: first ? 46 : 28,
    minSize: 17,
    maxLines: 2,
    titleMaxH: mm(35),
    continuation: !first,
    gapAfter: mm(10),
  });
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
      c.fit(page, item.label, { ...s.label, size: 9.5, color: t.id === 'noir' ? t.accent : p.muted, align: 'center' },
        { x: MARGIN, y: y + mm(10), w: CONTENT.w, h: mm(5.5) }, { minSize: 7.5, maxLines: 1 });
      c.line(page, { x: A4.w / 2 - mm(8), y: y + mm(17) }, { x: A4.w / 2 + mm(8), y: y + mm(17) }, p.rule, 0.6);
      c.fit(page, item.value, { font: t.fonts.display, size: 78, leading: 1.06, color: p.ink, align: 'center' },
        { x: MARGIN, y: y + mm(20), w: CONTENT.w, h: rem - mm(28) }, { minSize: 14, maxLines: 5, verticalAlign: 'middle' });
      c.line(page, { x: MARGIN, y: A4.h - BOTTOM }, { x: A4.w - MARGIN, y: A4.h - BOTTOM }, p.rule, 0.6);
    } else if (pair.length > 1) {
      const rowH = (A4.h - BOTTOM - y) / pair.length;
      const labelW = CONTENT.w * 0.24;
      pair.forEach((item, i) => {
        const row = y + i * rowH;
        if (i > 0) c.line(page, { x: MARGIN, y: row }, { x: A4.w - MARGIN, y: row }, p.rule, 0.6);
        c.fit(page, item.label, { ...s.label, size: 9.5, color: t.id === 'noir' ? t.accent : p.ink },
          { x: MARGIN, y: row + mm(4), w: labelW, h: rowH - mm(8) }, { minSize: 7.5, maxLines: 2, verticalAlign: 'middle' });
        c.fit(page, item.value, { font: t.fonts.display, size: 58, leading: 1.06, color: p.ink },
          { x: MARGIN + labelW + GUTTER, y: row + mm(4), w: CONTENT.w - labelW - GUTTER, h: rowH - mm(8) }, { minSize: 12, maxLines: 4, verticalAlign: 'middle' });
      });
      c.line(page, { x: MARGIN, y: A4.h - BOTTOM }, { x: A4.w - MARGIN, y: A4.h - BOTTOM }, p.rule, 0.6);
    }
    folio(c, s, page, issue, undefined, { surface });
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
  folio(c, s, page, issue, undefined, { surface });
}

type Fact = { value: string; label: string };

export function numbersCollage(c: Composer, s: Styles, issue: Issue, r: Rubric, facts: Fact[], photo: PhotoRef | undefined, first: boolean, surface?: Surface) {
  const t = s.t;
  const poster = facts.length <= 3;
  const portrait = !poster && facts.length <= 6 && photo;
  const resolved: Surface = surface ?? (portrait ? 'paper' : 'dark');
  const p = palette(t, resolved);
  const page = c.addPage('numbers', A4, p.bg);
  const ink = p.ink;
  const highlight = p.accent;
  const hasKicker = first && !/в цифрах/i.test(r.title);
  const top = rubricHeader(c, s, page, {
    kicker: hasKicker ? 'В цифрах' : undefined,
    title: r.title,
    deck: first ? r.deck : '',
    surface: resolved,
    size: first ? 42 : 26,
    minSize: 17,
    maxLines: 2,
    titleMaxH: mm(36),
    continuation: !first,
    gapAfter: mm(10),
  });
  const area = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
  const setFact = (fact: Fact, box: Box, size: number, accented: boolean) => {
    rule(c, s, page, box.x, box.y, box.w, { surface: resolved, thickness: 0.75 });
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
  folio(c, s, page, issue, undefined, { surface: resolved });
}

/**
 * «Одним словом»: clean typographic composition scaled deterministically by word count
 * (2–3 words → monumental display bands; 4–5 → structured editorial ledger; 6–8 → strict 2-column typographic grid).
 * No tilted pill stickers or cut-out halos; an optional portrait sits in its own straight rectangular grid slot.
 */
export function wordsCollage(
  c: Composer,
  s: Styles,
  issue: Issue,
  r: Rubric,
  words: Array<{ word: string; author: string }>,
  photo: PhotoRef | undefined,
  surface: Surface = 'accent',
) {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('words', A4, p.bg);
  const list = words.slice(0, 8);
  const deckText = r.deck || `Друзья описали ${issue.name.acc} — каждому дали одно слово`;
  const kickerText = /одним словом/i.test(r.title) ? 'Говорят друзья' : 'Одним словом';
  const noteColor = surface === 'paper' || surface === 'tint' ? p.muted : p.ink;

  // Variant 3 (6–8 words): compact header + optional straight portrait inset beside header, then a strict 2-column grid.
  if (list.length >= 6) {
    const headerW = photo ? CONTENT.w * 0.62 : CONTENT.w;
    let top = rubricHeader(c, s, page, {
      kicker: kickerText,
      title: r.title,
      deck: deckText,
      w: headerW,
      surface,
      size: 42,
      minSize: 20,
      maxLines: 2,
      titleMaxH: mm(34),
      gapAfter: mm(6),
    });
    if (photo) {
      const pw = CONTENT.w - headerW - GUTTER;
      const ph = Math.max(mm(54), top - TOP - mm(2));
      figure(c, s, page, photo, { x: A4.w - MARGIN - pw, y: TOP, w: pw, h: ph });
      top = Math.max(top, TOP + ph + mm(8));
    }
    const area: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
    const cols = 2;
    const rows = Math.ceil(list.length / cols);
    const colW = (area.w - 2 * GUTTER) / cols;
    const rowH = area.h / rows;
    list.forEach((entry, i) => {
      const isLastOdd = list.length % 2 === 1 && i === list.length - 1;
      const col = isLastOdd ? 0 : i % cols;
      const row = Math.floor(i / cols);
      const x = area.x + col * (colW + 2 * GUTTER);
      const cellW = isLastOdd ? area.w : colW;
      const y = area.y + row * rowH;
      rule(c, s, page, x, y, cellW, { variant: 'hairline', surface });
      const italic = (row + col) % 2 === 1;
      const wordColor = italic ? p.accent : p.ink;
      const authorH = mm(6.5);
      const wordBox: Box = { x, y: y + mm(3.5), w: cellW, h: rowH - authorH - mm(6.5) };
      c.fit(
        page,
        entry.word,
        {
          font: italic ? t.fonts.displayItalic : t.fonts.display,
          size: isLastOdd ? 48 : list.length <= 6 ? 42 : 36,
          leading: 0.98,
          color: wordColor,
          uppercase: true,
          tracking: t.headlineTracking,
          align: isLastOdd ? 'center' : 'left',
        },
        wordBox,
        { minSize: 16, maxLines: entry.word.trim().includes(' ') ? 2 : 1, verticalAlign: 'middle' },
      );
      c.fit(
        page,
        `— ${entry.author}`,
        { font: t.fonts.sansSemi, size: 8, leading: 1.1, color: noteColor, tracking: 0.6, align: isLastOdd ? 'center' : 'left' },
        { x, y: y + rowH - authorH - mm(1.5), w: cellW, h: authorH },
        { minSize: 6, maxLines: 1, verticalAlign: 'middle' },
      );
    });
    // Closing bottom hairline.
    if (list.length % 2 === 1) {
      rule(c, s, page, area.x, area.y + area.h, area.w, { variant: 'hairline', surface });
    } else {
      for (let col = 0; col < cols; col++) {
        rule(c, s, page, area.x + col * (colW + 2 * GUTTER), area.y + area.h, colW, { variant: 'hairline', surface });
      }
    }
    folio(c, s, page, issue, undefined, { surface });
    return;
  }

  // Variants 1 (2–3 words) and 2 (4–5 words): full header, then monumental typographic stack beside a clean rectangular portrait (or full-width).
  const top = rubricHeader(c, s, page, {
    kicker: kickerText,
    title: r.title,
    deck: deckText,
    surface,
    size: 46,
    minSize: 22,
    maxLines: 2,
    rule: 'hairline',
    gapAfter: mm(8),
  });
  const area: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top };
  const huge = list.length <= 3;

  let textX = area.x;
  let textW = area.w;
  if (photo) {
    const photoW = area.w * (huge ? 0.38 : 0.35);
    const photoLeft = huge;
    const px = photoLeft ? area.x : area.x + area.w - photoW;
    figure(c, s, page, photo, { x: px, y: area.y, w: photoW, h: area.h });
    textX = photoLeft ? area.x + photoW + mm(9) : area.x;
    textW = area.w - photoW - mm(9);
  }

  const rowH = area.h / Math.max(list.length, 1);
  const maxFontSize = list.length <= 2 ? (photo ? 82 : 108) : list.length === 3 ? (photo ? 64 : 84) : photo ? 48 : 62;
  list.forEach((entry, i) => {
    const y = area.y + i * rowH;
    if (i > 0) rule(c, s, page, textX, y, textW, { variant: 'hairline', surface });
    const italic = i % 2 === 1;
    const align = !photo && huge && i % 2 === 1 ? ('right' as const) : ('left' as const);
    const wordColor = italic ? p.accent : p.ink;
    const numH = huge ? 0 : mm(5.5);
    if (!huge) {
      c.fit(
        page,
        String(i + 1).padStart(2, '0'),
        { font: t.fonts.numeral, size: 13, leading: 1, color: p.accent },
        { x: textX, y: y + mm(3), w: mm(14), h: numH },
        { minSize: 9, maxLines: 1 },
      );
    }
    const authorH = mm(7);
    const wordTop = y + (huge ? mm(5) : numH + mm(3.5));
    const wordH = Math.max(mm(14), rowH - (wordTop - y) - authorH - mm(4));
    c.fit(
      page,
      entry.word,
      {
        font: italic ? t.fonts.displayItalic : t.fonts.display,
        size: maxFontSize,
        leading: 0.96,
        color: wordColor,
        uppercase: true,
        tracking: t.headlineTracking,
        align,
      },
      { x: textX, y: wordTop, w: textW, h: wordH },
      { minSize: 20, maxLines: entry.word.trim().includes(' ') ? 2 : 1, verticalAlign: 'middle' },
    );
    c.fit(
      page,
      `— ${entry.author}`,
      { font: t.fonts.sansSemi, size: huge ? 9.5 : 8.5, leading: 1.1, color: noteColor, tracking: 0.8, align },
      { x: textX, y: y + rowH - authorH - mm(2.5), w: textW, h: authorH },
      { minSize: 6.5, maxLines: 1, verticalAlign: 'middle' },
    );
  });
  rule(c, s, page, textX, area.y + area.h, textW, { variant: 'hairline', surface });
  folio(c, s, page, issue, undefined, { surface });
}
