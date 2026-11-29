import { A4, mm, type Box } from '../domain/document';
import { isMany } from '@px/contracts';
import { rng, tilt } from './glossy-decor';
import { BOTTOM, CONTENT, folio, GUTTER, MARGIN, palette, plural, rubricHeader, rule, type Issue, type Styles, type Surface } from './glossy-kit';
import type { Composer } from './template';

/**
 * Games for the guests of the party, made from the answers of the questionnaire: a quiz
 * «how well do you know the hero» with the key printed upside down, and a word search with
 * words from the hero's life. Both are built from a seed, so a rebuild gives the same page.
 */

export interface QuizQuestion {
  question: string;
  options: string[];
  /** Index of the right answer in `options`. */
  answer: number;
}

const CITIES = ['Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе', 'Тараз', 'Павлодар'];
const SIGNS = ['Овен', 'Телец', 'Близнецы', 'Рак', 'Лев', 'Дева', 'Весы', 'Скорпион', 'Стрелец', 'Козерог', 'Водолей', 'Рыбы'];
const DECOYS: Array<{ step: string; field: string; question: (many: boolean) => string; decoys: string[] }> = [
  { step: 'favorites', field: 'drink', question: () => 'Что в чашке?', decoys: ['Зелёный чай с молоком', 'Какао с зефирками', 'Вода с лимоном', 'Тархун со льдом'] },
  { step: 'favorites', field: 'phrase', question: () => 'Коронная фраза?', decoys: ['«Я подумаю»', '«Ещё пять минуточек»', '«Ой, всё»', '«Так исторически сложилось»'] },
  { step: 'favorites', field: 'place', question: () => 'Место силы?', decoys: ['Диван и плед', 'Торговый центр в субботу', 'Балкон с видом на двор', 'Очередь в ЦОНе'] },
  { step: 'favorites', field: 'music', question: () => 'Что играет в наушниках?', decoys: ['Подкасты про бизнес', 'Звуки дождя, 10 часов', 'Радио «Ретро»', 'Гимн, каждое утро'] },
  { step: 'favorites', field: 'food', question: () => 'Любимое блюдо?', decoys: ['Суши-сет на двоих', 'Борщ со сметаной', 'Пицца «Четыре сыра»', 'Салат «Цезарь» без соуса'] },
  { step: 'favorites', field: 'film', question: (many) => `Что ${many ? 'пересматривают' : 'пересматривает'} в сотый раз?`, decoys: ['«Один дома»', '«Титаник»', '«Иван Васильевич меняет профессию»', '«Интерстеллар»'] },
  { step: 'interview', field: 'dream', question: (many) => `О чём ${many ? 'мечтают' : 'мечтает'}?`, decoys: ['Наконец выспаться', 'Домик у моря', 'Научиться говорить «нет»', 'Свой подкаст'] },
];

/**
 * Up to six questions. The AI's own quiz when it wrote a sound one (three distinct options, a valid
 * answer); otherwise questions the answers can honestly back, each with two decoys from the
 * template's pools. Options of the template's questions are shuffled by the seed.
 */
export function quizQuestions(c: Composer, issue: Issue, sign: string | undefined, facts: Array<{ value: string; label: string }>): QuizQuestion[] {
  const own = (issue.art?.quiz ?? [])
    .map((q) => ({ question: q.question.trim(), options: q.options.map((o) => o.trim()).filter(Boolean), answer: q.answer }))
    .filter((q) => q.question && q.options.length === 3 && new Set(q.options).size === 3 && q.answer >= 0 && q.answer < 3);
  if (own.length >= 4) return own.slice(0, 6);
  const m = c.materials;
  const random = rng(`${issue.hero}:quiz`);
  const pick = <T,>(pool: T[], count: number): T[] => {
    const rest = [...pool];
    const out: T[] = [];
    while (out.length < count && rest.length > 0) out.push(rest.splice(Math.floor(random() * rest.length), 1)[0]!);
    return out;
  };
  const short = (v: string) => v.replace(/[.]$/, '').trim();
  const raw: Array<{ question: string; right: string; decoys: string[] }> = [];
  const city = short(m.text('hero', 'city'));
  if (city) raw.push({ question: `${isMany(issue.name) ? 'Где живут' : 'Где живёт'} ${issue.hero}?`, right: city, decoys: pick(CITIES.filter((x) => x.toLowerCase() !== city.toLowerCase()), 2) });
  if (sign) raw.push({ question: 'Кто по гороскопу?', right: sign, decoys: pick(SIGNS.filter((x) => x !== sign), 2) });
  for (const d of DECOYS) {
    const right = short(m.text(d.step, d.field));
    if (right && right.length <= 46) raw.push({ question: d.question(isMany(issue.name)), right, decoys: pick(d.decoys, 2) });
  }
  // A fact with a number: the right number between a smaller and a larger one.
  const numeric = facts.find((f) => /^\d{1,6}$/.test(f.value.trim()) && f.label.length <= 60);
  if (numeric) {
    const n = Number(numeric.value);
    const decoys = n === 0 ? ['3', '12'] : [String(Math.max(0, Math.round(n / 2) - 1)), String(n * 2 + 1)];
    raw.push({ question: `Сколько ${numeric.label.replace(/[.]$/, '')}?`, right: String(n), decoys });
  }
  return pick(raw, 6).map((q) => {
    const options = pick([q.right, ...q.decoys], 3);
    return { question: q.question, options, answer: options.indexOf(q.right) };
  });
}

const LETTERS = ['А', 'Б', 'В'];

/**
 * «Тест для гостей»: shadow-free numbered editorial grid (no card boxes or shadows),
 * adapting deterministically to 4 (2×2), 5 (1 full-width lead + 2×2), or 6 (2×3) questions,
 * with scoring scale and upside-down answer key on the grid.
 */
export function quizPage(c: Composer, s: Styles, issue: Issue, questions: QuizQuestion[], surface: Surface = 'tint') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('quiz', A4, p.bg);
  const top = rubricHeader(c, s, page, {
    kicker: 'Игры · Тест',
    title: 'Тест для гостей',
    deck: `Насколько хорошо вы знаете ${issue.name.acc}? Отвечайте честно, не подглядывая в номер`,
    surface,
    size: 42,
    minSize: 20,
    maxLines: 2,
    rule: 'strong',
    gapAfter: mm(6),
  });

  const footer = mm(32);
  const area: Box = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - footer - top };
  const colGap = mm(10);
  const colW = (area.w - colGap) / 2;

  const drawOptions = (options: string[], x: number, y: number, w: number, h: number, fontSize: number) => {
    const step = Math.min(mm(11), h / Math.max(options.length, 1));
    options.forEach((option, k) => {
      const cy = y + k * step + step / 2;
      page.elements.push({ type: 'ellipse', cx: x + mm(3.2), cy, rx: mm(2.6), ry: mm(2.6), stroke: { color: p.accent, width: 0.85 } });
      c.fit(page, LETTERS[k]!, { font: t.fonts.sansBold, size: 7.2, leading: 1, color: p.ink, align: 'center' }, { x: x + mm(0.6), y: cy - mm(2), w: mm(5.2), h: mm(4) }, { minSize: 5.5, maxLines: 1, verticalAlign: 'middle' });
      c.fit(page, option, { font: t.fonts.body, size: fontSize, leading: 1.22, color: p.ink }, { x: x + mm(8.5), y: cy - step / 2, w: w - mm(8.5), h: step }, { minSize: 7.5, maxLines: 2, verticalAlign: 'middle' });
    });
  };

  const drawCell = (q: QuizQuestion, idx: number, box: Box, spacious: boolean) => {
    const numSize = spacious ? 22 : 16;
    const numW = spacious ? mm(14) : mm(11);
    c.fit(page, String(idx + 1).padStart(2, '0'), { font: t.fonts.numeral, size: numSize, leading: 1, color: p.accent }, { x: box.x, y: box.y + mm(3), w: numW, h: mm(9) }, { minSize: 10, maxLines: 1 });
    const qX = box.x + numW + mm(1.5);
    const qW = box.w - numW - mm(1.5);
    const qh = c.fit(
      page,
      q.question,
      { font: t.fonts.display, size: spacious ? 17 : 15, leading: 1.12, color: p.ink, uppercase: t.headlineUppercase },
      { x: qX, y: box.y + mm(3.5), w: qW, h: mm(17) },
      { minSize: 9.5, maxLines: 3 },
    );
    const oy = box.y + Math.max(mm(12), qh + mm(6));
    drawOptions(q.options, box.x, oy, box.w, box.y + box.h - oy - mm(3), spacious ? 11.2 : 10.2);
  };

  const list = questions.slice(0, 6);
  const hasLead = list.length === 5;
  let gridY = area.y;
  let gridItems = list;

  if (hasLead) {
    // 5 questions: full-width lead question across the top (question left, options right), then a clean 2×2 grid below.
    const leadH = area.h * 0.29;
    const lead = list[0]!;
    c.fit(page, '01', { font: t.fonts.numeral, size: 28, leading: 1, color: p.accent }, { x: area.x, y: area.y + mm(2), w: mm(16), h: mm(12) }, { minSize: 14, maxLines: 1 });
    c.fit(
      page,
      lead.question,
      { font: t.fonts.display, size: 20, leading: 1.1, color: p.ink, uppercase: t.headlineUppercase },
      { x: area.x + mm(18), y: area.y + mm(3), w: colW - mm(18), h: leadH - mm(6) },
      { minSize: 11, maxLines: 4 },
    );
    drawOptions(lead.options, area.x + colW + colGap, area.y + mm(2), colW, leadH - mm(5), 11);
    gridY = area.y + leadH;
    gridItems = list.slice(1);
    rule(c, s, page, area.x, gridY, area.w, { variant: 'hairline', surface });
  }

  const rows = Math.ceil(gridItems.length / 2);
  const rowH = (area.y + area.h - gridY) / Math.max(rows, 1);
  const spacious = list.length <= 4;
  // Subtle central vertical rule dividing the two columns of the numbered grid.
  const midX = area.x + colW + colGap / 2;
  c.line(page, { x: midX, y: gridY + mm(2) }, { x: midX, y: area.y + area.h - mm(2) }, p.rule, 0.5);

  gridItems.forEach((q, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = area.x + col * (colW + colGap);
    const y = gridY + row * rowH;
    if (row > 0 && col === 0) rule(c, s, page, area.x, y, area.w, { variant: 'hairline', surface });
    drawCell(q, (hasLead ? 1 : 0) + i, { x, y, w: colW, h: rowH }, spacious);
  });

  // Results scale and upside-down answer key anchored cleanly to the bottom grid.
  const fy = A4.h - BOTTOM - footer + mm(3);
  rule(c, s, page, MARGIN, fy, CONTENT.w, { variant: 'strong', surface });
  const n = list.length;
  const scale = [
    `${n - 1}–${n}: вы — близкий круг`,
    `${Math.ceil(n / 2)}–${n - 2}: друг, но есть что обсудить`,
    `0–${Math.ceil(n / 2) - 1}: срочно на кофе с героем номера`,
  ];
  scale.forEach((line, i) =>
    c.fit(page, line, { ...s.label, color: p.ink, size: 7 }, { x: MARGIN + (i * CONTENT.w) / 3, y: fy + mm(4.5), w: CONTENT.w / 3 - mm(4), h: mm(8) }, { minSize: 5.5, maxLines: 2 }),
  );
  rule(c, s, page, MARGIN, fy + mm(14), CONTENT.w, { variant: 'hairline', surface });
  const key = `Ответы: ${list.map((q, i) => `${i + 1} — ${LETTERS[q.answer]}`).join(',  ')}`;
  const kb = { x: MARGIN, y: fy + mm(17), w: CONTENT.w, h: mm(6) };
  tilt(page, 180, { x: kb.x + kb.w / 2, y: kb.y + kb.h / 2 }, (layer) => {
    c.fit(layer, key, { font: t.fonts.sansSemi, size: 8, leading: 1, color: p.muted, align: 'center', tracking: 0.6 }, kb, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
  });
  folio(c, s, page, issue, undefined, { surface });
}

const ALPHABET = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЫЬЭЮЯ';

/**
 * Words of the hero's life for a word search: 4–10 letters, Cyrillic only, no repeats. Whole
 * one-word answers come first (the name, the city, friends' words, the three words about the
 * hero); from a short favourite only its longest word is taken («Мамин бешбармак» → БЕШБАРМАК),
 * so no fragments of phrases end up in the square.
 */
export function puzzleWords(c: Composer, issue: Issue, extra: string[]): string[] {
  const m = c.materials;
  const split = (value: string) => value.toLocaleUpperCase('ru-RU').split(/[^А-ЯЁӘҒҚҢӨҰҮҺІ]+/u).filter(Boolean);
  const whole = [issue.hero, m.text('hero', 'city'), ...extra].flatMap((v) => (split(v).length === 1 ? split(v) : []));
  const traits = split(m.text('interview', 'threeWords'));
  const longest = ['food', 'drink', 'place', 'music']
    .map((field) => split(m.text('favorites', field)))
    .filter((words) => words.length > 0 && words.length <= 2)
    .map((words) => words.reduce((a, b) => (b.length > a.length ? b : a)))
    .filter((word) => word.length >= 6);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of [...whole, ...traits, ...longest]) {
    if (word.length < 4 || word.length > 10 || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
    if (out.length === 9) break;
  }
  return out;
}

/** Hides the words in a square of letters: across, down and diagonally down; words may cross on a shared letter. */
export function wordSearch(words: string[], size: number, seed: string): { grid: string[][]; placed: string[] } {
  const random = rng(seed);
  const grid: string[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => ''));
  const placed: string[] = [];
  const directions: Array<[number, number]> = [[1, 0], [0, 1], [1, 1]];
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    const letters = [...word];
    for (let attempt = 0; attempt < 200; attempt++) {
      const [dx, dy] = directions[Math.floor(random() * directions.length)]!;
      const x0 = Math.floor(random() * (size - dx * (letters.length - 1)));
      const y0 = Math.floor(random() * (size - dy * (letters.length - 1)));
      if (!letters.every((ch, i) => [ch, ''].includes(grid[y0 + dy * i]![x0 + dx * i]!))) continue;
      letters.forEach((ch, i) => (grid[y0 + dy * i]![x0 + dx * i] = ch));
      placed.push(word);
      break;
    }
  }
  for (const row of grid) for (let x = 0; x < size; x++) if (!row[x]) row[x] = ALPHABET[Math.floor(random() * ALPHABET.length)]!;
  return { grid, placed: words.filter((w) => placed.includes(w)) };
}

/**
 * «Найди слова»: crisp shadow-free letter grid on the editorial grid with a typographic word checklist below
 * (no pill stickers, no shadows). Adapts list columns to word count (≤6 → 2 cols; 7–9 → 3 cols).
 */
export function puzzlePage(c: Composer, s: Styles, issue: Issue, words: string[], surface: Surface = 'accent') {
  const t = s.t;
  const p = palette(t, surface);
  const size = 11;
  const { grid, placed } = wordSearch(words, size, `${issue.hero}:puzzle`);
  const page = c.addPage('puzzle', A4, p.bg);
  const top = rubricHeader(c, s, page, {
    kicker: 'Игры · Филворд',
    title: 'Найди слова',
    deck: `В квадрате ${plural(placed.length, ['спрятано', 'спрятаны', 'спрятано'])} ${placed.length} ${plural(placed.length, ['слово', 'слова', 'слов'])} из жизни ${issue.name.gen}: по горизонтали, вертикали и диагонали`,
    surface,
    size: 44,
    minSize: 22,
    maxLines: 2,
    gapAfter: mm(7),
  });

  const cols = placed.length <= 6 ? 2 : 3;
  const listRows = Math.ceil(placed.length / cols);
  const listH = mm(12) + listRows * mm(9.5);
  const availH = A4.h - BOTTOM - listH - mm(8) - top;
  const useLightSheet = p.isDark || surface === 'accent';
  const pad = useLightSheet ? mm(6) : 0;
  const side = Math.min(CONTENT.w - 2 * pad - mm(14), availH - 2 * pad);
  const gx = (A4.w - side) / 2;
  const gy = top + pad;

  const gridInk = useLightSheet ? '#1c1a19' : p.ink;
  const innerRule = useLightSheet ? '#d6d0c8' : p.rule;
  const outerBorder = useLightSheet ? '#1c1a19' : p.ink;

  if (useLightSheet) {
    const sheetFill = t.id === 'noir' ? '#f6f1e7' : t.decor.print;
    c.rect(page, { x: gx - pad, y: top, w: side + 2 * pad, h: side + 2 * pad }, sheetFill, { stroke: { color: outerBorder, width: 0.7 } });
  }

  const cell = side / size;
  const innerLines: string[] = [];
  for (let i = 1; i < size; i++) {
    innerLines.push(`M${(gx + i * cell).toFixed(2)} ${gy.toFixed(2)} v${side.toFixed(2)} M${gx.toFixed(2)} ${(gy + i * cell).toFixed(2)} h${side.toFixed(2)}`);
  }
  page.elements.push({ type: 'path', d: innerLines.join(' '), stroke: { color: innerRule, width: 0.35 } });
  c.rect(page, { x: gx, y: gy, w: side, h: side }, undefined, { stroke: { color: outerBorder, width: 1.0 } });

  grid.forEach((row, y) =>
    row.forEach((ch, x) => {
      c.fit(
        page,
        ch,
        { font: t.fonts.sansSemi, size: cell * 0.5, leading: 1, color: gridInk, align: 'center' },
        { x: gx + x * cell, y: gy + y * cell, w: cell, h: cell },
        { minSize: 6, maxLines: 1, verticalAlign: 'middle' },
      );
    }),
  );

  // Typographic word checklist aligned cleanly below the grid (no pill stickers).
  const listTop = top + side + 2 * pad + mm(8);
  const listW = useLightSheet ? side + 2 * pad : Math.max(side, CONTENT.w - mm(12));
  const listX = (A4.w - listW) / 2;
  rule(c, s, page, listX, listTop, listW, { variant: 'hairline', surface });
  c.fit(
    page,
    'Слова для поиска',
    { ...s.label, size: 7, color: surface === 'accent' ? p.ink : p.muted },
    { x: listX, y: listTop + mm(2.5), w: listW, h: mm(4.5) },
    { minSize: 5.5, maxLines: 1 },
  );

  const itemsY = listTop + mm(9);
  const colW = (listW - GUTTER * (cols - 1)) / cols;
  const rowStep = Math.min(mm(10), (A4.h - BOTTOM - itemsY) / Math.max(listRows, 1));
  const boxSize = mm(2.6);
  const checkColor = surface === 'accent' ? p.ink : p.accent;
  placed.forEach((word, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = listX + col * (colW + GUTTER);
    const y = itemsY + row * rowStep;
    c.rect(page, { x, y: y + (rowStep - boxSize) / 2, w: boxSize, h: boxSize }, undefined, { stroke: { color: checkColor, width: 0.7 } });
    c.fit(
      page,
      word,
      { font: t.fonts.sansBold, size: cols === 2 ? 12 : 10.5, leading: 1, color: p.ink, tracking: 1.2, uppercase: true },
      { x: x + boxSize + mm(3), y, w: colW - boxSize - mm(3), h: rowStep },
      { minSize: 7, maxLines: 1, verticalAlign: 'middle' },
    );
  });
  folio(c, s, page, issue, undefined, { surface });
}
