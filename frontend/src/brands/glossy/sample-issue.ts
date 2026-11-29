/**
 * The sample issue shown on the landing: real pages typeset by the layout service
 * (template glossy-magazine@5, style «Глянец») from a demo questionnaire, rasterised from the print PDF.
 * Photos: Unsplash (Unsplash License), one hero where the free photos allow. Regenerate the files when the template
 * changes: `services/layout/scripts/sample.ts <out> --photos <dir> --only glossy`, then the PDF pages at 910×1287.
 */
export interface SamplePage {
  number: number;
  src: string;
  rubric: string;
}

const RUBRICS = [
  'Обложка',
  'Содержание',
  'Письмо редактора',
  'Досье',
  'Большое интервью',
  'Большое интервью',
  'Блиц',
  'Любимое',
  'Что в сумке',
  'Хронология',
  'В цифрах',
  'Плейлист',
  'Гороскоп номера',
  'Факты о герое',
  'Правила жизни',
  'Говорят друзья',
  'Одним словом',
  'Глазами друзей',
  'Тест для гостей',
  'Филворд',
  'Фотосессия',
  'Фотосессия',
  'Письмо герою',
  'Задняя обложка',
];

export const SAMPLE_PAGE_SIZE = { width: 910, height: 1287 };

/**
 * Bump when the files are regenerated: the image optimiser and browsers cache by URL, and the
 * file names stay the same.
 */
const VERSION = 11;

export const SAMPLE_PAGES: SamplePage[] = RUBRICS.map((rubric, i) => ({
  number: i + 1,
  rubric,
  src: `/coverme/issue/${String(i + 1).padStart(2, '0')}.webp?v=${VERSION}`,
}));

export function samplePage(number: number): SamplePage {
  return SAMPLE_PAGES[number - 1]!;
}

/** Pages as a printed magazine opens: the cover alone, pairs of facing pages, the back cover alone. */
export function sampleSpreads(): SamplePage[][] {
  const pages = SAMPLE_PAGES;
  const spreads: SamplePage[][] = [[pages[0]!]];
  for (let i = 1; i < pages.length - 1; i += 2) spreads.push(pages.slice(i, Math.min(i + 2, pages.length - 1)));
  spreads.push([pages.at(-1)!]);
  return spreads;
}

/** The same issue in each style: its cover and three inner pages. */
export const STYLE_PAGES = ['cover', 'tastes', 'numbers', 'rules'] as const;
export function stylePage(style: string, page: (typeof STYLE_PAGES)[number]): string {
  return `/coverme/styles/${style}/${page}.webp?v=${VERSION}`;
}
