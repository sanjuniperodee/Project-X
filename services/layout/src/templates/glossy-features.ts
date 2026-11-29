import { hexToRgb, hslToHex, luminance, rgbToHsl } from '../domain/color';
import { A4, BLEED, mm, type Box, type Page, type PhotoRef } from '../domain/document';
import { figure, tilt, verticalType } from './glossy-decor';
import { BOTTOM, CONTENT, folio, GUTTER, kicker, MARGIN, plural, TOP, type Issue, type Styles } from './glossy-kit';
import type { Composer } from './template';

/**
 * Cover Me pages built around one idea from the hero's life, as in the hand-made birthday magazines people
 * actually give each other: what is in the bag, what plays in the headphones, N facts about the hero, a photo booth
 * strip, a photo with one huge word up its edge. Every page is made of the answers alone; it is left out when the
 * answers are too thin for it.
 */

type Rubric = { title: string; deck: string };
const FULL: Box = { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: A4.h + 2 * BLEED };

/** Items of a free-text list answer: «наушники, гигиеничка и курт» → three items. */
export function listItems(text: string): string[] {
  return text
    .split(/\s*(?:[,;\n•]|\s—\s|\s+и\s+|\s+а\s+ещё\s+)\s*/u)
    .map((x) => x.trim().replace(/^[-–—]\s*/, '').replace(/[.!]+$/, ''))
    .filter((x) => x.length > 0 && x.length <= 60)
    .map((x) => x.charAt(0).toLocaleUpperCase('ru-RU') + x.slice(1));
}

/** Kicker, headline and deck at the top of a feature page. Returns the y where the content starts. */
function head(c: Composer, s: Styles, page: Page, label: string, r: Rubric, color?: string, width = CONTENT.w): number {
  kicker(c, s, page, label, { x: MARGIN, y: TOP, w: width, h: mm(5) }, color);
  const used = c.fit(page, r.title, { ...s.headline, ...(color ? { color } : {}) }, { x: MARGIN, y: TOP + mm(8), w: width, h: mm(40) }, { minSize: 26, maxLines: 2 });
  const deckUsed = r.deck ? c.fit(page, r.deck, { ...s.deck, ...(color ? { color } : {}) }, { x: MARGIN, y: TOP + mm(11) + used, w: width * 0.85, h: mm(14) }, { minSize: 10, maxLines: 2 }) : 0;
  return TOP + mm(20) + used + deckUsed;
}

// ---------- What is in the bag ----------

/**
 * «Что в сумке»: a bag drawn in one line in the middle of the page, the things from the hero's answer around it,
 * numbered, each with a hairline running to the bag — the «Inside her bag» page of fashion magazines.
 */
export function bagPage(c: Composer, s: Styles, issue: Issue, r: Rubric, items: string[]) {
  const t = s.t;
  const page = c.addPage('bag', A4, t.soft);
  const top = head(c, s, page, `${issue.name.kind === 'he' ? 'Что в карманах' : 'Что в сумке'} · ${issue.hero}`, r);
  const list = items.slice(0, 8);

  // The bag: a tote in one line, the issue's colour as a flat fill.
  const bw = mm(78);
  const bh = mm(64);
  const cx = A4.w / 2;
  const cy = top + (A4.h - BOTTOM - top) / 2 + mm(6);
  const bx = cx - bw / 2;
  const by = cy - bh / 2;
  const f = (v: number) => v.toFixed(2);
  const body = `M${f(bx + mm(6))} ${f(by)} L${f(bx + bw - mm(6))} ${f(by)} L${f(bx + bw)} ${f(by + bh)} L${f(bx)} ${f(by + bh)} Z`;
  page.elements.push({ type: 'path', d: body, fill: t.accent });
  const handle = `M${f(cx - mm(18))} ${f(by)} C${f(cx - mm(18))} ${f(by - mm(26))} ${f(cx + mm(18))} ${f(by - mm(26))} ${f(cx + mm(18))} ${f(by)}`;
  page.elements.push({ type: 'path', d: handle, stroke: { color: t.ink, width: 2.2 } });
  c.line(page, { x: bx + mm(4), y: by + mm(9) }, { x: bx + bw - mm(4), y: by + mm(9) }, t.onAccent, 0.6);
  c.fit(page, issue.hero, { font: t.fonts.display, size: 26, leading: 1, color: t.onAccent, align: 'center', uppercase: true, tracking: t.headlineTracking }, { x: bx + mm(8), y: by + mm(20), w: bw - mm(16), h: mm(14) }, { minSize: 12, maxLines: 1, verticalAlign: 'middle' });
  if (issue.birthYear) c.fit(page, `EST. ${issue.birthYear}`, { ...s.label, color: t.onAccent, align: 'center' }, { x: bx, y: by + mm(38), w: bw, h: mm(4) }, { minSize: 5, maxLines: 1 });

  // The things: left and right of the bag, top to bottom, each pointing at it.
  const left = Math.ceil(list.length / 2);
  const colW = (CONTENT.w - bw) / 2 - mm(6);
  const area = { y: top + mm(4), h: A4.h - BOTTOM - mm(6) - top - mm(4) };
  list.forEach((item, i) => {
    const right = i >= left;
    const row = right ? i - left : i;
    const rows = right ? list.length - left : left;
    const step = area.h / Math.max(rows, 1);
    const y = area.y + row * step + step * 0.2 + (right ? step * 0.25 : 0);
    const x = right ? A4.w - MARGIN - colW : MARGIN;
    const align = right ? 'right' : 'left';
    const num = c.fit(page, String(i + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 34, leading: 1, color: t.accent, align }, { x, y, w: colW, h: mm(13) }, { minSize: 14, maxLines: 1 });
    const used = c.fit(page, item, { font: t.fonts.serif, size: 22, leading: 1.2, color: t.ink, align }, { x, y: y + num + mm(1.5), w: colW, h: mm(26) }, { minSize: 10, maxLines: 3 });
    // The hairline from the text to the edge of the bag.
    const ly = y + num + mm(1.5) + used / 2;
    const tx = right ? x - mm(2) : x + colW + mm(2);
    const ex = right ? Math.min(bx + bw - mm(4), cx + bw * 0.3) : Math.max(bx + mm(4), cx - bw * 0.3);
    const ey = Math.max(by + mm(12), Math.min(by + bh - mm(6), ly));
    c.line(page, { x: tx, y: ly }, { x: ex, y: ey }, t.ink, 0.5);
    page.elements.push({ type: 'ellipse', cx: ex, cy: ey, rx: mm(0.9), ry: mm(0.9), fill: t.ink });
  });
  folio(c, s, page, issue);
}

// ---------- The playlist ----------

export interface Track {
  title: string;
  artist: string;
  note?: string;
}

/** Tracks from the answers: the playlist lines («Исполнитель — Песня»), the karaoke song, the favourite artists. */
export function playlist(m: { text(step: string, field: string): string }): Track[] {
  const out: Track[] = [];
  for (const line of m.text('favorites', 'playlist').split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
    const [a, b] = line.split(/\s+[—–-]\s+/);
    if (b) out.push({ artist: a!.trim(), title: b.trim().replace(/^[«"]|[»"]$/g, '') });
    else out.push({ artist: '', title: line.replace(/^[«"]|[»"]$/g, '') });
  }
  const karaoke = m.text('blitz', 'karaoke');
  if (karaoke) out.push({ artist: '', title: karaoke.replace(/^[«"]|[»"]$/g, ''), note: 'Коронная в караоке' });
  for (const artist of listItems(m.text('favorites', 'music'))) {
    if (!out.some((x) => x.artist.toLowerCase() === artist.toLowerCase())) out.push({ artist, title: '', note: 'На повторе' });
  }
  return out.slice(0, 9);
}

/** A record sleeve made of type: a square in a colour of the issue with the title set large. */
function sleeve(c: Composer, s: Styles, page: Page, box: Box, track: Track, color: string) {
  const t = s.t;
  c.rect(page, box, color);
  const ink = luminance(color) > 0.45 ? '#141312' : '#ffffff';
  const word = track.title || track.artist;
  c.fit(page, word, { font: t.fonts.display, size: box.w * 0.22, leading: 0.95, color: ink, uppercase: true, tracking: t.headlineTracking }, { x: box.x + box.w * 0.08, y: box.y + box.h * 0.08, w: box.w * 0.84, h: box.h * 0.7 }, { minSize: 8, maxLines: 4 });
  if (track.artist && track.title) c.fit(page, track.artist, { font: t.fonts.sansSemi, size: 7, leading: 1, color: ink, uppercase: true, tracking: 1.2 }, { x: box.x + box.w * 0.08, y: box.y + box.h * 0.84, w: box.w * 0.84, h: mm(3.5) }, { minSize: 4.5, maxLines: 1 });
}

/** Colours of the sleeves: the issue's accent turned around the colour wheel, plus ink and paper. */
function sleeveColors(s: Styles): string[] {
  if (luminance(s.t.accent) < 0.15) return ['#e9dfcd', '#f1ece4', '#cbbba6', '#9e8b76', '#6b5d52', '#dfd5c4'];
  const hsl = rgbToHsl(hexToRgb(s.t.accent));
  return [s.t.accent, '#f1ece4', hslToHex({ h: (hsl.h + 0.08) % 1, s: Math.min(0.75, hsl.s), l: 0.72 }), '#2a2725', hslToHex({ h: (hsl.h + 0.92) % 1, s: Math.min(0.6, hsl.s), l: 0.42 }), hslToHex({ h: hsl.h, s: 0.2, l: 0.86 })];
}

/**
 * «Что играет в наушниках»: a dark page like a music app. On top «now playing» with the hero's photo as the sleeve,
 * the track, a progress bar and the controls; below, the rest of the playlist as a grid of sleeves set in type.
 */
export function playlistPage(c: Composer, s: Styles, issue: Issue, r: Rubric, tracks: Track[], photo: PhotoRef | undefined) {
  const t = s.t;
  const bg = '#121110';
  const ink = '#f4efe8';
  const page = c.addPage('playlist', A4, bg);
  const top = head(c, s, page, `Плейлист · ${issue.hero}`, r, ink);
  const [now, ...rest] = tracks;
  const f = (v: number) => v.toFixed(2);

  // Now playing.
  const cover = mm(62);
  const coverBox = { x: MARGIN, y: top, w: cover, h: cover };
  if (photo) c.image(page, photo, coverBox, { focusY: 0.25 });
  else sleeve(c, s, page, coverBox, now!, t.accent);
  const tx = MARGIN + cover + mm(8);
  const tw = A4.w - MARGIN - tx;
  c.fit(page, 'Сейчас играет', { ...s.label, color: '#9a938a' }, { x: tx, y: top + mm(2), w: tw, h: mm(4) }, { minSize: 5, maxLines: 1 });
  const titleH = c.fit(page, now!.title || now!.artist, { font: t.fonts.display, size: 30, leading: 1.05, color: ink, uppercase: t.headlineUppercase }, { x: tx, y: top + mm(9), w: tw, h: mm(26) }, { minSize: 14, maxLines: 2 });
  const sub = now!.title ? now!.artist || now!.note || '' : now!.note || '';
  if (sub) c.fit(page, sub, { font: t.fonts.sans, size: 11, leading: 1.2, color: '#bdb5aa' }, { x: tx, y: top + mm(11) + titleH, w: tw, h: mm(6) }, { minSize: 7, maxLines: 1 });
  const barY = top + cover - mm(16);
  const barFill = luminance(t.accent) < 0.15 ? (luminance(t.dark) > 0.4 ? t.dark : ink) : t.accent;
  c.rect(page, { x: tx, y: barY, w: tw, h: mm(0.9) }, '#3a3632', { radius: mm(0.45) });
  c.rect(page, { x: tx, y: barY, w: tw * 0.62, h: mm(0.9) }, barFill, { radius: mm(0.45) });
  page.elements.push({ type: 'ellipse', cx: tx + tw * 0.62, cy: barY + mm(0.45), rx: mm(1.6), ry: mm(1.6), fill: ink });
  c.fit(page, '2:47', { ...s.label, color: '#9a938a' }, { x: tx, y: barY + mm(3), w: mm(20), h: mm(4) }, { minSize: 5, maxLines: 1 });
  c.fit(page, '4:31', { ...s.label, color: '#9a938a', align: 'right' }, { x: tx + tw - mm(20), y: barY + mm(3), w: mm(20), h: mm(4) }, { minSize: 5, maxLines: 1 });
  // Controls: previous, pause, next.
  const cy = barY + mm(10);
  const mid = tx + tw / 2;
  const tri = (x: number, dir: 1 | -1, size: number) => `M${f(x)} ${f(cy - size)} L${f(x + dir * size * 1.4)} ${f(cy)} L${f(x)} ${f(cy + size)} Z`;
  page.elements.push({ type: 'path', d: `${tri(mid - mm(16), -1, mm(2.4))} ${tri(mid - mm(19.5), -1, mm(2.4))}`, fill: ink });
  page.elements.push({ type: 'path', d: `${tri(mid + mm(16), 1, mm(2.4))} ${tri(mid + mm(19.5), 1, mm(2.4))}`, fill: ink });
  page.elements.push({ type: 'ellipse', cx: mid, cy, rx: mm(5.2), ry: mm(5.2), fill: ink });
  c.rect(page, { x: mid - mm(1.9), y: cy - mm(2.2), w: mm(1.3), h: mm(4.4) }, bg);
  c.rect(page, { x: mid + mm(0.6), y: cy - mm(2.2), w: mm(1.3), h: mm(4.4) }, bg);

  // The rest of the playlist.
  if (rest.length > 0) {
    const gridTop = top + cover + mm(14);
    c.fit(page, 'Дальше в очереди', { ...s.label, color: '#9a938a' }, { x: MARGIN, y: gridTop, w: CONTENT.w, h: mm(4) }, { minSize: 5, maxLines: 1 });
    const cols = 3;
    const gap = GUTTER;
    const cellW = (CONTENT.w - gap * (cols - 1)) / cols;
    const caption = mm(13);
    const rows = Math.ceil(rest.length / cols);
    const room = A4.h - BOTTOM - mm(4) - (gridTop + mm(8));
    const side = Math.min(cellW, room / rows - caption - mm(3));
    const colors = sleeveColors(s);
    rest.slice(0, 6).forEach((track, i) => {
      const x = MARGIN + (i % cols) * (cellW + gap);
      const y = gridTop + mm(8) + Math.floor(i / cols) * (side + caption + mm(3));
      sleeve(c, s, page, { x, y, w: side, h: side }, track, colors[(i + 1) % colors.length]!);
      c.fit(page, track.title || track.artist, { font: t.fonts.sansSemi, size: 9, leading: 1.2, color: ink }, { x, y: y + side + mm(2), w: side, h: mm(5) }, { minSize: 6, maxLines: 1 });
      const line = track.title ? track.artist || track.note || '' : track.note || '';
      if (line) c.fit(page, line, { font: t.fonts.sans, size: 8, leading: 1.2, color: '#9a938a' }, { x, y: y + side + mm(6.5), w: side, h: mm(4.5) }, { minSize: 5, maxLines: 1 });
    });
  }
  folio(c, s, page, issue, undefined, '#6f6961');
}

// ---------- N facts ----------

/**
 * «N фактов о герое»: the number huge, the facts numbered around one portrait — the «11 facts about you» page
 * of the hand-made birthday magazines. The facts are the AI's retellings of single answers (draft.art.facts).
 */
export function factsPage(c: Composer, s: Styles, issue: Issue, r: Rubric, facts: string[], photo: PhotoRef | undefined) {
  const t = s.t;
  const page = c.addPage('facts', A4, t.paper);
  const list = facts.slice(0, 12);
  const n = list.length;
  // The number and the word, as one lockup.
  const numH = c.fit(page, String(n), { font: t.fonts.numeral, size: 150, leading: 0.85, color: t.accent }, { x: MARGIN, y: TOP - mm(6), w: mm(70), h: mm(52) }, { minSize: 80, maxLines: 1 });
  const numLine = page.elements.at(-1);
  const numW = numLine?.type === 'text' ? (numLine.lines[0]?.width ?? mm(40)) : mm(40);
  const wx = MARGIN + numW + mm(5);
  c.fit(page, plural(n, ['факт', 'факта', 'фактов']), { ...s.headline, size: 44 }, { x: wx, y: TOP + mm(4), w: A4.w - MARGIN - wx, h: mm(18) }, { minSize: 22, maxLines: 1 });
  const titled = r.title && !/^\d+\s/.test(r.title) ? r.title : issue.hero;
  c.fit(page, titled, { ...s.deck, size: 16 }, { x: wx, y: TOP + mm(23), w: A4.w - MARGIN - wx, h: mm(14) }, { minSize: 10, maxLines: 2 });
  const top = TOP + Math.max(numH, mm(42)) + mm(12);
  c.line(page, { x: MARGIN, y: top - mm(4) }, { x: A4.w - MARGIN, y: top - mm(4) }, t.ink, 0.6);

  // A portrait in the middle column; the facts down both sides.
  const photoW = photo ? mm(62) : 0;
  const colW = photo ? (CONTENT.w - photoW - 2 * GUTTER) / 2 : (CONTENT.w - GUTTER * 2) / 2;
  const bottom = A4.h - BOTTOM - mm(4);
  if (photo) {
    const ph = Math.min(mm(110), bottom - top);
    figure(c, s, page, photo, { x: (A4.w - photoW) / 2, y: top + (bottom - top - ph) / 2, w: photoW, h: ph });
  }
  const left = Math.ceil(n / 2);
  const rows = Math.max(left, n - left);
  const step = (bottom - top) / rows;
  list.forEach((fact, i) => {
    const right = i >= left;
    const row = right ? i - left : i;
    const x = right ? A4.w - MARGIN - colW : MARGIN;
    const y = top + row * step;
    const num = c.fit(page, String(i + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 18, leading: 1, color: t.accent }, { x, y, w: mm(14), h: mm(8) }, { minSize: 10, maxLines: 1 });
    c.fit(page, fact, { font: t.fonts.serif, size: 16, leading: 1.25, color: t.ink }, { x, y: y + num + mm(1.5), w: colW, h: step - num - mm(5) }, { minSize: 9, maxLines: 5 });
  });
  folio(c, s, page, issue);
}

// ---------- Photo story ----------

/**
 * A photo booth strip: three or four frames on a strip of paper, standing a little askew on the issue's colour,
 * with «фотобудка» up the other side.
 */
export function photoBoothPage(c: Composer, s: Styles, issue: Issue, page: Page, photos: PhotoRef[]) {
  const t = s.t;
  c.rect(page, FULL, t.accent);
  const frames = photos.slice(0, 4);
  const stripW = mm(74);
  const pad = mm(4.5);
  const frameW = stripW - 2 * pad;
  const frameH = Math.min(frameW * 0.82, (A4.h - TOP - BOTTOM - pad * (frames.length + 1) - mm(16)) / frames.length);
  const stripH = pad + frames.length * (frameH + pad) + mm(12);
  const sx = A4.w - MARGIN - stripW - mm(6);
  const sy = (A4.h - stripH) / 2;
  const angle = 2.2 * Math.max(0.5, t.restraint.tilt);
  tilt(page, angle, { x: sx + stripW / 2, y: sy + stripH / 2 }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: sx + mm(1.4), y: sy + mm(2), w: stripW, h: stripH }, fill: '#000000', opacity: 0.22 });
    layer.elements.push({ type: 'rect', box: { x: sx, y: sy, w: stripW, h: stripH }, fill: '#fbf8f3' });
    frames.forEach((photo, i) => c.image(layer, photo, { x: sx + pad, y: sy + pad + i * (frameH + pad), w: frameW, h: frameH }, { focusY: 0.3 }));
    c.fit(layer, [issue.hero, issue.month].join(' · '), { font: t.fonts.sansSemi, size: 7, leading: 1, color: '#55504a', uppercase: true, tracking: 1.6, align: 'center' }, { x: sx, y: sy + stripH - mm(9), w: stripW, h: mm(4) }, { minSize: 5, maxLines: 1 });
  });
  const ink = t.onAccent;
  verticalType(c, page, 'ФОТОБУДКА', { font: t.fonts.display, size: 120, leading: 1, color: ink, tracking: t.headlineTracking }, { x: MARGIN - mm(4), y: TOP, w: mm(46), h: A4.h - TOP - BOTTOM }, 40);
  folio(c, s, page, issue, undefined, ink);
}

/** One photo in the middle of a white page with air around it and a caption in small capitals: a pause in the story. */
export function airyPhotoPage(c: Composer, s: Styles, issue: Issue, page: Page, photo: PhotoRef) {
  const t = s.t;
  const tall = photo.height > photo.width;
  const w = tall ? mm(118) : CONTENT.w - mm(10);
  const h = tall ? Math.min(w * (photo.height / photo.width), mm(170)) : w * Math.min(0.8, photo.height / photo.width);
  const x = (A4.w - w) / 2;
  const y = (A4.h - h) / 2 - mm(8);
  c.image(page, photo, { x, y, w, h }, { focusY: 0.35 });
  c.fit(page, [issue.hero, issue.month].filter(Boolean).join('  ·  '), { ...s.label, color: t.muted }, { x, y: y + h + mm(4), w, h: mm(4) }, { minSize: 5, maxLines: 1 });
  folio(c, s, page, issue);
}

/**
 * One huge word up the right edge of a full-bleed photo: the year the hero was born («1996 BABY») for the young,
 * the name otherwise — the «2006 BABY» page of the references.
 */
export function bigWord(c: Composer, s: Styles, page: Page, issue: Issue) {
  const t = s.t;
  const young = issue.birthYear && issue.age !== undefined && issue.age <= 40;
  const word = young ? `${issue.birthYear} BABY` : issue.hero.toLocaleUpperCase('ru-RU');
  const band = mm(44);
  // A soft shade under the word keeps it legible over any photo.
  c.rect(page, { x: A4.w - band - mm(30), y: -BLEED, w: band + mm(30) + BLEED, h: A4.h + 2 * BLEED }, undefined, {
    gradient: { color: t.shadow, stops: [[0, 0], [0.5, 0.18], [1, 0.4]], horizontal: true },
  });
  verticalType(c, page, word, { font: t.fonts.display, size: 140, leading: 1, color: t.onPhoto, tracking: t.headlineTracking }, { x: A4.w - band - mm(2), y: mm(14), w: band, h: A4.h - mm(28) }, 50);
}
