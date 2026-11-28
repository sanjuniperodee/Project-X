import type { DraftContent } from '@px/contracts';

/**
 * Checks a Cover Me draft against the editorial rules of the brief (prompts/glossy-brief.ts): stock phrases and
 * constructions that give machine writing away, quotes that are not in the materials, exclamations, emoji,
 * dash overload, paragraphs that open the same way. Pure: the generator decides what to do with the findings
 * (one round of corrections by the model).
 */
export interface StyleIssue {
  /** Where: "lead", "sections[0]", "cards[2]", "art.horoscope"… */
  field: string;
  /** The offending piece of text, short. */
  excerpt: string;
  problem: string;
}

/** Stock phrases: lower case, matched as substrings of the lower-cased text (`ё` folded to `е`). */
const STOCK_PHRASES = [
  'яркая личность',
  'яркий человек',
  'незаурядн',
  'неординарн',
  'душа компании',
  'душой компании',
  'настоящая находка',
  'настоящий подарок судьбы',
  'с большой буквы',
  'заряжает энергией',
  'заряжает всех',
  'дарит тепло',
  'дарит улыбки',
  'вдохновляет окружающих',
  'вдохновляет всех',
  'источник вдохновения',
  'как никто другой',
  'умеет как никто',
  'особенный человек',
  'удивительн',
  'невероятн',
  'неповторим',
  'уникальн',
  'целеустремлен',
  'жизнелюбив',
  'с горящими глазами',
  'лучик света',
  'лучиком света',
  'жизненный путь',
  'история успеха',
  'глубоко в душе',
  'в самое сердце',
  'оставляет след',
  'говорит сам за себя',
  'говорит само за себя',
  'и это только начало',
  'и это прекрасно',
  'в этом вся она',
  'в этом весь он',
  'поистине',
  'является',
  'осуществля',
  'в рамках',
  'данный момент',
  'вайб',
  'локаци',
  'бэкграунд',
  'дорогой читатель',
  'дорогие читатели',
  'звезды благоволят',
  'вас ждут перемены',
  'все, кто знает',
  'каждый, кто знает',
  'друзья единодушны',
];

const EMOJI = /\p{Extended_Pictographic}/u;
const NOT_JUST = /(?:^|[\s,.;—-])не\s+просто\s+[^.!?]{1,80}?,\s*(?:а|но)\s/iu;
const IS_NOT_IT_IS = /\s—\s*это\s+не\s+[^.!?]{1,60}?,\s*(?:а|это)\s/iu;
const ADJ = '[\\p{L}-]+(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ую|юю)';
const TRIPLE_ADJECTIVES = new RegExp(`(?:^|[\\s(«])${ADJ},\\s+${ADJ}(?:,\\s+|\\s+и\\s+)${ADJ}(?=[\\s.,!?»)]|$)`, 'iu');

/** Words of a text for loose matching: lower case, `ё` folded, punctuation dropped. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function fold(text: string): string {
  return words(text).join(' ');
}

/**
 * True when the quoted text is (nearly) verbatim in the materials: as a whole, or with at most one word in five
 * changed in form (cases, a dropped particle). Quotes of one or two words are names and titles, not checked.
 */
function quotedFrom(quote: string, materials: string, folded: string): boolean {
  const q = words(quote);
  if (q.length <= 2) return true;
  if (folded.includes(q.join(' '))) return true;
  const vocabulary = new Set(words(materials).map((w) => w.slice(0, 5)));
  const known = q.filter((w) => vocabulary.has(w.slice(0, 5))).length;
  return known / q.length >= 0.8 && materials.length > 0;
}

function excerpt(text: string, at: number, length = 70): string {
  const from = Math.max(0, at - 20);
  const piece = text.slice(from, from + length).replace(/\s+/g, ' ').trim();
  return (from > 0 ? '…' : '') + piece + (from + length < text.length ? '…' : '');
}

/** Texts of the draft the model wrote itself, with where they are. The customer's own texts are not in a draft. */
function writtenTexts(draft: DraftContent): Array<{ field: string; text: string; prose: boolean }> {
  const out: Array<{ field: string; text: string; prose: boolean }> = [
    { field: 'title', text: draft.title, prose: false },
    { field: 'lead', text: draft.lead, prose: true },
    ...draft.sections.map((s, i) => ({ field: `sections[${i}] «${s.heading}»`, text: s.body, prose: true })),
    ...draft.cards.map((c, i) => ({ field: `cards[${i}]`, text: `${c.title}. ${c.text}`, prose: false })),
  ];
  const art = draft.art;
  if (art) {
    out.push({ field: 'art.tagline', text: art.tagline, prose: false });
    out.push({ field: 'art.horoscope', text: art.horoscope, prose: true });
    art.rubrics.forEach((r) => out.push({ field: `art.rubrics «${r.rubric}»`, text: `${r.title}. ${r.deck}`, prose: false }));
    art.facts.forEach((fact, i) => out.push({ field: `art.facts[${i}]`, text: fact, prose: false }));
  }
  return out.filter((x) => x.text.trim());
}

/**
 * Findings for a draft. `materials` is the text the model was given (the answers): quotes are checked against it.
 * `loudTitles` allows exclamation marks in titles and cover lines (the tabloid style).
 */
export function checkStyle(draft: DraftContent, materials: string, options: { loudTitles?: boolean } = {}): StyleIssue[] {
  const issues: StyleIssue[] = [];
  const foldedMaterials = fold(materials);
  const materialsLower = materials.toLowerCase().replace(/ё/g, 'е');

  for (const { field, text, prose } of writtenTexts(draft)) {
    const lower = text.toLowerCase().replace(/ё/g, 'е');
    for (const phrase of STOCK_PHRASES) {
      const at = lower.indexOf(phrase);
      // A word the customer used themselves is theirs to keep («уникальный» in an answer is a quote, not a stamp).
      if (at >= 0 && !materialsLower.includes(phrase)) issues.push({ field, excerpt: excerpt(text, at), problem: `штамп «${phrase}»` });
    }
    const notJust = NOT_JUST.exec(text) ?? IS_NOT_IT_IS.exec(text);
    if (notJust) issues.push({ field, excerpt: excerpt(text, notJust.index), problem: 'конструкция «не просто…, а…» / «это не…, это…»' });
    const triple = TRIPLE_ADJECTIVES.exec(text);
    if (triple) issues.push({ field, excerpt: excerpt(text, triple.index), problem: 'три прилагательных подряд' });
    const emoji = EMOJI.exec(text);
    if (emoji) issues.push({ field, excerpt: excerpt(text, emoji.index), problem: 'эмодзи' });
    // Exclamations inside a quote are the speaker's own.
    const unquoted = text.replace(/«[^«»]*»/g, '');
    if (unquoted.includes('!') && (prose || !options.loudTitles)) issues.push({ field, excerpt: excerpt(unquoted, unquoted.indexOf('!')), problem: 'восклицательный знак' });

    for (const match of text.matchAll(/«([^«»]{3,400})»/g)) {
      if (!quotedFrom(match[1]!, materials, foldedMaterials)) {
        issues.push({ field, excerpt: excerpt(text, match.index ?? 0, 90), problem: 'цитата, которой нет в материалах: перескажи без кавычек или процитируй дословно' });
      }
    }

    if (prose) {
      const paragraphs = text.split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
      for (const p of paragraphs) {
        const dashes = p.split(' — ').length - 1;
        if (dashes >= 3) issues.push({ field, excerpt: excerpt(p, p.indexOf(' — ')), problem: `${dashes} тире в одном абзаце` });
      }
      const openings = new Map<string, number>();
      for (const p of paragraphs) {
        const first = words(p)[0];
        if (first && first.length > 2) openings.set(first, (openings.get(first) ?? 0) + 1);
      }
      for (const [word, n] of openings) if (n >= 3) issues.push({ field, excerpt: word, problem: `${n} абзаца начинаются со слова «${word}»` });
    }
  }
  return issues;
}

/** The findings as a list for the correction round of the model. */
export function describeIssues(issues: StyleIssue[]): string {
  return issues.map((x, i) => `${i + 1}. ${x.field}: ${x.problem} — «${x.excerpt}»`).join('\n');
}
