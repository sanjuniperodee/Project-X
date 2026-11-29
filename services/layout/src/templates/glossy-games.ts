import { luminance } from '../domain/color';
import { A4, mm } from '../domain/document';
import { isMany } from '@px/contracts';
import { label, lockup, rng, sprinkle, tape, tilt } from './glossy-decor';
import { BOTTOM, CONTENT, folio, GUTTER, MARGIN, plural, TOP, type Issue, type Styles } from './glossy-kit';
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

/** «ТЕСТ для гостей»: the questions as cards, the scale of results, the key upside down at the foot. */
export function quizPage(c: Composer, s: Styles, issue: Issue, questions: QuizQuestion[]) {
  const t = s.t;
  const page = c.addPage('quiz', A4, t.soft);
  const used = lockup(c, s, page, 'Тест', 'для гостей', { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { maxSize: 96 });
  const sub = c.fit(page, `Насколько хорошо вы знаете ${issue.name.acc}? Отвечайте честно, не подглядывая в номер`, { ...s.deck, size: 14 }, { x: MARGIN, y: TOP + used + mm(1), w: CONTENT.w * 0.8, h: mm(13) }, { minSize: 10, maxLines: 2 });
  const top = TOP + used + sub + mm(7);
  const footer = mm(34);
  const rows = Math.ceil(questions.length / 2);
  const cellW = (CONTENT.w - GUTTER) / 2;
  const cellH = Math.min(mm(62), (A4.h - BOTTOM - footer - top) / rows);
  const ink = '#1c1a19';
  questions.forEach((q, i) => {
    const x = MARGIN + (i % 2) * (cellW + GUTTER);
    const y = top + Math.floor(i / 2) * cellH;
    const card = { x, y: y + mm(2), w: cellW, h: cellH - mm(5) };
    page.elements.push({ type: 'rect', box: { x: card.x + mm(1), y: card.y + mm(1.5), w: card.w, h: card.h }, fill: '#000000', opacity: 0.12, radius: mm(3) });
    c.rect(page, card, t.decor.print, { radius: mm(3) });
    label(c, s, page, String(i + 1), card.x + mm(8), card.y + mm(2), { size: 15, fill: t.accent, color: t.onAccent, angle: i % 2 === 0 ? -6 : 5, pill: true });
    const qh = c.fit(page, q.question, { font: t.fonts.display, size: 15.5, leading: 1.14, color: ink, uppercase: t.headlineUppercase }, { x: card.x + mm(7), y: card.y + mm(9), w: card.w - mm(13), h: mm(17) }, { minSize: 9, maxLines: 3 });
    const oy = card.y + mm(12) + qh;
    const step = Math.min(mm(10), (card.y + card.h - mm(3) - oy) / q.options.length);
    q.options.forEach((option, k) => {
      const cy = oy + k * step + step / 2;
      page.elements.push({ type: 'ellipse', cx: card.x + mm(10), cy, rx: mm(2.8), ry: mm(2.8), stroke: { color: t.accent === t.decor.print ? ink : t.accent, width: 0.9 } });
      c.fit(page, LETTERS[k]!, { font: t.fonts.sansBold, size: 7.5, leading: 1, color: ink, align: 'center' }, { x: card.x + mm(7.2), y: cy - mm(2), w: mm(5.6), h: mm(4) }, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
      c.fit(page, option, { font: t.fonts.body, size: 10.5, leading: 1.2, color: ink }, { x: card.x + mm(15.5), y: cy - step / 2, w: card.w - mm(21), h: step }, { minSize: 7, maxLines: 2, verticalAlign: 'middle' });
    });
  });
  // Results and the key: the key is printed upside down, so nobody reads it by accident.
  const fy = A4.h - BOTTOM - footer + mm(4);
  c.line(page, { x: MARGIN, y: fy }, { x: A4.w - MARGIN, y: fy }, t.ink, 0.6);
  const n = questions.length;
  const scale = [`${n - 1}–${n}: вы — близкий круг`, `${Math.ceil(n / 2)}–${n - 2}: друг, но есть что обсудить`, `0–${Math.ceil(n / 2) - 1}: срочно на кофе с героем номера`];
  scale.forEach((line, i) => c.fit(page, line, { ...s.label, color: t.ink, size: 7 }, { x: MARGIN + (i * CONTENT.w) / 3, y: fy + mm(4), w: CONTENT.w / 3 - mm(4), h: mm(8) }, { minSize: 5.5, maxLines: 2 }));
  const key = `Ответы: ${questions.map((q, i) => `${i + 1} — ${LETTERS[q.answer]}`).join(',  ')}`;
  const kb = { x: MARGIN, y: fy + mm(16), w: CONTENT.w, h: mm(6) };
  tilt(page, 180, { x: kb.x + kb.w / 2, y: kb.y + kb.h / 2 }, (layer) => {
    c.fit(layer, key, { font: t.fonts.sansSemi, size: 8, leading: 1, color: t.muted, align: 'center', tracking: 0.6 }, kb, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
  });
  sprinkle(page, s, `${issue.hero}:quiz:s`, [{ x: A4.w - MARGIN - mm(10), y: TOP + mm(34) }, { x: A4.w - MARGIN - mm(30), y: TOP + mm(18) }], mm(16));
  folio(c, s, page, issue);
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

/** «НАЙДИ слова»: the square of letters on a taped sheet, the words to cross out as labels under it. */
export function puzzlePage(c: Composer, s: Styles, issue: Issue, words: string[]) {
  const t = s.t;
  const size = 11;
  const { grid, placed } = wordSearch(words, size, `${issue.hero}:puzzle`);
  const page = c.addPage('puzzle', A4, t.accent);
  const darkBg = luminance(t.accent) < 0.15;
  const second = t.cover === 'tabloid' ? t.soft : t.cover === 'noir' ? t.paper : darkBg ? t.dark : t.ink;
  const used = lockup(c, s, page, 'Найди', 'слова', { x: MARGIN, y: TOP - mm(4), w: CONTENT.w, h: mm(40) }, { color: t.onAccent, scriptColor: second, maxSize: 96 });
  const sub = c.fit(page, `В квадрате ${plural(placed.length, ['спрятано', 'спрятаны', 'спрятано'])} ${placed.length} ${plural(placed.length, ['слово', 'слова', 'слов'])} из жизни ${issue.name.gen}: по горизонтали, вертикали и диагонали`, { ...s.deck, size: 14, color: t.onAccent }, { x: MARGIN, y: TOP + used + mm(1), w: CONTENT.w * 0.8, h: mm(13) }, { minSize: 10, maxLines: 2 });
  const top = TOP + used + sub + mm(9);
  const side = Math.min(CONTENT.w - mm(30), A4.h - BOTTOM - mm(46) - top);
  const sheet = { x: (A4.w - side) / 2 - mm(7), y: top, w: side + mm(14), h: side + mm(14) };
  const ink = '#1c1a19';
  tilt(page, -1.2, { x: A4.w / 2, y: sheet.y + sheet.h / 2 }, (layer) => {
    layer.elements.push({ type: 'rect', box: { x: sheet.x + mm(1.4), y: sheet.y + mm(2), w: sheet.w, h: sheet.h }, fill: '#000000', opacity: 0.18 });
    c.rect(layer, sheet, t.decor.print);
    const cell = side / size;
    const gx = sheet.x + mm(7);
    const gy = sheet.y + mm(7);
    // Squared paper.
    const lines: string[] = [];
    for (let i = 0; i <= size; i++) lines.push(`M${(gx + i * cell).toFixed(2)} ${gy.toFixed(2)} v${side.toFixed(2)} M${gx.toFixed(2)} ${(gy + i * cell).toFixed(2)} h${side.toFixed(2)}`);
    layer.elements.push({ type: 'path', d: lines.join(' '), stroke: { color: '#d9d4cd', width: 0.4 } });
    grid.forEach((row, y) =>
      row.forEach((ch, x) => {
        c.fit(layer, ch, { font: t.fonts.sansSemi, size: cell * 0.5, leading: 1, color: ink, align: 'center' }, { x: gx + x * cell, y: gy + y * cell, w: cell, h: cell }, { minSize: 6, maxLines: 1, verticalAlign: 'middle' });
      }),
    );
    tape(layer, s, sheet.x + mm(14), sheet.y + mm(1), mm(30), -28, t.decor.tape === t.accent ? t.soft : t.decor.tape);
    tape(layer, s, sheet.x + sheet.w - mm(14), sheet.y + mm(1), mm(30), 26, t.decor.tape === t.accent ? t.soft : t.decor.tape);
  });
  // The words to find, as labels in two rows.
  const ly = sheet.y + sheet.h + mm(13);
  const perRow = Math.ceil(placed.length / 2);
  const altFill = darkBg ? t.dark : '#1c1a19';
  const altInk = darkBg ? ink : '#ffffff';
  placed.forEach((word, i) => {
    const row = Math.floor(i / perRow);
    const inRow = row === 0 ? perRow : placed.length - perRow;
    const cx = MARGIN + ((i - row * perRow + 0.5) * CONTENT.w) / inRow;
    label(c, s, page, word, cx, ly + row * mm(12.5), { size: 11.5, fill: i % 2 === 0 ? t.decor.print : altFill, color: i % 2 === 0 ? ink : altInk, angle: (i % 2 === 0 ? -1 : 1) * 2, pill: true, maxWidth: CONTENT.w / inRow - mm(3) });
  });
  folio(c, s, page, issue, undefined, t.onAccent);
}
