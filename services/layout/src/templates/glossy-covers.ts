import { COVER_ME_HEADS, cutoutBand, placeCoverPortrait, type CoverMeStyle, type CoverPortrait } from '@px/portrait';
import { A4, BLEED, mm, type PhotoRef } from '../domain/document';
import { barcode, CONTENT, fitHeight, FULL_BLEED, kicker, MARGIN, palette, photoCaption, rule, shade, sideShade, TOP, type Issue, type Styles, type Surface } from './glossy-kit';
import type { Composer } from './template';

/**
 * Front and back covers of Cover Me, one composition per style:
 *  classic (Глянец)  — full-bleed portrait, huge Didone masthead, cover lines down the left
 *  tabloid (Таблоид) — red masthead band, yellow strip, shouting lines on black bars, a burst
 *  airy (Нежность)   — paper, an inset portrait, a light italic masthead, the name below
 *  noir (Нуар)       — full-bleed photo in deep shade, spaced capitals, a gold hairline frame
 */
export interface CoverLine {
  title: string;
  text: string;
}

const PRICE = 'Цена: бесценно';

/**
 * The traced cover photo placed for a style (shared with the try-on on the landing, see
 * `@px/portrait`): the head zoomed and positioned, in front of the masthead when the photo has
 * headroom. Photos without a silhouette keep the plain focus crop (undefined).
 */
function placePortrait(photo: PhotoRef | undefined, style: CoverMeStyle): CoverPortrait | undefined {
  return photo?.silhouette ? placeCoverPortrait(style, photo, photo.silhouette) : undefined;
}

/** Width of the cover-lines column from the left margin: `preferred`, narrowed to stay off the face. */
function linesWidth(portrait: CoverPortrait | undefined, preferred: number, min = mm(54)): number {
  if (!portrait) return preferred;
  return Math.max(min, Math.min(preferred, portrait.head.x - MARGIN - mm(5)));
}

export function coverPage(c: Composer, s: Styles, issue: Issue, photo: PhotoRef | undefined, lines: CoverLine[], tagline: string) {
  switch (s.t.cover) {
    case 'tabloid':
      return tabloidCover(c, s, issue, photo, lines, tagline);
    case 'airy':
      return airyCover(c, s, issue, photo, lines, tagline);
    case 'noir':
      return noirCover(c, s, issue, photo, lines, tagline);
    default:
      return classicCover(c, s, issue, photo, lines, tagline);
  }
}

function issueLine(issue: Issue): string {
  return ['№ 01', issue.month, issue.occasion].filter(Boolean).join('   ·   ');
}

function classicCover(c: Composer, s: Styles, issue: Issue, photo: PhotoRef | undefined, lines: CoverLine[], tagline: string) {
  const t = s.t;
  const page = c.addPage('cover', A4, photo ? t.shadow : t.accent);
  const portrait = placePortrait(photo, 'vogue');
  const column = linesWidth(portrait, mm(76));
  if (photo) {
    c.image(page, photo, FULL_BLEED, portrait ? { crop: portrait.crop } : { focusY: 0.22 });
    shade(c, s, page, -BLEED, mm(70), 0.45, 'down');
    shade(c, s, page, A4.h - mm(115), A4.h + BLEED, 0.65, 'up');
    // White cover lines stay readable over a bright background.
    sideShade(c, s, page, MARGIN + column + mm(44), 0.64);
  }
  c.fit(page, t.masthead, { font: t.fonts.masthead, size: 150, leading: 0.9, color: t.onPhoto, align: 'center', tracking: t.mastheadTracking }, { x: mm(8), y: mm(9), w: A4.w - mm(16), h: mm(44) }, { minSize: 70, maxLines: 1 });
  // The head in front of the masthead, down to where the top shade ends (no seam on the face).
  if (photo && portrait?.depth) c.cutout(page, photo, cutoutBand('vogue'), portrait.crop);
  // The issue line runs over everything, the head included, like on a newsstand cover.
  const strip = { x: MARGIN, y: mm(50), w: CONTENT.w, h: mm(5) };
  c.fit(page, issueLine(issue), { ...s.folio, color: t.onPhoto, size: 7.5 }, strip, { minSize: 5, maxLines: 1 });
  c.fit(page, PRICE, { ...s.folio, color: t.onPhoto, size: 7.5, align: 'right' }, strip, { minSize: 5, maxLines: 1 });

  // Cover lines aligned to the left grid: one dominant main story, subordinate secondary lines below a hairline.
  const [main, ...secondary] = lines.slice(0, 4);
  const maxY = A4.h - mm(78);
  let y = mm(72);
  if (main) {
    c.rect(page, { x: MARGIN, y: y + mm(1.4), w: mm(7), h: 1.4 }, t.accent);
    c.fit(page, 'Эксклюзив', { font: t.fonts.sansSemi, size: 7, leading: 1, color: t.onPhoto, tracking: 2.6, uppercase: true }, { x: MARGIN + mm(9.5), y, w: column - mm(9.5), h: mm(4) }, { minSize: 5, maxLines: 1 });
    y += mm(7);
    const titleUsed = c.fit(page, main.title, { font: t.fonts.display, size: 36, leading: 0.98, color: t.onPhoto }, { x: MARGIN, y, w: column, h: mm(44) }, { minSize: 20, maxLines: 3 });
    const textUsed = c.fit(page, main.text, { font: t.fonts.serifItalic, size: 11.5, leading: 1.24, color: t.onPhoto }, { x: MARGIN, y: y + titleUsed + mm(2), w: column, h: mm(14) }, { minSize: 8, maxLines: 2 });
    y += titleUsed + textUsed + mm(8);
    if (secondary.length > 0 && y < maxY - mm(18)) {
      rule(c, s, page, MARGIN, y, mm(18), { color: t.onPhoto, thickness: 0.6 });
      y += mm(6);
    }
  }
  for (const line of secondary) {
    if (y > maxY - mm(14)) break;
    const titleUsed = c.fit(page, line.title, { font: t.fonts.display, size: 14.5, leading: 1.08, color: t.onPhoto }, { x: MARGIN, y, w: column, h: mm(15) }, { minSize: 10.5, maxLines: 2 });
    const textUsed = c.fit(page, line.text, { font: t.fonts.serifItalic, size: 8.5, leading: 1.25, color: t.onPhoto }, { x: MARGIN, y: y + titleUsed + mm(1), w: column, h: mm(9) }, { minSize: 6.5, maxLines: 2 });
    y += titleUsed + textUsed + mm(6.5);
  }

  ageBlock(c, s, page, issue, A4.w - MARGIN, A4.h - mm(104), t.onPhoto);
  // The cover star's name in Didone capitals, the motto in spaced sans under it.
  c.fit(page, issue.hero.toLocaleUpperCase('ru-RU'), { font: t.fonts.display, size: 96, leading: 0.95, color: t.onPhoto, tracking: 1.5 }, { x: MARGIN, y: A4.h - mm(70), w: CONTENT.w - mm(36), h: mm(44) }, { minSize: 34, maxLines: 2, verticalAlign: 'bottom' });
  c.fit(page, tagline, { font: t.fonts.sansSemi, size: 7.5, leading: 1.3, color: t.onPhoto, tracking: 2, uppercase: true }, { x: MARGIN, y: A4.h - mm(21), w: mm(140), h: mm(5) }, { minSize: 5, maxLines: 1 });
  barcode(c, s, page, { x: A4.w - MARGIN - mm(28), y: A4.h - mm(34), w: mm(28), h: mm(18) }, issue.hero, t.onPhoto);
}

/**
 * «30 · BIRTHDAY EDITION» (or «JUBILEE EDITION») on the cover of a birthday or jubilee issue: the number the party is
 * about, set large, right-aligned at `right`.
 */
function ageBlock(c: Composer, s: Styles, page: ReturnType<Composer['addPage']>, issue: Issue, right: number, y: number, color: string) {
  if (!issue.age) return;
  const t = s.t;
  const w = mm(52);
  const used = c.fit(page, String(issue.age), { font: t.fonts.numeral, size: 66, leading: 0.95, color, align: 'right' }, { x: right - w, y, w, h: mm(26) }, { minSize: 40, maxLines: 1 });
  c.fit(page, /юбил/i.test(issue.occasion) ? 'Jubilee' : 'Birthday', { font: t.fonts.sansSemi, size: 8, leading: 1.2, color, align: 'right', tracking: 3, uppercase: true }, { x: right - w, y: y + used + mm(1), w, h: mm(4) }, { minSize: 6, maxLines: 1 });
  c.fit(page, 'edition', { font: t.fonts.sansSemi, size: 8, leading: 1.2, color, align: 'right', tracking: 3, uppercase: true }, { x: right - w, y: y + used + mm(5.2), w, h: mm(4) }, { minSize: 6, maxLines: 1 });
}

function tabloidCover(c: Composer, s: Styles, issue: Issue, photo: PhotoRef | undefined, lines: CoverLine[], tagline: string) {
  const t = s.t;
  const YELLOW = t.soft;
  const page = c.addPage('cover', A4, photo ? t.shadow : YELLOW);
  const portrait = placePortrait(photo, 'tabloid');
  const column = linesWidth(portrait, mm(90), mm(58));
  if (photo) {
    c.image(page, photo, FULL_BLEED, portrait ? { crop: portrait.crop } : { focusY: 0.2 });
    shade(c, s, page, A4.h - mm(120), A4.h + BLEED, 0.75, 'up');
    sideShade(c, s, page, MARGIN + column + mm(30), 0.52);
  }
  // Masthead band and the yellow issue strip.
  c.rect(page, { x: -BLEED, y: -BLEED, w: FULL_BLEED.w, h: mm(46) + BLEED }, t.accent);
  c.fit(page, t.masthead, { font: t.fonts.masthead, size: 120, leading: 0.9, color: t.onAccent, align: 'center' }, { x: mm(8), y: mm(8), w: A4.w - mm(16), h: mm(34) }, { minSize: 50, maxLines: 1 });
  c.rect(page, { x: -BLEED, y: mm(46), w: FULL_BLEED.w, h: mm(8) }, YELLOW);
  const strip = { x: MARGIN, y: mm(48.2), w: CONTENT.w, h: mm(4) };
  c.fit(page, issueLine(issue), { ...s.folio, color: t.ink, size: 7.5 }, strip, { minSize: 5, maxLines: 1 });
  c.fit(page, PRICE, { ...s.folio, color: t.ink, size: 7.5, align: 'right' }, strip, { minSize: 5, maxLines: 1 });
  // The head bursts out of the red band, cut out like a sticker with a white edge.
  if (photo && portrait?.depth) c.cutout(page, photo, cutoutBand('tabloid'), portrait.crop, { outline: { color: '#ffffff', width: 2.4 } });

  // Cover lines on the left grid: one dominant yellow-on-black lead story, smaller white-on-black follow-ups.
  const [main, ...secondary] = lines.slice(0, 4);
  const maxY = A4.h - mm(84);
  let y = mm(64);
  if (main) {
    const title = main.title.toLocaleUpperCase('ru-RU');
    const barW = Math.min(column, Math.max(mm(48), c.metrics.width(t.fonts.display, title, 38) + mm(8)));
    const barIndex = page.elements.length;
    const used = c.fit(page, title, { font: t.fonts.display, size: 38, leading: 0.98, color: YELLOW }, { x: MARGIN + mm(3), y: y + mm(2), w: barW - mm(6), h: mm(42) }, { minSize: 20, maxLines: 3 });
    page.elements.splice(barIndex, 0, { type: 'rect', box: { x: MARGIN, y, w: barW, h: used + mm(4) }, fill: '#000000' });
    const textUsed = c.fit(page, main.text, { font: t.fonts.sansBold, size: 10, leading: 1.24, color: t.onPhoto }, { x: MARGIN, y: y + used + mm(5.5), w: Math.min(mm(82), column), h: mm(12) }, { minSize: 7.5, maxLines: 2 });
    y += used + textUsed + mm(10);
    if (secondary.length > 0 && y < maxY - mm(18)) {
      rule(c, s, page, MARGIN, y, mm(20), { color: YELLOW, thickness: 2 });
      y += mm(6);
    }
  }
  for (const line of secondary) {
    if (y > maxY - mm(14)) break;
    const title = line.title.toLocaleUpperCase('ru-RU');
    const size = 15;
    const barW = Math.min(column, c.metrics.width(t.fonts.display, title, size) + mm(6));
    const barIndex = page.elements.length;
    const used = c.fit(page, title, { font: t.fonts.display, size, leading: 1.04, color: t.onPhoto }, { x: MARGIN + mm(2.5), y: y + mm(1.2), w: barW - mm(5), h: mm(15) }, { minSize: 10.5, maxLines: 2 });
    page.elements.splice(barIndex, 0, { type: 'rect', box: { x: MARGIN, y, w: barW, h: used + mm(2.4) }, fill: '#000000' });
    const textUsed = c.fit(page, line.text, { font: t.fonts.sansSemi, size: 8, leading: 1.24, color: t.onPhoto }, { x: MARGIN, y: y + used + mm(3.8), w: Math.min(mm(76), column), h: mm(9) }, { minSize: 6.5, maxLines: 2 });
    y += used + textUsed + mm(7);
  }

  // The burst: a yellow star with a red word, like a supermarket tabloid. Never on the face: below
  // the head when there is room above the name, otherwise left out.
  const cx = A4.w - MARGIN - mm(22);
  const radius = mm(24);
  let cy: number | undefined = mm(86);
  if (portrait) {
    const { head } = portrait;
    const overlapsX = cx + radius > head.x && cx - radius < head.x + head.w;
    cy = overlapsX ? Math.max(mm(86), head.y + head.h + radius + mm(4)) : mm(86);
    if (cy + radius > A4.h - mm(84)) cy = undefined;
  }
  if (cy !== undefined) {
    page.elements.push({ type: 'path', d: burst(cx, cy, radius, mm(19), 18), fill: YELLOW });
    c.fit(page, 'Сенсация!', { font: t.fonts.display, size: 17, leading: 1, color: t.accent, align: 'center', uppercase: true }, { x: cx - mm(18), y: cy - mm(6), w: mm(36), h: mm(8) }, { minSize: 10, maxLines: 1 });
    c.fit(page, 'Все тайны раскрыты', { font: t.fonts.sansBold, size: 7.5, leading: 1.15, color: t.ink, align: 'center' }, { x: cx - mm(16), y: cy + mm(2.5), w: mm(32), h: mm(8) }, { minSize: 5.5, maxLines: 2 });
  }

  const name = issue.hero.toLocaleUpperCase('ru-RU');
  c.fit(page, name, { font: t.fonts.masthead, size: 110, leading: 0.92, color: t.onPhoto }, { x: MARGIN, y: A4.h - mm(80), w: CONTENT.w - mm(32), h: mm(54) }, { minSize: 36, maxLines: 2, verticalAlign: 'bottom' });
  c.rect(page, { x: MARGIN, y: A4.h - mm(23), w: mm(130), h: mm(7) }, t.accent);
  c.fit(page, tagline, { font: t.fonts.sansBold, size: 8.5, leading: 1, color: t.onAccent, uppercase: true, tracking: 0.8 }, { x: MARGIN + mm(2.5), y: A4.h - mm(21), w: mm(126), h: mm(4) }, { minSize: 5.5, maxLines: 1 });
  c.rect(page, { x: A4.w - MARGIN - mm(30), y: A4.h - mm(37), w: mm(30), h: mm(22) }, '#ffffff');
  barcode(c, s, page, { x: A4.w - MARGIN - mm(28), y: A4.h - mm(35), w: mm(26), h: mm(18) }, issue.hero, '#000000');
}

function airyCover(c: Composer, s: Styles, issue: Issue, photo: PhotoRef | undefined, lines: CoverLine[], tagline: string) {
  const t = s.t;
  const page = c.addPage('cover', A4, t.paper);
  c.fit(page, t.masthead, { font: t.fonts.masthead, size: 150, leading: 0.85, color: t.ink, align: 'center' }, { x: mm(10), y: mm(8), w: A4.w - mm(20), h: mm(44) }, { minSize: 70, maxLines: 1 });
  const strip = { x: mm(22), y: mm(52), w: A4.w - mm(44), h: mm(5) };
  c.fit(page, issueLine(issue), { ...s.folio, color: t.muted, size: 7 }, strip, { minSize: 5, maxLines: 1 });
  c.fit(page, PRICE, { ...s.folio, color: t.muted, size: 7, align: 'right' }, strip, { minSize: 5, maxLines: 1 });

  // The portrait as a print on the page, with a hairline frame offset like a passe-partout.
  const box = COVER_ME_HEADS.tender.frame;
  // A quiet print: the face placed in the frame, nothing breaking out of it.
  const portrait = placePortrait(photo, 'tender');
  if (photo) {
    c.image(page, photo, box, portrait ? { crop: portrait.crop } : { focusY: 0.25 });
    const shadeH = mm(80);
    shade(c, s, page, box.y + box.h - shadeH, box.y + box.h, 0.76, 'up');
    // The shade spans the bleed; mask its sides back to paper.
    c.rect(page, { x: -BLEED, y: box.y + box.h - shadeH, w: box.x + BLEED, h: shadeH }, t.paper);
    c.rect(page, { x: box.x + box.w, y: box.y + box.h - shadeH, w: A4.w - box.x - box.w + BLEED, h: shadeH }, t.paper);
  } else c.rect(page, box, t.soft);
  c.rect(page, { x: box.x - mm(4), y: box.y - mm(4), w: box.w + mm(8), h: box.h + mm(8) }, undefined, { stroke: { color: t.accent, width: 0.6 } });

  // Cover lines aligned to a two-column grid along the bottom of the portrait: one large lead line, two quiet secondary lines.
  const [main, ...secondary] = lines.slice(0, 3);
  const padX = mm(8);
  const innerW = box.w - 2 * padX;
  const bandTop = box.y + box.h - mm(44);
  const bandH = mm(38);
  const splitW = secondary.length > 0 ? innerW * 0.54 : innerW;
  if (main) {
    const mx = box.x + padX;
    c.fit(page, 'Главная тема', { font: t.fonts.sansSemi, size: 6.5, leading: 1, color: t.onPhoto, tracking: 2.2, uppercase: true }, { x: mx, y: bandTop, w: splitW, h: mm(4) }, { minSize: 5, maxLines: 1 });
    const used = c.fit(page, main.title, { font: t.fonts.displayItalic, size: 28, leading: 1.02, color: t.onPhoto }, { x: mx, y: bandTop + mm(5.5), w: splitW, h: mm(21) }, { minSize: 16, maxLines: 2 });
    c.fit(page, main.text, { font: t.fonts.sans, size: 8.5, leading: 1.28, color: t.onPhoto }, { x: mx, y: bandTop + mm(7) + used, w: splitW, h: mm(10) }, { minSize: 6.5, maxLines: 2 });
  }
  if (secondary.length > 0) {
    const divX = box.x + padX + splitW + mm(5);
    c.line(page, { x: divX, y: bandTop + mm(1) }, { x: divX, y: bandTop + bandH - mm(2) }, t.onPhoto, 0.45);
    const rx = divX + mm(5);
    const rw = box.x + box.w - padX - rx;
    let ry = bandTop + mm(1);
    for (const line of secondary.slice(0, 2)) {
      const used = c.fit(page, line.title, { font: t.fonts.displayItalic, size: 13.5, leading: 1.08, color: t.onPhoto }, { x: rx, y: ry, w: rw, h: mm(10) }, { minSize: 9.5, maxLines: 2 });
      const textUsed = c.fit(page, line.text, { font: t.fonts.sans, size: 7.2, leading: 1.25, color: t.onPhoto }, { x: rx, y: ry + used + mm(0.8), w: rw, h: mm(7) }, { minSize: 5.8, maxLines: 2 });
      ry += used + textUsed + mm(5.5);
    }
  }

  c.fit(page, issue.hero, { font: t.fonts.displayItalic, size: 64, leading: 0.95, color: t.accent, align: 'center' }, { x: mm(16), y: box.y + box.h + mm(7), w: A4.w - mm(32), h: mm(26) }, { minSize: 28, maxLines: 1 });
  const ageNote = issue.age ? `${issue.age} · ${/юбил/i.test(issue.occasion) ? 'Jubilee' : 'Birthday'} Edition` : '';
  const footLine = [tagline, ageNote].filter(Boolean).join('   ·   ');
  c.fit(page, footLine, { font: t.fonts.serifItalic, size: 13, leading: 1.2, color: t.muted, align: 'center' }, { x: mm(16), y: A4.h - mm(17), w: A4.w - mm(32), h: mm(7) }, { minSize: 8, maxLines: 1 });
}

function noirCover(c: Composer, s: Styles, issue: Issue, photo: PhotoRef | undefined, lines: CoverLine[], tagline: string) {
  const t = s.t;
  const page = c.addPage('cover', A4, t.paper);
  const portrait = placePortrait(photo, 'noir');
  const column = linesWidth(portrait, mm(68), mm(50));
  if (photo) {
    c.image(page, photo, FULL_BLEED, portrait ? { crop: portrait.crop } : { focusY: 0.25 });
    // Film-like: deep shade at both ends and under the credits, the face left in its own light.
    shade(c, s, page, -BLEED, mm(80), 0.62, 'down');
    shade(c, s, page, A4.h - mm(120), A4.h + BLEED, 0.85, 'up');
    sideShade(c, s, page, mm(16) + column + mm(32), 0.56);
  }
  // A gold hairline frame around the trimmed page.
  c.rect(page, { x: mm(7), y: mm(7), w: A4.w - mm(14), h: A4.h - mm(14) }, undefined, { stroke: { color: t.accent, width: 0.7 } });
  c.fit(page, t.masthead, { font: t.fonts.masthead, size: 72, leading: 1, color: t.onPhoto, align: 'center', tracking: t.mastheadTracking }, { x: mm(14), y: mm(16), w: A4.w - mm(28), h: mm(26) }, { minSize: 36, maxLines: 1 });
  // In front of the masthead and the gold frame.
  if (photo && portrait?.depth) c.cutout(page, photo, cutoutBand('noir'), portrait.crop);
  c.fit(page, issueLine(issue), { ...s.folio, color: t.accent, size: 7, align: 'center', tracking: 3 }, { x: mm(14), y: mm(42), w: A4.w - mm(28), h: mm(5) }, { minSize: 5, maxLines: 1 });

  // Cover lines as structured film credits down the left grid: one featured billing, smaller supporting credits.
  const [main, ...secondary] = lines.slice(0, 3);
  const maxY = A4.h - mm(88);
  let y = mm(60);
  if (main) {
    c.fit(page, 'Эксклюзив', { font: t.fonts.sansSemi, size: 6.5, leading: 1, color: t.accent, tracking: 2.8, uppercase: true }, { x: mm(16), y, w: column, h: mm(4) }, { minSize: 5, maxLines: 1 });
    y += mm(6);
    const used = c.fit(page, main.title.toLocaleUpperCase('ru-RU'), { font: t.fonts.display, size: 28, leading: 1.04, color: t.onPhoto, tracking: 1.4 }, { x: mm(16), y, w: column, h: mm(38) }, { minSize: 16, maxLines: 3 });
    const textUsed = c.fit(page, main.text, { font: t.fonts.serifItalic, size: 12, leading: 1.24, color: t.accent }, { x: mm(16), y: y + used + mm(2), w: column, h: mm(14) }, { minSize: 8.5, maxLines: 2 });
    y += used + textUsed + mm(7);
    if (secondary.length > 0 && y < maxY - mm(18)) {
      rule(c, s, page, mm(16), y, mm(20), { color: t.accent, thickness: 0.7 });
      y += mm(6);
    }
  }
  for (const line of secondary) {
    if (y > maxY - mm(14)) break;
    const used = c.fit(page, line.title.toLocaleUpperCase('ru-RU'), { font: t.fonts.display, size: 12.5, leading: 1.15, color: t.onPhoto, tracking: 1.8 }, { x: mm(16), y, w: column, h: mm(12) }, { minSize: 9, maxLines: 2 });
    const textUsed = c.fit(page, line.text, { font: t.fonts.serifItalic, size: 9.5, leading: 1.24, color: t.accent }, { x: mm(16), y: y + used + mm(1), w: column, h: mm(9) }, { minSize: 7.5, maxLines: 2 });
    rule(c, s, page, mm(16), y + used + textUsed + mm(4), mm(9), { color: t.accent, thickness: 0.5 });
    y += used + textUsed + mm(9);
  }

  ageBlock(c, s, page, issue, A4.w - mm(16), A4.h - mm(112), t.accent);
  c.fit(page, issue.hero, { font: t.fonts.displayItalic, size: 120, leading: 0.9, color: t.accent }, { x: mm(16), y: A4.h - mm(84), w: A4.w - mm(32), h: mm(50) }, { minSize: 40, maxLines: 2, verticalAlign: 'bottom' });
  c.fit(page, tagline.toLocaleUpperCase('ru-RU'), { font: t.fonts.sansSemi, size: 7.5, leading: 1.2, color: t.onPhoto, tracking: 2.6 }, { x: mm(16), y: A4.h - mm(27), w: mm(140), h: mm(5) }, { minSize: 5, maxLines: 1 });
  barcode(c, s, page, { x: A4.w - mm(16) - mm(24), y: A4.h - mm(36), w: mm(24), h: mm(15) }, issue.hero, t.onPhoto);
}

/** Star burst path: `points` spikes between two radii. */
function burst(cx: number, cy: number, outer: number, inner: number, points: number): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    parts.push(`${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `${parts.join(' ')} Z`;
}

/**
 * Back cover: composed strictly on the editorial grid (top metadata bar, optically centred hero catchphrase
 * scaled to word count, and aligned colophon with masthead + QR code or barcode).
 */
export function backCover(c: Composer, s: Styles, issue: Issue, phrase: string, closing: string | undefined, issueUrl?: string, surface?: Surface) {
  const t = s.t;
  const resolved: Surface = surface ?? (t.quotes === 'editorial' ? 'paper' : 'dark');
  const p = palette(t, resolved);
  const editorial = t.quotes === 'editorial';
  const page = c.addPage('back', A4, p.bg);

  const clean = phrase ? phrase.trim().replace(/^[«"]|[»"]$/g, '') : '';
  const text = clean ? `«${clean}»` : (!issue.templateDraft && closing) || 'Продолжение следует';
  const wordCount = (clean || text).split(/\s+/).filter(Boolean).length;
  const isShort = wordCount <= 4;

  if (t.cover === 'noir') {
    c.rect(page, { x: mm(7), y: mm(7), w: A4.w - mm(14), h: A4.h - mm(14) }, undefined, { stroke: { color: t.accent, width: 0.7 } });
  }

  // Top grid bar: issue line on left, kicker on right, closed by a crisp hairline.
  const topMeta = [issue.hero, issue.month].filter(Boolean).join('  ·  ');
  photoCaption(c, s, page, topMeta || t.masthead, { x: MARGIN, y: TOP + mm(0.4), w: CONTENT.w * 0.56, h: mm(4.5) }, { surface: resolved, color: p.isDark ? p.accent : p.muted, credit: true, maxLines: 1 });
  kicker(c, s, page, phrase ? 'Коронная фраза' : 'Последнее слово', { x: MARGIN + CONTENT.w * 0.56, y: TOP, w: CONTENT.w * 0.44, h: mm(5) }, { surface: resolved, align: 'right' });
  rule(c, s, page, MARGIN, TOP + mm(8.5), CONTENT.w, { variant: 'hairline', surface: resolved });

  // Middle phrase zone: optically centred (0.46) between the top bar and the colophon rule.
  const colophonY = A4.h - mm(58);
  const zoneTop = TOP + mm(15);
  const zoneBottom = colophonY - mm(8);
  const zoneH = zoneBottom - zoneTop;

  const align = editorial ? 'center' : 'left';
  const x = editorial ? MARGIN + mm(8) : MARGIN;
  const w = editorial ? CONTENT.w - mm(16) : CONTENT.w;
  const quoteFont = editorial ? t.fonts.display : t.cover === 'tabloid' ? t.fonts.masthead : t.fonts.displayItalic;
  const quoteSize = isShort ? (editorial ? 74 : 82) : editorial ? 48 : 56;
  const quoteStyle = {
    font: quoteFont,
    size: quoteSize,
    leading: isShort ? 1.04 : 1.1,
    color: p.ink,
    align,
    uppercase: t.cover === 'tabloid',
  } as const;

  const maxH = Math.min(zoneH - mm(26), mm(140));
  const textH = fitHeight(c, text, quoteStyle, { x, y: zoneTop, w, h: maxH }, { minSize: 22, maxLines: 5 });
  const ruleGap = mm(9);
  const byH = phrase ? mm(11) : 0;
  const totalH = ruleGap + textH + byH;
  const blockTop = Math.max(zoneTop, zoneTop + (zoneH - totalH) * 0.46);

  const ruleW = isShort ? mm(26) : mm(22);
  const ruleX = editorial ? A4.w / 2 - ruleW / 2 : x;
  rule(c, s, page, ruleX, blockTop, ruleW, { variant: 'accent', surface: resolved });

  const used = c.fit(page, text, quoteStyle, { x, y: blockTop + ruleGap, w, h: maxH }, { minSize: 22, maxLines: 5 });
  if (phrase) {
    const byY = blockTop + ruleGap + used + mm(6);
    if (editorial) {
      c.fit(page, `— ${issue.hero}`, { ...s.kicker, color: p.isDark ? p.accent : p.muted, align: 'center', size: 8 }, { x, y: byY, w, h: mm(5) }, { minSize: 6, maxLines: 1 });
    } else {
      c.fit(page, `— ${issue.hero}`, { ...s.deck, color: p.accent, size: 17 }, { x, y: byY, w, h: mm(9) }, { minSize: 10, maxLines: 1 });
    }
  }

  // Bottom colophon on the grid: strong divider, left masthead + imprint, right QR code or barcode.
  rule(c, s, page, MARGIN, colophonY, CONTENT.w, { variant: 'strong', surface: resolved });
  const leftW = mm(84);
  c.fit(
    page,
    t.masthead,
    { font: t.fonts.masthead, size: editorial ? 26 : 30, leading: 1, color: p.ink, tracking: editorial ? 3 : Math.min(t.mastheadTracking, 4) },
    { x: MARGIN, y: colophonY + mm(8), w: leftW, h: mm(12) },
    { minSize: 14, maxLines: 1 },
  );
  if (issue.month || issue.occasion) {
    photoCaption(
      c,
      s,
      page,
      [issue.occasion, issue.month].filter(Boolean).join('  ·  '),
      { x: MARGIN, y: colophonY + mm(23), w: leftW, h: mm(4) },
      { surface: resolved, color: p.ink, credit: true, maxLines: 1 },
    );
  }
  photoCaption(
    c,
    s,
    page,
    'Сделано с любовью · coverme.kz',
    { x: MARGIN, y: colophonY + mm(29), w: leftW, h: mm(4) },
    { surface: resolved, color: p.isDark ? p.accent : p.muted, credit: true, maxLines: 1 },
  );

  if (!issueUrl) {
    if (p.isDark) {
      c.rect(page, { x: A4.w - MARGIN - mm(32), y: colophonY + mm(8), w: mm(32), h: mm(26) }, '#ffffff');
      barcode(c, s, page, { x: A4.w - MARGIN - mm(29), y: colophonY + mm(11), w: mm(26), h: mm(16) }, issue.hero, '#000000');
    } else {
      barcode(c, s, page, { x: A4.w - MARGIN - mm(28), y: colophonY + mm(11), w: mm(26), h: mm(16) }, issue.hero, p.ink);
    }
    return;
  }

  // Online issue QR code aligned cleanly to the right margin and colophon band.
  const qrSize = p.isDark ? mm(33) : mm(30);
  const box = { x: A4.w - MARGIN - qrSize, y: colophonY + mm(6), w: qrSize, h: qrSize };
  if (p.isDark) {
    c.rect(page, box, '#ffffff');
    c.qr(page, { x: box.x + mm(3), y: box.y + mm(3), w: box.w - mm(6), h: box.h - mm(6) }, issueUrl, '#000000');
  } else {
    c.qr(page, box, issueUrl, p.ink);
  }
  const captionW = Math.min(mm(58), box.x - (MARGIN + leftW) - mm(6));
  const caption = { x: box.x - captionW - mm(5), y: box.y + mm(7), w: captionW, h: mm(22) };
  const titleUsed = c.fit(
    page,
    'Листайте номер онлайн',
    { font: editorial ? t.fonts.sansSemi : t.fonts.sansBold, size: editorial ? 8.5 : 9, leading: 1.2, color: p.ink, align: 'right', ...(editorial ? { uppercase: true, tracking: 1.2 } : {}) },
    caption,
    { minSize: 6, maxLines: 1 },
  );
  c.fit(
    page,
    'Наведите камеру — и соберите такой же для своего человека',
    { ...s.folio, color: p.isDark ? p.accent : p.muted, align: 'right', leading: 1.5 },
    { ...caption, y: caption.y + titleUsed + mm(1.8), h: mm(11) },
    { minSize: 5, maxLines: 2 },
  );
}
