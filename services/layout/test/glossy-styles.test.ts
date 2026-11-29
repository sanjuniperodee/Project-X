import type { Draft, LayoutSource } from '@px/contracts';
import { describe, expect, it } from 'vitest';
import { hexToRgb, rgbToHsl, vividColor } from '../src/domain/color';
import { mm } from '../src/domain/document';
import { heroName } from '@px/contracts';
import { FontLibrary } from '../src/infrastructure/fonts';
import { glossyTemplate } from '../src/templates/glossy';
import { GLOSSY_STYLES, themeFor } from '../src/templates/glossy-themes';
import type { PhotoLibrary } from '../src/templates';
import * as f from './fixtures/materials';

const fonts = new FontLibrary();
const DEEP_RED = '#6f0117';
/** Portraits; the cover photo carries a vivid red, like a red sweater. */
const photos: PhotoLibrary = {
  get: (ref) => ({ key: `${ref.id}.jpg`, width: 900, height: 1200, ...(ref.id === 'cover0' ? { vivid: DEEP_RED } : {}) }),
};

function build(source: LayoutSource, draft: Draft = f.glossyDraft) {
  return glossyTemplate.build({ product: f.products.glossy, source, draft, photos }, fonts);
}

function withStyle(style: string): LayoutSource {
  const source = f.glossySource();
  return { ...source, answers: { ...source.answers, hero: { ...source.answers.hero, tone: style } } };
}

function texts(doc: ReturnType<typeof build>, kind?: string) {
  return doc.pages
    .filter((p) => !kind || p.kind === kind)
    .flatMap((p) => p.elements.flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : [])))
    .join(' ');
}

describe('Cover Me styles', () => {
  it.each(GLOSSY_STYLES)('builds the full issue in the %s style', (style) => {
    const doc = build(withStyle(style));
    expect(doc.pages).toHaveLength(24);
    expect(doc.pages[0]!.kind).toBe('cover');
    expect(doc.pages.at(-1)!.kind).toBe('back');
    expect(doc.template).toBe('glossy-magazine@5');
  });

  it('sets each style in its own typefaces and colours', () => {
    const coverFonts = (style: string) => {
      const cover = build(withStyle(style)).pages[0]!;
      return new Set(cover.elements.flatMap((e) => (e.type === 'text' ? e.lines.flatMap((l) => l.pieces.map((p) => p.font)) : [])));
    };
    expect(coverFonts('tabloid')).toContain('dela-400');
    expect(coverFonts('tender')).toContain('cormorant-300-italic');
    expect(coverFonts('noir')).toContain('cormorant-600');
    expect(build(withStyle('noir')).pages[2]!.background).toBe(themeFor('noir').paper);
  });

  it('takes the accent of Глянец from the cover photo and keeps the tabloid red', () => {
    const vogue = themeFor('vogue', DEEP_RED);
    expect(vogue.accent).not.toBe(themeFor('vogue').accent);
    const hue = rgbToHsl(hexToRgb(vogue.accent)).h;
    expect(hue > 330 || hue < 15).toBe(true); // still red
    expect(themeFor('tabloid', DEEP_RED).accent).toBe(themeFor('tabloid').accent);
    // The words page is set on the issue's accent.
    expect(build(withStyle('vogue')).pages.find((p) => p.kind === 'words')!.background).toBe(vogue.accent);
  });

  it('uses the AI art direction: personal rubric titles, tagline and a horoscope page', () => {
    const draft: Draft = {
      ...f.glossyDraft,
      art: {
        tagline: 'Женщина, которая доходит до озера',
        horoscope: 'Стрелец, этот год ваш. Только не опаздывайте на плов.',
        rubrics: [{ rubric: 'rules', title: 'Кодекс Айгерим', deck: 'Шесть правил без исключений' }],
        facts: [],
        quiz: [],
        hero: { kind: '', genitive: '', dative: '', accusative: '', prepositional: '' }, highlights: [],
      },
    };
    const doc = build(withStyle('vogue'), draft);
    expect(texts(doc, 'rules')).toContain('Кодекс');
    expect(texts(doc, 'cover').toLowerCase()).toContain('озера');
    expect(doc.pages.map((p) => p.kind)).toContain('horoscope');
    expect(texts(doc, 'horoscope')).toContain('Стрелец');
    // Without the AI the template titles rubrics with the answers themselves, not with stock phrases.
    expect(build(withStyle('vogue')).pages.map((p) => p.kind)).not.toContain('horoscope');
    expect(texts(build(withStyle('vogue')), 'tastes')).toContain('Мамин бешбармак');
  });
});

describe('Cover Me portrait covers', () => {
  /** A head-and-shoulders outline with room above the head. */
  const silhouette = (top: number) => ({
    outline: [0.3, 1, 0.32, 0.55, 0.38, top + 0.05, 0.5, top, 0.62, top + 0.05, 0.68, 0.55, 0.7, 1],
    box: { x: 0.3, y: top, w: 0.4, h: 1 - top },
    head: { top, cx: 0.5, width: 0.2, height: 0.2 },
    area: 0.35,
  });
  const traced = (top: number): PhotoLibrary => ({
    get: (ref) => ({ key: `${ref.id}.jpg`, width: 3000, height: 4000, ...(ref.id === 'cover0' ? { silhouette: silhouette(top) } : {}) }),
  });
  const cover = (style: string, library: PhotoLibrary) =>
    glossyTemplate.build({ product: f.products.glossy, source: withStyle(style), draft: f.glossyDraft, photos: library }, fonts).pages[0]!;
  const cutouts = (page: ReturnType<typeof cover>) => page.elements.filter((e) => e.type === 'image' && e.cutout);

  it.each(['vogue', 'tabloid', 'noir'])('puts the head in front of the masthead in the %s style', (style) => {
    const page = cover(style, traced(0.12));
    const [cutout] = cutouts(page);
    expect(cutout).toBeDefined();
    const photo = page.elements.find((e) => e.type === 'image' && !e.cutout)!;
    // Same placement as the photo below, drawn after the masthead.
    expect(cutout!.type === 'image' && photo.type === 'image' && cutout!.crop).toEqual(photo.type === 'image' && photo.crop);
    const masthead = page.elements.findIndex((e) => e.type === 'text' && e.lines[0]!.pieces.some((p) => /cover/i.test(p.text)));
    expect(page.elements.indexOf(cutout!)).toBeGreaterThan(masthead);
    // The head top lands inside the masthead band.
    if (cutout!.type === 'image') {
      const headTop = cutout!.crop!.y + 0.12 * cutout!.crop!.h;
      expect(headTop).toBeGreaterThan(mm(15));
      expect(headTop).toBeLessThan(mm(40));
      expect(cutout!.cutout!.overlays!.length).toBeGreaterThan(0);
    }
  });

  it('keeps the tender print calm and gives up the cut-out without headroom', () => {
    expect(cutouts(cover('tender', traced(0.12)))).toHaveLength(0);
    // A head touching the top edge of the photo would show a flat cut in the masthead.
    expect(cutouts(cover('vogue', traced(0)))).toHaveLength(0);
  });

  it('keeps cover lines and the burst off the face', () => {
    const page = cover('tabloid', traced(0.12));
    const photo = page.elements.find((e) => e.type === 'image' && !e.cutout)!;
    if (photo.type !== 'image') throw new Error('no photo');
    const headLeft = photo.crop!.x + (0.5 - 0.1) * photo.crop!.w;
    const headBottom = photo.crop!.y + (0.12 + 0.2) * photo.crop!.h;
    // Cover-line bars (the barcode below the name is black too).
    const bars = page.elements.filter((e) => e.type === 'rect' && e.fill === '#000000' && e.box.y < mm(200));
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) if (bar.type === 'rect') expect(bar.box.x + bar.box.w).toBeLessThanOrEqual(headLeft);
    const burst = page.elements.find((e) => e.type === 'path');
    if (burst?.type === 'path') {
      const ys = burst.d.match(/-?\d+\.\d+/g)!.map(Number).filter((_, i) => i % 2 === 1);
      expect(Math.min(...ys)).toBeGreaterThan(headBottom);
    }
  });

  it('lays out a photo without a silhouette as before', () => {
    expect(cutouts(cover('vogue', photos))).toHaveLength(0);
  });
});

describe('Cover Me back cover', () => {
  it('prints a QR code to the online issue, or the barcode without one', () => {
    const source = { ...withStyle('vogue'), issueUrl: 'https://coverme.kz/issue/Xq3vK9pLmN2rT8wY4zBc' };
    const back = build(source).pages.at(-1)!;
    expect(back.kind).toBe('back');
    expect(back.elements.some((e) => e.type === 'path' && e.d.length > 1000)).toBe(true);
    expect(texts({ pages: [back] } as ReturnType<typeof build>).toLowerCase()).toContain('листайте номер онлайн');
    const plain = build(withStyle('vogue')).pages.at(-1)!;
    expect(plain.elements.some((e) => e.type === 'path')).toBe(false);
  });
});

describe('vivid colour of a photo', () => {
  it('finds the red of a sweater and ignores skin and greys', () => {
    const pixels = new Uint8Array(100 * 4);
    for (let i = 0; i < 100; i++) {
      const rgb = i < 40 ? [140, 10, 30] : i < 70 ? [224, 172, 140] : [120, 120, 120];
      pixels.set([...rgb, 255], i * 4);
    }
    const color = vividColor(pixels)!;
    expect(color.h > 330 || color.h < 10).toBe(true);
  });

  it('returns nothing for a black-and-white photo', () => {
    const pixels = new Uint8Array(100 * 4);
    for (let i = 0; i < 100; i++) pixels.set([i * 2, i * 2, i * 2, 255], i * 4);
    expect(vividColor(pixels)).toBeNull();
  });
});

describe('Cover Me editorial details', () => {
  it('opens articles with a drop cap in «Глянец», not in «Таблоид»', () => {
    const capped = (style: string) =>
      build(withStyle(style))
        .pages.filter((p) => p.kind === 'article')
        .flatMap((p) => p.elements)
        .some((e) => e.type === 'text' && e.lines.length === 1 && e.lines[0]!.style.size > 40 && /^\p{Lu}$/u.test(e.lines[0]!.pieces[0]?.text ?? ''));
    expect(capped('vogue')).toBe(true);
    expect(capped('tabloid')).toBe(false);
  });

  it('sets «Глянец» running text in the book serif and kickers in ink', () => {
    const doc = build(withStyle('vogue'));
    const lines = doc.pages.flatMap((p) => p.elements).flatMap((e) => (e.type === 'text' ? e.lines : []));
    expect(lines.some((l) => l.style.font === 'literata-400')).toBe(true);
    expect(lines.some((l) => l.style.font === 'bodoni-700')).toBe(true);
    expect(themeFor('vogue').kickerColor).toBe('ink');
  });
});

describe('Cover Me scrapbook details', () => {
  const flat = (doc: ReturnType<typeof build>, kind: string) => {
    const walk = (elements: ReturnType<typeof build>['pages'][number]['elements']): typeof elements => elements.flatMap((e) => (e.type === 'group' ? [e, ...walk(e.elements)] : [e]));
    return doc.pages.filter((p) => p.kind === kind).flatMap((p) => walk(p.elements));
  };
  const words = (elements: ReturnType<typeof flat>) => elements.flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : [])).join(' ');

  it.each(GLOSSY_STYLES)('sets the editor’s letter with an editorial portrait, script signature and masthead (%s)', (style) => {
    const letter = flat(build(withStyle(style)), 'letter');
    // Clean straight portrait (no tilted polaroid) alongside the letter text.
    const tiltedPhotos = letter.filter((e) => e.type === 'group' && e.rotate !== 0 && e.elements.some((x) => x.type === 'image'));
    expect(tiltedPhotos).toHaveLength(0);
    expect(letter.some((e) => e.type === 'image')).toBe(true);
    // Editorial script signature and proper masthead colophon.
    const text = words(letter).toLowerCase();
    expect(text).toContain('редакция cover me');
    expect(text).toContain('над номером работали');
    expect(text).toContain('о выпуске');
  });

  it('sets «Тогда» and «Сейчас» as a split-page editorial comparison with year numerals (no polaroids)', () => {
    const page = flat(build(withStyle('vogue')), 'then-now');
    const tiltedPrints = page.filter((e) => e.type === 'group' && e.rotate !== 0 && e.elements.some((x) => x.type === 'image'));
    expect(tiltedPrints).toHaveLength(0);
    const images = page.filter((e) => e.type === 'image');
    expect(images).toHaveLength(2);
    expect(words(page)).toContain('Тогда');
    expect(words(page)).toContain('Сейчас');
    expect(words(page)).toContain('1996');
    expect(words(page)).toContain('2026');
  });

  it('prints the age on the cover of a birthday issue and not otherwise', () => {
    expect(words(flat(build(withStyle('vogue')), 'cover'))).toContain('30 BIRTHDAY EDITION');
    const source = withStyle('vogue');
    const plain = { ...source, answers: { ...source.answers, hero: { ...source.answers.hero, occasion: 'just-because' } } };
    expect(words(flat(build(plain), 'cover'))).not.toContain('EDITION');
  });

  it('gives each style its own sticker and is the same on every build', () => {
    expect(GLOSSY_STYLES.map((style) => themeFor(style).decor.motif)).toEqual(['kiss', 'star', 'sparkle', 'sparkle']);
    expect(JSON.stringify(build(withStyle('tender')).pages)).toBe(JSON.stringify(build(withStyle('tender')).pages));
  });
});

describe('Cover Me collage pages', () => {
  type El = ReturnType<typeof build>['pages'][number]['elements'][number];
  const open = (list: El[]): El[] => list.flatMap((e) => (e.type === 'group' ? open(e.elements) : [e]));
  const page = (doc: ReturnType<typeof build>, kind: string) => open(doc.pages.find((p) => p.kind === kind)!.elements);
  const words = (list: El[]) => list.flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : [])).join(' ');

  it.each(GLOSSY_STYLES)('features one favourite and prints every supplied value (%s)', (style) => {
    const source = withStyle(style);
    const doc = build(source);
    const text = words(page(doc, 'tastes')).toLowerCase();
    const marks = ['сейчас играет', 'кино · билет'].filter(mark => text.includes(mark));
    expect(marks).toEqual([style === 'tabloid' ? 'кино · билет' : 'сейчас играет']);
    for (const value of Object.values(source.answers.favorites!)) expect(text).toContain(String(value).toLowerCase());
  });

  it.each(GLOSSY_STYLES)('composes short «Любимое» (3 short answers) across the full page (%s)', (style) => {
    const base = withStyle(style);
    const source: LayoutSource = {
      ...base,
      answers: { ...base.answers, favorites: { food: 'Бешбармак', drink: 'Флэт уайт', phrase: 'Поехали!' } },
    };
    const doc = build(source);
    expect(doc.pages).toHaveLength(24);
    const tastes = page(doc, 'tastes');
    const text = words(tastes).toLowerCase();
    for (const value of ['бешбармак', 'флэт уайт', 'поехали']) expect(text).toContain(value);
    // The lower rows reach near the bottom margin (closing hairline at A4.h - BOTTOM).
    const maxLineY = Math.max(...tastes.filter((e) => e.type === 'line').map((e) => (e.type === 'line' ? e.to.y : 0)));
    expect(maxLineY).toBeGreaterThan(mm(265));
  });

  it('uses full-width type for a pair of numbers and keeps both captions', () => {
    const source = withStyle('vogue');
    const facts = [{ value: '17', label: 'стран' }, { value: '1 200 000', label: 'шагов по горам' }];
    const doc = build({ ...source, answers: { ...source.answers, numbers: { facts } } });
    expect(doc.pages).toHaveLength(24);
    const numbers = page(doc, 'numbers');
    expect(numbers.some(e => e.type === 'image')).toBe(false);
    for (const fact of facts) {
      expect(words(numbers)).toContain(fact.value);
      expect(words(numbers)).toContain(fact.label);
    }
  });

  it('keeps dates written with a season in chronological order and prints the attached photo', () => {
    const source = withStyle('vogue');
    const events = [
      { year: '2018', title: 'Получила диплом' },
      { year: '1996', title: 'Родилась в Караганде' },
      { year: 'Осень 2014', title: 'Первый курс', photo: [{ id: 'autumn', url: '/api/media/files/autumn.jpg' }] },
    ];
    const timeline = page(build({ ...source, answers: { ...source.answers, timeline: { events } } }), 'timeline');
    expect(words(timeline)).toMatch(/Родилась в Караганде.*Первый курс.*Получила диплом/);
    expect(timeline.filter(e => e.type === 'image').map(e => e.photo.key)).toEqual(['autumn.jpg']);
  });

  it('frames portraits on «Цифры» and «Одним словом» without cutting them out', () => {
    const plain = build(withStyle('vogue'));
    const used = new Set<string>();
    for (const kind of ['numbers', 'words']) {
      const figures = page(plain, kind).filter((e) => e.type === 'image');
      expect(figures).toHaveLength(1);
      const figure = figures[0]!;
      expect(figure.type === 'image' && (figure.cutout ?? figure.clip)).toBeFalsy();
      // A different photo on each page.
      const key = (figure as { photo: { key: string } }).photo.key;
      expect(used.has(key)).toBe(false);
      used.add(key);
    }
    const silhouette = { outline: [0.3, 1, 0.35, 0.3, 0.5, 0.12, 0.65, 0.3, 0.7, 1], box: { x: 0.3, y: 0.12, w: 0.4, h: 0.88 }, head: { top: 0.12, cx: 0.5, width: 0.2, height: 0.2 }, area: 0.3 };
    const traced: PhotoLibrary = { get: (ref) => ({ key: `${ref.id}.jpg`, width: 900, height: 1200, ...(ref.id === 'cover0' || ref.id === 'g1' ? { silhouette } : {}) }) };
    const doc = glossyTemplate.build({ product: f.products.glossy, source: withStyle('vogue'), draft: f.glossyDraft, photos: traced }, fonts);
    // Only the cover lifts the hero out of the photo; the collage frames its photo on the person.
    const cutouts = doc.pages.filter((p) => p.kind !== 'cover').flatMap((p) => p.elements).filter((e) => e.type === 'image' && e.cutout);
    expect(cutouts).toEqual([]);
    const numbers = page(doc, 'numbers').find((e) => e.type === 'image') as { photo: { key: string }; box: { x: number; w: number }; crop: { x: number; w: number } };
    expect(numbers.photo.key).not.toBe('cover0.jpg');
    const personCentre = numbers.crop.x + numbers.crop.w * 0.5;
    expect(Math.abs(personCentre - (numbers.box.x + numbers.box.w / 2))).toBeLessThan(1);
  });

  it('sets every friend’s word on a label and gives each short rule its own numbered block', () => {
    const doc = build(withStyle('tender'));
    expect(words(page(doc, 'words'))).toContain('УРАГАН');
    expect(words(page(doc, 'words'))).toContain('— Әсел Нұрланқызы');
    const text = words(page(doc, 'rules'));
    expect(text).toMatch(/01 Никогда не опаздывать на плов 02 Говорить правду, даже когда неудобно 03 Каждое лето — новые горы/);
  });
});

describe('Cover Me games for the guests', () => {
  type El = ReturnType<typeof build>['pages'][number]['elements'][number];
  const open = (list: El[]): El[] => list.flatMap((e) => (e.type === 'group' ? [e, ...open(e.elements)] : [e]));
  const lines = (list: El[]) => open(list).flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : []));

  it('asks a quiz from the answers: three options each, the right one among them, the key upside down', () => {
    const doc = build(withStyle('vogue'));
    const quiz = doc.pages.find((p) => p.kind === 'quiz')!;
    const text = lines(quiz.elements).join(' | ');
    expect(text).toContain('ТЕСТ');
    // The hero's own answers are among the options.
    expect(text).toMatch(/Флэт уайт на овсяном|Кок-Жайляу на рассвете|Мамин бешбармак|Стрелец|Алматы/);
    const key = open(quiz.elements).find((e) => e.type === 'group' && e.rotate === 180);
    expect(key && lines([key]).join(' ')).toMatch(/^Ответы: 1 — [АБВ]/);
    // The same on every build.
    expect(JSON.stringify(build(withStyle('vogue')).pages.find((p) => p.kind === 'quiz'))).toBe(JSON.stringify(quiz));
  });

  it('hides words of the hero’s life in a word search and lists exactly the ones that are in the square', async () => {
    const { wordSearch } = await import('../src/templates/glossy-games');
    const words = ['АЙГЕРИМ', 'АЛМАТЫ', 'УРАГАН', 'СТЕНА', 'БЕШБАРМАК'];
    const { grid, placed } = wordSearch(words, 11, 'seed');
    expect(placed).toEqual(words);
    const found = (word: string) => {
      const letters = [...word];
      for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1]] as const) if (letters.every((ch, i) => grid[y + dy * i]?.[x + dx * i] === ch)) return true;
      return false;
    };
    for (const word of words) expect(found(word)).toBe(true);
    expect(grid.flat().every((ch) => ch.length === 1)).toBe(true);
    const doc = build(withStyle('tabloid'));
    expect(lines(doc.pages.find((p) => p.kind === 'puzzle')!.elements).join(' ')).toContain('АЙГЕРИМ');
  });

  it('gives the games up first when the issue is too full, without a warning', () => {
    const full = f.glossyFullSource();
    const doc = build({ ...full, formatId: 'a4-24' });
    expect(doc.pages).toHaveLength(24);
    expect(doc.pages.some((p) => p.kind === 'quiz' || p.kind === 'puzzle')).toBe(false);
    expect(doc.warnings.join(' ')).not.toContain('Игры для гостей');
  });
});

describe('Cover Me games: the AI quiz and the words of the search', () => {
  it('prints the AI’s quiz when it is sound and falls back to the answers when it is not', () => {
    const quiz = Array.from({ length: 5 }, (_, i) => ({ question: `Вопрос ИИ ${i + 1}?`, options: [`Верно ${i}`, `Мимо ${i}`, `Совсем мимо ${i}`], answer: i % 3 }));
    const text = (art: object) =>
      build(withStyle('vogue'), { ...f.glossyDraft, art: { rubrics: [], tagline: '', horoscope: '', facts: [], quiz: [], hero: { kind: '', genitive: '', dative: '', accusative: '', prepositional: '' }, highlights: [], ...art } })
        .pages.find((p) => p.kind === 'quiz')!
        .elements.flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : []))
        .join(' | ');
    expect(text({ quiz })).toContain('Совсем мимо 4');
    // Two options instead of three: not a quiz the page can print.
    const broken = quiz.map((q) => ({ ...q, options: q.options.slice(0, 2) }));
    expect(text({ quiz: broken })).not.toContain('Вопрос ИИ');
  });

  it('takes whole words and the longest word of a short favourite into the word search, never fragments', async () => {
    const { puzzleWords } = await import('../src/templates/glossy-games');
    const { Composer } = await import('../src/templates/template');
    const source = withStyle('vogue');
    const photos: PhotoLibrary = { get: (ref) => ({ key: `${ref.id}.jpg`, width: 900, height: 1200 }) };
    const c = new Composer({ product: f.products.glossy, source, draft: f.glossyDraft, photos }, fonts);
    const words = puzzleWords(c, { hero: 'Айгерим', name: heroName('Айгерим', 'she'), occasion: '', eventDate: '', month: '', templateDraft: false, art: undefined }, ['Ураган', 'Стена']);
    expect(words.slice(0, 4)).toEqual(['АЙГЕРИМ', 'АЛМАТЫ', 'УРАГАН', 'СТЕНА']);
    expect(words).toContain('СМЕЛАЯ');
    expect(words).toContain('БЕШБАРМАК');
    expect(words).not.toContain('МАМИН');
    expect(words).not.toContain('ФЛЭТ');
  });
});

describe('Cover Me pages of one idea and restraint', () => {
  const facts = ['Пьёт кофе стоя', 'Всем пишет голосовыми', 'Говорит «короче» перед самой длинной историей', 'Сова, которая притворяется жаворонком', 'Опаздывает везде, кроме плова', 'Пробежала марафон в 2024 году'];
  const full = (): LayoutSource => {
    const source = f.glossyFullSource();
    return { ...source, answers: { ...source.answers, favorites: { ...source.answers.favorites, playlist: 'Ninety One — Mooz\nЗемфира — Хочешь?' } } };
  };
  const draft: Draft = { ...f.glossyDraft, art: { rubrics: [], tagline: '', horoscope: '', facts, quiz: [], hero: { kind: '', genitive: '', dative: '', accusative: '', prepositional: '' }, highlights: [] } };
  const deep = (list: ReturnType<typeof build>['pages'][number]['elements']): typeof list => list.flatMap((e) => (e.type === 'group' ? [e, ...deep(e.elements)] : [e]));

  it('sets the bag, the playlist and the facts from the answers, and the blitz does not repeat the bag', () => {
    const doc = build(full(), draft);
    const kinds = doc.pages.map((p) => p.kind);
    for (const kind of ['bag', 'playlist', 'facts']) expect(kinds).toContain(kind);
    expect(texts(doc, 'bag')).toContain('Гигиеничка');
    expect(texts(doc, 'blitz')).not.toContain('курт');
    expect(texts(doc, 'playlist')).toContain('Mooz');
    expect(texts(doc, 'playlist')).toContain('Ах, какая женщина');
    expect(texts(doc, 'facts')).toContain('Всем пишет голосовыми');
  });

  it('leaves a page of one idea out when its answers are too thin', () => {
    const doc = build(withStyle('vogue'));
    for (const kind of ['bag', 'playlist', 'facts']) expect(doc.pages.map((p) => p.kind)).not.toContain(kind);
  });

  it('keeps decoration to accents: no stickers in «Глянец», a few in «Нежность», no template captions', () => {
    const paths = (doc: ReturnType<typeof build>) => doc.pages.flatMap((p) => deep(p.elements)).filter((e) => e.type === 'path' && e.fill && !e.stroke).length;
    const vogue = build(full(), draft);
    const tender = build({ ...full(), answers: { ...full().answers, hero: { ...full().answers.hero, tone: 'tender' } } }, draft);
    expect(texts(vogue)).not.toMatch(/сохранить навсегда|на память|в рамку|вот это взгляд/);
    // Glows are gone: no blurred ellipses anywhere.
    expect(vogue.pages.flatMap((p) => deep(p.elements)).some((e) => e.type === 'ellipse' && e.glow)).toBe(false);
    expect(paths(tender)).toBeGreaterThan(0);
    // The script face: at most 2 places per issue (editor's letter signature and interview opener).
    const scripts = (doc: ReturnType<typeof build>, font: string) => doc.pages.filter((p) => deep(p.elements).some((e) => e.type === 'text' && e.lines.some((l) => l.style.font === font))).length;
    expect(scripts(vogue, 'greatvibes-400')).toBeLessThanOrEqual(2);
    expect(scripts(tender, 'greatvibes-400')).toBeLessThanOrEqual(2);
  });

  it.each(GLOSSY_STYLES)('keeps script to at most 2 pages, enforces rhythm, and establishes cover line hierarchy (%s)', (style) => {
    const source = { ...full(), answers: { ...full().answers, hero: { ...full().answers.hero, tone: style } } };
    const doc = build(source, draft);
    const theme = themeFor(style, DEEP_RED);
    expect(doc.pages).toHaveLength(36);
    // Script font appears on at most 2 pages (editor's letter + interview opener) when distinct from the handwriting face.
    if (theme.fonts.script !== theme.fonts.hand) {
      const scriptPages = doc.pages.filter((p) =>
        deep(p.elements).some((e) => e.type === 'text' && e.lines.some((l) => l.style.font === theme.fonts.script)),
      );
      expect(scriptPages.length).toBeLessThanOrEqual(2);
    }
    // No two dark/accent colour-field pages sit back-to-back (full-bleed photo pages use t.shadow as fallback bg).
    const isFullPhoto = (p: (typeof doc.pages)[number]) =>
      p.kind === 'spread' || p.elements.some((e) => e.type === 'image' && e.box.w >= p.size.w && e.box.h >= p.size.h);
    const isLoudBg = (p: (typeof doc.pages)[number]) => !isFullPhoto(p) && (p.background === theme.dark || p.background === theme.accent);
    for (let i = 1; i < doc.pages.length; i++) {
      expect(isLoudBg(doc.pages[i - 1]!) && isLoudBg(doc.pages[i]!)).toBe(false);
    }
    // Cover line hierarchy: the first cover line is noticeably larger than the second.
    const cover = doc.pages[0]!;
    const lineSize = (needle: string) => {
      const el = cover.elements.find((e) => e.type === 'text' && e.lines.some((l) => l.pieces.map((x) => x.text).join('').toLowerCase().includes(needle)));
      return el?.type === 'text' ? el.lines[0]!.style.size : 0;
    };
    const mainSize = lineSize('кофейни') || lineSize('секрет');
    const secondSize = lineSize('правила');
    expect(mainSize).toBeGreaterThan(secondSize * 1.3);
  });
});

describe('Cover Me front pages (Stage 2 variants)', () => {
  type El = ReturnType<typeof build>['pages'][number]['elements'][number];
  const deep = (list: El[]): El[] => list.flatMap((e) => (e.type === 'group' ? [e, ...deep(e.elements)] : [e]));
  const pageText = (page: ReturnType<typeof build>['pages'][number]) =>
    deep(page.elements)
      .flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : []))
      .join(' ');

  it('switches contents between split portrait (≤10 entries), 2-column showcase (>10 entries), and typographic index (no photo)', () => {
    // 24p standard fixture has ≤10 entries with portrait photo → split portrait (photo spans full page height).
    const compact = build(withStyle('vogue'));
    const compactContents = compact.pages.find((p) => p.kind === 'contents')!;
    const compactImg = deep(compactContents.elements).find((e) => e.type === 'image');
    expect(compactImg?.type === 'image' && compactImg.box.h).toBeGreaterThan(mm(250));

    // 36p full issue has >10 entries → top editorial photo band + 2-column directory covering every rubric.
    const rich = build(f.glossyFullSource());
    const richContents = rich.pages.find((p) => p.kind === 'contents')!;
    const richImg = deep(richContents.elements).find((e) => e.type === 'image');
    expect(richImg?.type === 'image' && richImg.box.h).toBeLessThan(mm(140));
    expect(pageText(richContents)).toContain('Письмо герою');

    // No photos → pure typographic index with large graphic numeral.
    const base = withStyle('noir');
    const noPhoto: LayoutSource = { ...base, answers: { ...base.answers, photos: { cover: [], gallery: [] } } };
    const typo = build(noPhoto);
    const typoContents = typo.pages.find((p) => p.kind === 'contents')!;
    expect(deep(typoContents.elements).some((e) => e.type === 'image')).toBe(false);
    expect(pageText(typoContents)).toContain('30');
  });

  it('sets short editor’s letters beside a big portrait and long letters in two balanced columns without clipping', () => {
    const longLead = Array(4)
      .fill(
        'Этот номер мы собирали три недели втайне от Айгерим: сверяли даты, перебирали старые фотографии, спорили с братом о том, кто кого учил кататься на велосипеде, и бережно записывали каждую историю друзей.',
      )
      .join('\n\n') + '\n\nФинальная фраза письма без обрезки.';
    const doc = build(withStyle('tender'), { ...f.glossyDraft, lead: longLead });
    const letter = doc.pages.find((p) => p.kind === 'letter')!;
    const text = pageText(letter);
    expect(text).toContain('Финальная фраза письма без обрезки.');
    expect(text.toLowerCase()).toContain('над номером работали');
    // Two columns: body text elements start at two distinct x positions (left and right column).
    const bodyXs = new Set(
      deep(letter.elements)
        .filter((e) => e.type === 'text' && e.lines.length >= 2 && e.lines[0]!.style.size >= 8 && e.lines[0]!.style.size <= 13)
        .map((e) => Math.round((e as { x: number }).x)),
    );
    expect(bodyXs.size).toBeGreaterThanOrEqual(2);
  });

  it('adapts dossier layout by photo orientation and field count', () => {
    // Rich portrait dossier: top-left portrait + full-width bottom grid (folio sits on background, not overlapping full-height photo).
    const fullDoc = build(withStyle('vogue'));
    const fullDossier = fullDoc.pages.find((p) => p.kind === 'dossier')!;
    const fullImg = deep(fullDossier.elements).find((e) => e.type === 'image');
    expect(fullImg?.type === 'image' && fullImg.box.h).toBeLessThan(mm(170));
    expect(pageText(fullDossier)).toContain('Объехать Казахстан на автодоме');

    // Landscape dossier photo → full-bleed horizontal photo banner above the data grid.
    const landPhotos: PhotoLibrary = { get: (ref) => ({ key: `${ref.id}.jpg`, width: 1600, height: 900 }) };
    const landDoc = glossyTemplate.build({ product: f.products.glossy, source: withStyle('tabloid'), draft: f.glossyDraft, photos: landPhotos }, fonts);
    const landDossier = landDoc.pages.find((p) => p.kind === 'dossier')!;
    const landImg = deep(landDossier.elements).find((e) => e.type === 'image');
    expect(landImg?.type === 'image' && landImg.box.w).toBeGreaterThan(mm(200));
  });

  it('adapts interview density by text length and uses verbatim hero pull quotes', () => {
    // Short interview (<850 chars): single wide reading column + verbatim pull quote.
    const shortDraft: Draft = {
      ...f.glossyDraft,
      sections: [{ heading: 'Большое интервью', body: 'Короткий лид.\n\nОткрыла кофейню в 25 лет и собрала команду из восьми человек.' }],
    };
    const shortDoc = build(withStyle('vogue'), shortDraft);
    expect(shortDoc.pages).toHaveLength(24);
    const shortArticle = shortDoc.pages.filter((p) => p.kind === 'article');
    expect(shortArticle.map(pageText).join(' ')).toContain('Если страшно — значит, надо делать');

    // Long interview (>2600 chars): 3-column layout + continuation page with second verbatim quote.
    const para =
      'В пятницу её уволили из банка, а в понедельник она уже искала помещение под кофейню. Сейчас у неё своя команда из восьми человек, утренняя очередь за флэт уайтом и правило никогда не опаздывать на плов.';
    const longDraft: Draft = {
      ...f.glossyDraft,
      sections: [{ heading: 'Большое интервью', body: Array(16).fill(para).join('\n\n') }],
    };
    const longDoc = build(f.glossyFullSource(), longDraft);
    expect(longDoc.pages).toHaveLength(36);
    const longArticles = longDoc.pages.filter((p) => p.kind === 'article');
    expect(longArticles.length).toBeGreaterThanOrEqual(3); // opener + ≥2 text pages
    const allArticleText = longArticles.map(pageText).join(' ');
    expect(allArticleText).toContain('Если страшно — значит, надо делать');
    expect(allArticleText).toContain('Ну давайте уже!');
  });
});

describe('Cover Me Stage 3 back-of-issue compositions', () => {
  type El = ReturnType<typeof build>['pages'][number]['elements'][number];
  const deep = (list: El[]): El[] => list.flatMap((e) => (e.type === 'group' ? [e, ...deep(e.elements)] : [e]));
  const pageText = (page: ReturnType<typeof build>['pages'][number]) =>
    deep(page.elements)
      .flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join('')) : []))
      .join(' ');

  it('adapts «Тогда и сейчас» across 1 / 2 / 4+ childhood photos and missing current portrait without polaroids', () => {
    const base = withStyle('vogue');
    const photo = (id: string) => ({ id, url: `/api/media/files/${id}.jpg` });
    // 2 childhood photos: both childhood photos + current portrait placed directly on then-now (3 images, no album).
    const twoKids = build({
      ...base,
      answers: { ...base.answers, photos: { ...base.answers.photos, childhood: [photo('k0'), photo('k1')] } },
    });
    expect(twoKids.pages).toHaveLength(24);
    const tnTwo = twoKids.pages.find((p) => p.kind === 'then-now')!;
    expect(deep(tnTwo.elements).filter((e) => e.type === 'image')).toHaveLength(3);
    expect(twoKids.pages.some((p) => p.kind === 'album')).toBe(false);

    // No spare current portrait (only cover + childhood): renders childhood-only editorial without duplicating cover.
    const noCurrent = build({
      ...base,
      answers: { ...base.answers, photos: { cover: [photo('cover0')], childhood: [photo('k0')], gallery: [] } },
    });
    expect(noCurrent.pages).toHaveLength(24);
    const tnSolo = noCurrent.pages.find((p) => p.kind === 'then-now')!;
    expect(deep(tnSolo.elements).filter((e) => e.type === 'image')).toHaveLength(1);

    // 5 childhood photos (36p full source): split then-now + straight editorial album grid (no tilted groups).
    const fullDoc = build(f.glossyFullSource());
    expect(fullDoc.pages).toHaveLength(36);
    const album = fullDoc.pages.find((p) => p.kind === 'album')!;
    expect(deep(album.elements).some((e) => e.type === 'group' && e.rotate !== 0)).toBe(false);
    expect(deep(album.elements).filter((e) => e.type === 'image')).toHaveLength(4);
  });

  it('replaces tilted pill labels on «Одним словом» and «Найди слова» with clean typographic layouts across 2 and 7 words', () => {
    const base = withStyle('vogue');
    const twoDoc = build(base);
    const wordsTwo = twoDoc.pages.find((p) => p.kind === 'words')!;
    const puzzleTwo = twoDoc.pages.find((p) => p.kind === 'puzzle')!;
    // Zero tilted groups on words or puzzle pages.
    expect(wordsTwo.elements.some((e) => e.type === 'group')).toBe(false);
    expect(puzzleTwo.elements.some((e) => e.type === 'group')).toBe(false);
    // 7 friends → strict 2-column typographic grid printing every word and attribution.
    const seven = build({
      ...base,
      contributions: Array.from({ length: 7 }, (_, i) => ({
        id: `f${i}`,
        authorName: `Друг ${i + 1}`,
        answers: { insight: { relation: 'Друг', oneWord: `Слово${i + 1}`, story: 'Короткая история.', wish: 'Удачи!', photos: [] } },
        createdAt: `2026-11-0${i + 1}T10:00:00.000Z`,
      })),
    });
    expect(seven.pages).toHaveLength(24);
    const wordsSeven = seven.pages.find((p) => p.kind === 'words')!;
    expect(wordsSeven.elements.some((e) => e.type === 'group')).toBe(false);
    for (let i = 1; i <= 7; i++) expect(pageText(wordsSeven)).toContain(`СЛОВО${i}`);
  });

  it('limits vertical big-word photo pages to at most one per issue and uses no tilted polaroids in the photo story', () => {
    const base = withStyle('vogue');
    const gallery = Array.from({ length: 18 }, (_, i) => ({ id: `g${i}`, url: `/api/media/files/g${i}.jpg` }));
    const doc = build({
      ...base,
      formatId: 'a4-36',
      answers: { ...base.answers, issue: { focus: 'photos' }, photos: { cover: [{ id: 'cover0', url: '/api/media/files/cover0.jpg' }], gallery } },
    });
    expect(doc.pages).toHaveLength(36);
    const photoPages = doc.pages.filter((p) => p.kind === 'photos');
    expect(photoPages.length).toBeGreaterThanOrEqual(6);
    const verticalPages = photoPages.filter((p) => p.elements.some((e) => e.type === 'group' && e.rotate === 90));
    expect(verticalPages.length).toBeLessThanOrEqual(1);
    const tiltedPrints = photoPages.filter((p) =>
      p.elements.some((e) => e.type === 'group' && e.rotate !== 90 && e.elements.some((x) => x.type === 'image')),
    );
    expect(tiltedPrints).toHaveLength(0);
  });

  it('scales short quotes (<=4 words) larger than longer quotes on poster pages', () => {
    const base = withStyle('vogue');
    const doc = build({
      ...base,
      formatId: 'a4-36',
      answers: {
        ...base.answers,
        photos: { cover: [{ id: 'cover0', url: '/api/media/files/cover0.jpg' }], gallery: Array.from({ length: 4 }, (_, i) => ({ id: `g${i}`, url: `/api/media/files/g${i}.jpg` })) },
      },
    });
    expect(doc.pages).toHaveLength(36);
    const quotes = doc.pages.filter((p) => p.kind === 'quote');
    const shortPage = quotes.find((p) => pageText(p).includes('Ну давайте уже') || pageText(p).includes('Объехать Казахстан'));
    const longPage = quotes.find((p) => pageText(p).includes('велосипеде'));
    const maxFontSize = (p: (typeof quotes)[number]) =>
      Math.max(...p.elements.flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.style.size) : [0])));
    expect(shortPage).toBeDefined();
    expect(longPage).toBeDefined();
    expect(maxFontSize(shortPage!)).toBeGreaterThan(maxFontSize(longPage!) * 1.4);
  });
});
