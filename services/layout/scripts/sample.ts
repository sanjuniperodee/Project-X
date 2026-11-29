/**
 * Renders sample layouts of every product into a folder, for eyeballing templates:
 *   npm run sample -- /tmp/px-samples                    generated stand-in photos, the test fixtures
 *   npm run sample -- /tmp/px-samples --photos <dir>     Cover Me with real photos of one person (see below)
 *   npm run sample -- /tmp/px-samples --draft <file>     Cover Me with a draft written by the model (services/ai/scripts/sample-draft.ts)
 *   npm run sample -- /tmp/px-samples --style tender     Cover Me in another style; --only glossy skips the other products
 * Photos: `<dir>/cover/*.jpg` (the cover portrait first), `<dir>/gallery/*.jpg` (the hero), `<dir>/friends/*.jpg`
 * (the hero with friends); they are traced like in production when the portrait model is there.
 * Prints time and peak memory per product.
 */
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Draft, LayoutSource, MediaRef, Product } from '@px/contracts';
import { LayoutService } from '../src/application/layout-service';
import { collectPhotos, mediaKey } from '../src/domain/materials';
import { createRenderer, imageProcessor } from '../src/infrastructure/adapters';
import { FontLibrary } from '../src/infrastructure/fonts';
import { defaultPortraitModel, OnnxPortraitFinder } from '../src/infrastructure/portraits';
import { InMemoryEventBus } from '@px/service-kit/testing';
import * as f from '../test/fixtures/materials';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const out = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? '/tmp/px-samples';
const photoDir = option('photos');
const draftFile = option('draft');
const style = option('style');
const only = option('only');
await mkdir(out, { recursive: true });
const fonts = new FontLibrary();
const renderer = createRenderer(fonts);

/** Real photos by role, when given. */
async function photoSet(dir: string): Promise<Record<'cover' | 'gallery' | 'friends', string[]>> {
  const list = async (sub: string) => {
    try {
      return (await readdir(path.join(dir, sub))).filter((x) => /\.jpe?g$/i.test(x)).sort().map((x) => path.join(dir, sub, x));
    } catch {
      return [];
    }
  };
  return { cover: await list('cover'), gallery: await list('gallery'), friends: await list('friends') };
}

const ref = (id: string): MediaRef => ({ id, url: `/api/media/files/${id}.jpg` });

/**
 * The fixture's questionnaire with every photo field pointing at the real photos: the hero's photos for the cover,
 * the gallery and the letter, the photos with friends for the friends. Childhood and timeline photos are dropped:
 * a stranger's photo as «the hero as a child» would be exactly the kind of fake this sample must not show.
 */
function withRealPhotos(source: LayoutSource, set: Record<'cover' | 'gallery' | 'friends', string[]>): { source: LayoutSource; files: Record<string, string> } {
  const files: Record<string, string> = {};
  const take = (role: 'cover' | 'gallery' | 'friends', file: string, i: number) => {
    const id = `${role}${i}`;
    files[`${id}.jpg`] = file;
    return ref(id);
  };
  const cover = set.cover.map((file, i) => take('cover', file, i));
  const gallery = set.gallery.map((file, i) => take('gallery', file, i));
  const friends = set.friends.map((file, i) => take('friends', file, i));
  const answers = structuredClone(source.answers) as Record<string, Record<string, unknown>>;
  answers.photos = { cover, gallery, childhood: [] };
  const events = (answers.timeline?.events as Array<Record<string, unknown>> | undefined) ?? [];
  answers.timeline = { events: events.map(({ photo: _photo, ...e }) => e) };
  for (const list of ['people', 'places'] as const) {
    const items = answers[list]?.[list] as Array<Record<string, unknown>> | undefined;
    if (items) answers[list] = { [list]: items.map(({ photo: _p, photos: _ps, ...x }) => x) };
  }
  if (answers.letter) answers.letter = { ...answers.letter, photo: friends.slice(0, 1) };
  let next = 1;
  const contributions = source.contributions.map((c) => {
    const insight = (c.answers.insight ?? {}) as Record<string, unknown>;
    const photos = friends.slice(next, next + 1);
    next += 1;
    return { ...c, answers: { ...c.answers, insight: { ...insight, photos } } };
  });
  return { source: { ...source, answers, contributions }, files };
}

/**
 * The sample questionnaire of the landing: the fixture's answers plus the playlist, as a customer fills it in.
 * And the draft a model writes under the editorial rules (services/ai/src/prompts/glossy-brief.ts): facts from
 * the answers only, the hero's words verbatim.
 */
function landingSource(): LayoutSource {
  const full = f.glossyFullSource();
  const answers = structuredClone(full.answers) as Record<string, Record<string, unknown>>;
  answers.hero = { ...answers.hero, ...(style ? { tone: style } : {}) };
  // The landing shows 24 pages: the close circle and the places (no photos of them here) give way to the photo story.
  answers.issue = { ...answers.issue, skipRubrics: ['people', 'places'] };
  answers.favorites = { ...answers.favorites, playlist: 'Ninety One — Mooz\nЗемфира — Хочешь?\nIrina Kairatovna — Нашы\nDimash — Love of Tired Swans' };
  return { ...full, formatId: 'a4-24', answers, contributions: full.contributions.slice(0, 3), issueUrl: 'https://coverme.kz/i/aigerim-30' };
}

const landingDraft: Draft = {
  title: 'Айгерим, которая не опаздывает на плов',
  lead:
    'Номер собирали три недели, пока Айгерим думала, что мы обсуждаем подарок в общем чате. Писали подруга с первого курса, брат и мама.\n\nВсё, что здесь написано, рассказали они. Мы только расставили по местам и не стали спорить с братом о том, кто кого учил кататься на велосипеде.\n\nС днём рождения, Айгерим. Плов в семь.',
  sections: [
    {
      heading: 'Большое интервью',
      body:
        'В пятницу её уволили из банка. В понедельник она уже искала помещение под кофейню. Айгерим называет это лучшим увольнением в жизни и рассказывает об этом так часто, что бывшие коллеги приходят в «Дәм» пить кофе.\n\nДо банка была летняя площадка у Арбата, где она варила кофе за стойкой из палет. Сейчас у неё своя кофейня и восемь человек в команде. Кофе она пьёт стоя: так, говорит, быстрее возвращаешься к работе.\n\nВ детстве строила шалаши во дворе и командовала всеми мальчишками. Привычка осталась: перед самой длинной историей она говорит «короче», а всем, включая поставщиков, пишет голосовыми.\n\nСвои правила она держит без исключений. Главное — никогда не опаздывать на плов. На всё остальное, по словам друзей, она опаздывает, но приходит с тортом.\n\nНа вопрос, чему её научила жизнь, отвечает одной строкой: «Если страшно — значит, надо делать». Следующий страшный пункт в списке — объехать Казахстан на автодоме.',
    },
    {
      heading: 'Глазами друзей',
      body:
        'Әсел познакомилась с Айгерим на первом курсе: та опоздала на пару и громко поздоровалась со всей аудиторией. «Мы поняли, что с этим человеком скучно не будет никогда», — пишет Әсел.\n\nБрат Ерлан вспоминает другое: «Она научила меня ездить на велосипеде и ни разу не призналась, что сама боялась».',
    },
  ],
  cards: [
    { title: 'Уволили в пятницу', text: 'В понедельник она искала помещение под кофейню' },
    { title: '3200 чашек', text: 'Флэт уайт, сваренный своими руками' },
    { title: 'Кодекс Айгерим', text: 'Пять правил, и плов — первое' },
    { title: 'Что в сумке', text: 'Наушники, гигиеничка и курт' },
  ],
  art: {
    tagline: 'Выпуск к 30-летию · Алматы',
    rubrics: [
      { rubric: 'dossier', title: 'Айгерим', deck: 'Стрелец, Алматы, своя кофейня с 2021 года' },
      { rubric: 'tastes', title: 'Бешбармак, флэт уайт и Ninety One', deck: '' },
      { rubric: 'rules', title: 'Кодекс Айгерим', deck: 'Пять правил, и плов — первое' },
      { rubric: 'numbers', title: '17 стран и ни одного опоздания на плов', deck: '' },
      { rubric: 'timeline', title: 'Из Караганды с одним чемоданом', deck: '1996–2024' },
      { rubric: 'bag', title: 'Что в сумке у Айгерим', deck: 'Проверено подругой в 2023-м' },
      { rubric: 'playlist', title: 'Что играет в наушниках', deck: 'И что она поёт в караоке' },
      { rubric: 'facts', title: 'об Айгерим', deck: '' },
    ],
    horoscope:
      'Стрельцу в этом году предстоит дорога. Скорее всего — на автодоме и через весь Казахстан. Звёзды советуют выезжать вовремя: плов на финише никто не отменял. Во второй половине года возможна встреча с Димашем. Вероятность низкая, но Айгерим всё равно погладит рубашку.',
    facts: [
      'Пьёт кофе стоя',
      'Всем пишет голосовыми, даже поставщикам',
      'Перед самой длинной историей говорит «короче»',
      'Сова, которая притворяется жаворонком',
      'Опаздывает везде, кроме плова',
      'Мечтает поужинать с Димашем и своей прабабушкой',
      'Лучший подарок в жизни — щенок на десятилетие',
      'Находит общий язык с любой апашкой',
      'Пробежала марафон в 2024 году',
    ],
    quiz: [],
    hero: { kind: 'she', genitive: 'Айгерим', dative: 'Айгерим', accusative: 'Айгерим', prepositional: 'Айгерим' },
    highlights: [],
  },
  generator: 'claude:sample',
  generatedAt: '2026-11-28T10:00:00.000Z',
};

const cases: Array<[string, Product, LayoutSource, Draft]> = [
  ['glossy', f.products.glossy, photoDir ? landingSource() : f.glossySource(), draftFile ? (JSON.parse(await readFile(draftFile, 'utf8')) as Draft) : photoDir ? landingDraft : f.glossyDraft],
  ['shezhire', f.products.shezhire, f.shezhireSource(), f.shezhireDraft],
  ['boardgame', f.products.boardgame, f.boardgameSource(), f.boardgameDraft],
];
const model = defaultPortraitModel();
for (const [name, product, fixture, draft] of cases) {
  if (only && name !== only) continue;
  // --style applies to the stand-in fixture too, not only to the landing source with real photos.
  let source = style && name === 'glossy' && !photoDir ? { ...fixture, answers: { ...fixture.answers, hero: { ...fixture.answers.hero, tone: style } } } : fixture;
  let media: f.FakeMedia;
  if (photoDir && name === 'glossy') {
    const real = withRealPhotos(fixture, await photoSet(photoDir));
    source = real.source;
    media = new f.FakeMedia(Object.fromEntries(await Promise.all(Object.entries(real.files).map(async ([key, file]) => [key, await readFile(file)] as const))));
  } else {
    const keys = collectPhotos(product, source.answers, source.contributions).map((r) => mediaKey(r)!.replace('.jpg', ''));
    media = new f.FakeMedia(f.photoFiles(keys));
  }
  const portraits = photoDir && model ? new OnnxPortraitFinder(model, console as never) : { silhouette: async () => null };
  const service = new LayoutService({
    projects: { layoutSource: async () => source },
    catalog: { product: async () => product },
    media, images: imageProcessor, renderer, fonts, portraits,
    bus: new InMemoryEventBus(), log: console as never, tmpDir: out, thumbnailSize: 640,
  });
  const started = Date.now();
  const rendered = await service.render(product, source, draft);
  const dir = path.join(out, name);
  await mkdir(dir, { recursive: true });
  await copyFile(rendered.pdfFile, path.join(dir, 'layout.pdf'));
  for (const [i, page] of rendered.document.pages.entries()) {
    await writeFile(path.join(dir, `p${String(i + 1).padStart(2, '0')}-${page.kind}.svg`), renderer.svg(page, { thumbnail: (k) => rendered.photos.thumbnailOf(k) }));
  }
  console.log(name, { pages: rendered.document.pages.length, kinds: rendered.document.pages.map((p) => p.kind).join(','), warnings: rendered.warnings, ms: Date.now() - started, pdfKb: Math.round(rendered.pdfBytes / 1024) });
}
