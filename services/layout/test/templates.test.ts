import { templateDraft, type Draft, type LayoutSource } from '@px/contracts';
import { describe, expect, it } from 'vitest';
import { BLEED } from '../src/domain/document';
import { FontLibrary } from '../src/infrastructure/fonts';
import { TEMPLATES, type PhotoLibrary } from '../src/templates';
import { DEFAULT_ORDER } from '../src/templates/glossy-plan';
import * as f from './fixtures/materials';

const fonts = new FontLibrary();
/** Every photo is a 3:4 portrait except keys containing "land". */
const photos: PhotoLibrary = { get: (ref) => ({ key: `${ref.id}.jpg`, width: ref.id.includes('land') ? 1600 : 900, height: 1200 }) };

function build(source: LayoutSource, draft: Draft) {
  return TEMPLATES[source.productId].build({ product: f.products[source.productId], source, draft, photos }, fonts);
}

type AnyElement = ReturnType<typeof build>['pages'][number]['elements'][number];
/** Elements of a page with tilted groups (prints, labels, notes) opened up. */
function flat(list: AnyElement[]): AnyElement[] {
  return list.flatMap((e) => (e.type === 'group' ? flat(e.elements) : [e]));
}

function elements(doc: ReturnType<typeof build>, type: string) {
  return doc.pages.flatMap((p) => flat(p.elements).filter((e) => e.type === type));
}

function texts(doc: ReturnType<typeof build>, kind?: string) {
  return doc.pages
    .filter((p) => !kind || p.kind === kind)
    .flatMap((p) => flat(p.elements).flatMap((e) => (e.type === 'text' ? e.lines.map((l) => l.pieces.map((x) => x.text).join(' ')) : [])));
}

describe('Cover Me', () => {
  it('fills exactly the pages of the chosen format', () => {
    expect(build(f.glossySource(), f.glossyDraft).pages).toHaveLength(24);
    const big = { ...f.glossySource(), formatId: 'a4-36' };
    const doc = build(big, f.glossyDraft);
    expect(doc.pages).toHaveLength(36);
    expect(doc.pages[0]!.kind).toBe('cover');
    expect(doc.pages.at(-1)!.kind).toBe('back');
  });

  it('puts the hero on the cover and every friend in the friends section', () => {
    const doc = build(f.glossySource(), f.glossyDraft);
    // «Глянец» sets the cover star's name in capitals.
    expect(texts(doc, 'cover')).toContain('АЙГЕРИМ');
    const friends = texts(doc, 'friends');
    expect(friends).toContain('Әсел Нұрланқызы');
    expect(friends).toContain('Ерлан');
    // The draft's own friends section is not printed twice.
    expect(doc.pages.filter((p) => p.kind === 'article').length).toBeGreaterThan(0);
    expect(texts(doc, 'article')).not.toContain('Инсайды от друзей');
  });

  it.each([
    ['answers of the fixture', () => f.glossySource()],
    ['every answer', () => f.glossyFullSource()],
  ])('places every photo inside the page or its bleed, each photo once (%s)', (_, source) => {
    const doc = build(source(), f.glossyDraft);
    const images = elements(doc, 'image') as Array<{ photo: { key: string }; box: { x: number; y: number; w: number; h: number } }>;
    for (const page of doc.pages) {
      for (const e of flat(page.elements)) {
        if (e.type !== 'image') continue;
        expect(e.box.x).toBeGreaterThanOrEqual(-BLEED - 0.01);
        expect(e.box.y).toBeGreaterThanOrEqual(-BLEED - 0.01);
        expect(e.box.x + e.box.w).toBeLessThanOrEqual(page.size.w + BLEED + 0.01);
        expect(e.box.y + e.box.h).toBeLessThanOrEqual(page.size.h + BLEED + 0.01);
      }
    }
    // The editor's letter repeats the cover portrait as a print, and the hero stands as a figure
    // (a cut-out or an arch) on the collage pages; nothing else repeats.
    // A spread draws its photo on both facing pages: counted once.
    const keys = doc.pages
      .filter((p, i) => p.kind !== 'letter' && !(p.kind === 'spread' && doc.pages[i - 1]?.kind === 'spread' && i % 2 === 0))
      .flatMap((p) => flat(p.elements))
      .filter((e) => e.type === 'image' && !e.clip && !e.cutout)
      .map((e) => (e as { photo: { key: string } }).photo.key);
    expect(images.length).toBeGreaterThan(keys.length - 1);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('sets long texts smaller and warns the studio when even that does not fit', () => {
    const long = { ...f.glossyDraft, sections: [{ heading: 'Большое интервью', body: Array(150).fill(f.glossyDraft.sections[0]!.body).join('\n\n') }] };
    const doc = build(f.glossySource(), long);
    expect(doc.pages.length % 4).toBe(0);
    expect(doc.warnings.join(' ')).toMatch(/Материалов больше/);
  });

  it('sets a rubric for every kind of material in reading order', () => {
    const doc = build(f.glossySource(), f.glossyDraft);
    const kinds = doc.pages.map((p) => p.kind);
    const order = ['cover', 'contents', 'letter', 'dossier', 'article', 'tastes', 'timeline', 'numbers', 'then-now', 'rules', 'friends', 'words', 'photos', 'back'];
    const firstIndex = order.map((kind) => kinds.indexOf(kind));
    expect(firstIndex.every((i) => i >= 0)).toBe(true);
    expect([...firstIndex].sort((a, b) => a - b)).toEqual(firstIndex);
    expect(texts(doc, 'dossier').join(' ')).toContain('Стрелец'); // born on 12 December
    expect(texts(doc, 'numbers').join(' ')).toContain('3200');
    // Friends' words are set in capitals on sticker labels.
    expect(texts(doc, 'words').join(' ')).toContain('УРАГАН');
  });

  it('keeps prose from the AI as prose: a colon inside a sentence is not a question', () => {
    const draft = { ...f.glossyDraft, sections: [{ heading: 'Большое интервью', body: 'Первый абзац.\n\nОна дошла: на день позже, но дошла.' }] };
    const question = texts(build(f.glossySource(), draft), 'article').find((t) => t.startsWith('Она дошла'));
    expect(question).toBeDefined();
    const styled = build(f.glossySource(), draft)
      .pages.flatMap((p) => p.elements)
      .flatMap((e) => (e.type === 'text' ? e.lines : []))
      .find((l) => l.pieces[0]?.text === 'Она');
    // Running text of «Глянец» is the book serif, not the bold question style.
    expect(styled?.style.font).toBe('literata-400');
  });

  it('builds the full format from a minimal questionnaire and tells the studio materials are short', () => {
    const minimal: LayoutSource = {
      ...f.glossySource(),
      answers: {
        hero: { heroName: 'Дана', occasion: 'birthday', tone: 'tender' },
        interview: { threeWords: 'Добрая, тихая, смелая', bestStory: 'Однажды она испекла торт на сто человек.' },
        photos: { cover: [{ id: 'only', url: '/api/media/files/only.jpg' }] },
      },
      contributions: [],
    };
    const doc = build(minimal, { ...f.glossyDraft, generator: 'template', cards: [], sections: [] });
    expect(doc.pages).toHaveLength(24);
    expect(doc.pages[0]!.kind).toBe('cover');
    expect(doc.pages.at(-1)!.kind).toBe('back');
    // The interview comes straight from the answers, and the three words become a manifesto page.
    expect(texts(doc, 'article').join(' ')).toContain('торт на сто человек');
    expect(doc.pages.map((p) => p.kind)).toContain('manifesto');
    // Only this little material leaves guest pages, and the customer is told what to add, piece by piece.
    const warnings = doc.warnings.join('\n');
    expect(warnings).toMatch(/Не хватает материалов на \d+ страниц/);
    expect(doc.warnings).toContain('Нет фото для разворотов «Фотосессии»: добавьте 6–10 фото');
    expect(doc.warnings).toContain('Пустой раздел «Правила жизни»: добавьте 3–5 правил героя');
    expect(doc.warnings).toContain('Пустой раздел «Хронология»: добавьте 3–5 событий с годами');
    expect(warnings).not.toMatch(/шаблон|template|undefined/i);
  });

  it('gives every friend a page of their own when a 36-page issue has room', () => {
    const doc = build({ ...f.glossySource(), formatId: 'a4-36' }, f.glossyDraft);
    expect(doc.pages).toHaveLength(36);
    const friendPages = doc.pages.filter((p) => p.kind === 'friends');
    expect(friendPages).toHaveLength(f.glossySource().contributions.length);
  });
});

describe('Cover Me: filling the format', () => {
  const kinds = (doc: ReturnType<typeof build>) => doc.pages.map((p) => p.kind);
  /** No friends, seven photos: real material, but short of 24 pages. */
  const sparse = (): LayoutSource => {
    const base = f.glossySource();
    const gallery = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, url: `/api/media/files/s${i}.jpg` }));
    return { ...base, contributions: [], answers: { ...base.answers, photos: { cover: [{ id: 'c0', url: '/api/media/files/c0.jpg' }], gallery } } };
  };

  it('fills a sparse 24-page issue with its own material, without guest pages', () => {
    const doc = build(sparse(), f.glossyDraft);
    expect(doc.pages).toHaveLength(24);
    expect(kinds(doc)).not.toContain('wishes');
    // More room for what there is: rules one per page, the hero's words as full-page quotes.
    expect(kinds(doc).filter((k) => k === 'rules').length).toBe(3);
    expect(kinds(doc)).toContain('quote');
    // Never two posters in a row.
    const poster = (k: string) => k === 'quote' || k === 'manifesto';
    kinds(doc).forEach((k, i, all) => expect(poster(k) && poster(all[i + 1] ?? '')).toBe(false));
    // And the customer learns what would make the issue fuller.
    expect(doc.warnings).toContain('Пустой раздел «Близкий круг»: добавьте 2–4 человек с фото');
    expect(doc.warnings).toContain('Нет письма герою: напишите пару абзацев от себя — ими закончится номер');
  });

  it('lays out every answer of the full questionnaire on 36 pages, with nothing made up', () => {
    const doc = build(f.glossyFullSource(), f.glossyDraft);
    expect(doc.pages).toHaveLength(36);
    expect(doc.warnings).toEqual([]);
    for (const kind of ['blitz', 'album', 'people', 'places', 'hero-letter']) expect(kinds(doc)).toContain(kind);
    for (const kind of ['wishes', 'quote', 'manifesto']) expect(kinds(doc)).not.toContain(kind);
    expect(texts(doc, 'blitz').join(' ')).toContain('Сова, которая притворяется');
    expect(texts(doc, 'people').join(' ')).toContain('Сауле');
    // Place names stand on sticker labels, in capitals.
    expect(texts(doc, 'places').join(' ')).toContain('КОЛЬСАЙСКИЕ ОЗЁРА');
    expect(texts(doc, 'hero-letter').join(' ')).toContain('Твой Тимур');
    // The customer's letter closes the issue.
    expect(kinds(doc).at(-2)).toBe('hero-letter');
    expect(doc.pages.filter((p) => p.kind === 'friends')).toHaveLength(3);
  });

  it('sets the new interview answers in the preview made from the answers', () => {
    const source = f.glossyFullSource();
    const draft = { ...templateDraft({ product: f.products.glossy, subject: 'Айгерим', answers: source.answers, contributions: source.contributions }), generator: 'preview', generatedAt: '2026-11-20T10:00:00.000Z' };
    const doc = build(source, draft);
    expect(doc.pages).toHaveLength(36);
    const article = texts(doc, 'article').join(' ');
    expect(article).toContain('Момент, который всё изменил');
    expect(article).toContain('лучшее увольнение');
    expect(article).not.toContain('Тон текстов');
    // The editor's letter is written from the answers, not left empty.
    // «Глянец» opens the letter with a drop cap: «Э» is set apart from the rest of the word.
    expect(texts(doc, 'letter').join(' ')).toContain('номер — о человеке по имени Айгерим');
  });

  it('keeps 24 pages for the full questionnaire and names what did not fit', () => {
    const doc = build({ ...f.glossyFullSource(), formatId: 'a4-24' }, f.glossyDraft);
    expect(doc.pages).toHaveLength(24);
    expect(doc.warnings.join(' ')).toMatch(/^Не поместилось в 24 страницы: «.+». Войд(ёт|ут), если выбрать журнал на 36 страниц/);
    expect(kinds(doc)).toContain('hero-letter');
  });

  it('follows the customer’s arrangement: focus, first rubrics and skipped ones', () => {
    const full = f.glossyFullSource();
    const photosFirst = build({ ...full, answers: { ...full.answers, issue: { focus: 'photos' } } }, f.glossyDraft);
    expect(kinds(photosFirst).lastIndexOf('article') + 1).toBe(kinds(photosFirst).indexOf('photos'));

    const arranged = build({ ...full, answers: { ...full.answers, issue: { firstRubrics: ['friends', 'timeline'], skipRubrics: ['blitz', 'numbers'] } } }, f.glossyDraft);
    expect(arranged.pages).toHaveLength(36);
    const order = kinds(arranged);
    expect(order[3]).toBe('friends');
    expect(order.indexOf('timeline')).toBeLessThan(order.indexOf('dossier'));
    expect(order).not.toContain('blitz');
    expect(order).not.toContain('numbers');
    // Skipped rubrics are the customer's choice, not a gap to report.
    expect(arranged.warnings.join(' ')).not.toMatch(/Блиц|В цифрах/);
  });

  it('declines the hero’s name in the phrases of the layout and speaks of a man as of a man', () => {
    const full = f.glossyFullSource();
    const he = build({ ...full, answers: { ...full.answers, hero: { ...full.answers.hero, heroName: 'Ерлан', heroKind: 'he' } } }, f.glossyDraft);
    const all = texts(he).join('\n');
    expect(all).toContain('Насколько хорошо вы знаете Ерлана?');
    expect(all).toContain('из жизни Ерлана');
    expect(all).toContain('Друзья описали Ерлана');
    expect(all).toMatch(/из личного архива Ерлана/i);
    expect(texts(he, 'bag').join(' ')).toMatch(/Что в карманах/i);
    expect(all).not.toMatch(/Что в сумке/i);

    // A couple, declined by the AI art direction: plural verbs, the cases as the model wrote them.
    const pairName = { kind: 'pair' as const, genitive: 'Айгерим и Ерлана', dative: 'Айгерим и Ерлану', accusative: 'Айгерим и Ерлана', prepositional: 'Айгерим и Ерлане' };
    const art = { rubrics: [], tagline: '', horoscope: '', facts: [], quiz: [], hero: pairName, highlights: [] };
    const pair = build({ ...full, answers: { ...full.answers, hero: { ...full.answers.hero, heroName: 'Айгерим и Ерлан' } } }, { ...f.glossyDraft, art });
    const pairText = texts(pair).join('\n');
    expect(pairText).toContain('знаете Айгерим и Ерлана?');
    expect(pairText).not.toMatch(/Где живёт|пересматривает|О чём мечтает\?/);
    expect(pairText).toMatch(/из личного архива Айгерим и Ерлана/i);
  });

  it('marks a jubilee issue as such on the cover', () => {
    const base = f.glossySource();
    const cover = (occasion: string) => texts(build({ ...base, answers: { ...base.answers, hero: { ...base.answers.hero, occasion } } }, f.glossyDraft), 'cover').join(' ');
    expect(cover('birthday')).toMatch(/BIRTHDAY/i);
    expect(cover('jubilee')).toMatch(/JUBILEE/i);
    expect(cover('jubilee')).not.toMatch(/BIRTHDAY/i);
  });

  it('opens the issue with the rubrics where the material is the strongest, unless the customer chose', () => {
    const full = f.glossyFullSource();
    const art = { rubrics: [], tagline: '', horoscope: '', facts: [], quiz: [], hero: { kind: '' as const, genitive: '', dative: '', accusative: '', prepositional: '' }, highlights: ['places', 'bag'] };
    const doc = build(full, { ...f.glossyDraft, art });
    const order = kinds(doc);
    const after = order.lastIndexOf('article') + 1;
    expect(order.slice(after, after + 3)).toEqual(['places', 'places', 'bag']);
    expect(order.at(-2)).toBe('hero-letter');
    // The customer's own opening wins over the model.
    const chosen = build({ ...full, answers: { ...full.answers, issue: { firstRubrics: ['friends'] } } }, { ...f.glossyDraft, art });
    expect(kinds(chosen)[3]).toBe('friends');
    expect(kinds(chosen).indexOf('places')).toBeGreaterThan(kinds(chosen).indexOf('timeline'));
  });

  it('runs landscape photos across facing pages when there is room for them', () => {
    const base = sparse();
    const gallery = Array.from({ length: 10 }, (_, i) => ({ id: i % 3 === 0 ? `land${i}` : `p${i}`, url: `/api/media/files/x${i}.jpg` }));
    const doc = build({ ...base, answers: { ...base.answers, issue: { focus: 'photos' }, photos: { cover: [{ id: 'c0', url: '/api/media/files/c0.jpg' }], gallery } } }, f.glossyDraft);
    expect(doc.pages).toHaveLength(24);
    const spreads = doc.pages.flatMap((p, i) => (p.kind === 'spread' ? [i + 1] : []));
    expect(spreads.length).toBeGreaterThan(0);
    for (let i = 0; i < spreads.length; i += 2) {
      // A left-hand (even) page and the right-hand page next to it, the same photo on both.
      expect(spreads[i]! % 2).toBe(0);
      expect(spreads[i + 1]).toBe(spreads[i]! + 1);
      const key = (n: number) => (doc.pages[n - 1]!.elements.find((e) => e.type === 'image') as { photo: { key: string } }).photo.key;
      expect(key(spreads[i]!)).toBe(key(spreads[i + 1]!));
    }
  });

  it('knows every rubric the questionnaire offers', () => {
    const issue = f.products.glossy.steps.find((s) => s.id === 'issue')!;
    for (const id of ['firstRubrics', 'skipRubrics']) {
      const field = issue.fields.find((x) => x.id === id)!;
      if (field.type !== 'choice') throw new Error('choice expected');
      for (const option of field.options) expect([...DEFAULT_ORDER, 'horoscope']).toContain(option.value);
    }
  });
});

describe('Шежіре', () => {
  it('builds the book with the tree, generations from oldest to youngest and the archive', () => {
    const doc = build(f.shezhireSource(), f.shezhireDraft);
    expect(doc.pages).toHaveLength(48);
    const kinds = doc.pages.map((p) => p.kind);
    expect(kinds.indexOf('tree')).toBeLessThan(kinds.indexOf('generation'));
    expect(kinds).toContain('archive');
    const generations = texts(doc, 'generation');
    expect(generations.indexOf('Прабабушки и прадеды')).toBeLessThan(generations.indexOf('Дети и внуки'));
    // A relative without a bio gets the editor's short bio from the draft cards.
    expect(generations.join(' ')).toContain('мотоцикл');
    expect(texts(doc, 'tree')).toContain('Ғалия');
  });
});

describe('MyGame', () => {
  it('imposes cards 9 per sheet, each sheet followed by its backs, and adds the board and money', () => {
    const doc = build(f.boardgameSource('city-tycoon'), f.boardgameDraft);
    const kinds = doc.pages.map((p) => p.kind);
    expect(kinds[0]).toBe('box');
    const sheets = kinds.filter((k) => k === 'cards').length;
    expect(kinds.filter((k) => k === 'card-backs')).toHaveLength(sheets);
    kinds.forEach((k, i) => k === 'cards' && expect(kinds[i + 1]).toBe('card-backs'));
    // 5 players + 14 draft cards + 7 places = 26 cards = 3 sheets
    expect(sheets).toBe(3);
    const board = doc.pages.find((p) => p.kind === 'board')!;
    expect(board.size.w).toBeCloseTo((500 * 72) / 25.4);
    expect(kinds).toContain('money');
  });

  it('prints no board for the card game and uses default rules with the template generator', () => {
    const doc = build(f.boardgameSource('conflict-cards'), { ...f.boardgameDraft, generator: 'template', sections: [] });
    expect(doc.pages.map((p) => p.kind)).not.toContain('board');
    expect(texts(doc, 'rules').join(' ')).toContain('Подготовка');
  });
});
