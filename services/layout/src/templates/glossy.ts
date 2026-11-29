import { describeAnswers } from '@px/contracts';
import { A4, BLEED, mm, type Box, type Page, type PhotoRef, type TextStyle } from '../domain/document';
import { luminance } from '../domain/color';
import { about, heroName, isMany, type HeroName } from '@px/contracts';
import { asPhotos, asText, Materials } from '../domain/materials';
import type { Flowable, FontMetrics, Story } from '../domain/text';
import { backCover, coverPage, type CoverLine } from './glossy-covers';
import { numbersCollage, tastesCollage, wordsCollage } from './glossy-collage';
import { puzzlePage, puzzleWords, quizPage, quizQuestions } from './glossy-games';
import { hasFigure, print, printHeight, rng, scriptWord, tilt } from './glossy-decor';
import { airyPhotoPage, bagPage, bigWord, factsPage, listItems, playlist, playlistPage } from './glossy-features';
import { albumPage, blitzPage, heroLetterPages, peoplePages, placesPages, posterPage, spreadPages, type Person, type Place, type Poster } from './glossy-extras';
import {
  balancedColumnBreak,
  BOTTOM,
  CONTENT,
  dropCap,
  folio,
  FULL_BLEED,
  GUTTER,
  kicker,
  MARGIN,
  palette,
  photoCaption,
  plural,
  pullQuote as renderPullQuote,
  rubric,
  rubricHeader,
  rule,
  shade,
  styles,
  TOP,
  type Issue,
  type Styles,
  type Surface,
} from './glossy-kit';
import { arrangement, BLITZ_FIELDS, DROP_ORDER, materialHints, RUBRIC_NAMES, SILENT_DROPS, type Arrangement, type Plan, type RubricId } from './glossy-plan';
import { themeFor, type GlossyTheme } from './glossy-themes';
import {
  columns,
  Composer,
  editorialSections,
  formatDate,
  paragraphs,
  photoGrid,
  roundToSignature,
  splitLabel,
  type Template,
  type TemplateInput,
} from './template';

/**
 * Cover Me: an A4 glossy magazine of 24 or 36 pages about one hero, in one of four styles
 * (Глянец, Таблоид, Нежность, Нуар — see glossy-themes.ts).
 *
 * Rubrics, in the default reading order (each appears only when there is material for it; the customer
 * can bring some forward or leave them out in «Подача номера», see glossy-plan.ts):
 *   cover · contents · editor's letter with credits · dossier · big interview (photo opener + text) · blitz
 *   · tastes · timeline · then and now with the family album · close circle · places · in numbers · horoscope
 *   · rules of life · friends' insights · in one word · friends' essay · photo story · the customer's letter · back cover
 *
 * The page count of a format is fixed. The rubrics are measured first; the pages left are filled with what
 * the customer gave, in this order: a roomier photo story (fewer photos per page, then spreads), a page per friend,
 * roomier rubrics, full-page quotes from the hero's and friends' own words between the rubrics. Only when even that
 * is not enough do the last pages go to the guests' wishes, and the warnings say what to add to replace them.
 *
 * Structured rubrics are set straight from the answers; the AI draft supplies the prose
 * (interview, letter, cover lines) and the art direction: personal rubric titles, the cover
 * tagline and the horoscope. With the offline template generator the interview is set as Q&A.
 */

const PAGE_COUNTS: Record<string, number> = { 'a4-24': 24, 'a4-36': 36 };
const MONTHS_NOMINATIVE = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
/** Questionnaire steps the template sets from structured answers (not as editorial text). */
const STRUCTURAL_STEPS = ['hero', 'issue', 'photos', 'rules', 'favorites', 'timeline', 'numbers', 'blitz', 'people', 'places', 'letter'];

export const glossyTemplate: Template = {
  id: 'glossy-magazine@5',

  // Cover candidates: the person is traced on them for the cut-out head over the masthead.
  // …and on the first photos of the gallery, for the cut-out figure on the collage pages.
  portraits: (materials) => [...materials.photos('photos', 'cover'), ...materials.photos('photos', 'gallery').slice(0, 4)],

  build(input: TemplateInput, metrics: FontMetrics) {
    const target = PAGE_COUNTS[input.source.formatId] ?? 24;
    const materials = new Materials(input.product, input.source.answers);
    const arr = arrangement(materials, input.draft.art);
    const run = (p: Plan) => buildMagazine(input, metrics, arr, p);
    const minimum = (x: Built) => x.pages + x.photo.min;

    // First pass: the rubrics alone, without the flexible pages (photo story, posters, guest pages).
    let plan: Plan = { scale: 1, spacious: false, room: 0, dropped: [], photoPages: 0, posters: 0, keepsakes: 0 };
    let r = run(plan);

    // Too much material: slightly smaller type, then without the optional rubrics, then smaller still.
    const shrink: Array<() => Plan | undefined> = [
      () => ({ ...plan, scale: 0.93 }),
      ...DROP_ORDER.map((id) => () => (r.rendered.includes(id) ? { ...plan, dropped: [...plan.dropped, id] } : undefined)),
      () => ({ ...plan, scale: 0.87 }),
    ];
    for (const step of shrink) {
      if (minimum(r) <= target) break;
      const next = step();
      if (!next) continue;
      plan = next;
      r = run(plan);
    }

    // Too little: more room for what there is, in the order the customer's focus asks for.
    const attempt = (next: Plan) => {
      const x = run(next);
      if (minimum(x) > target) return;
      plan = next;
      r = x;
    };
    const friends = input.source.contributions.length;
    const free = () => target - r.pages;
    if (minimum(r) < target) {
      // Pages still free after a photo story at its natural pace (or at its roomiest for «Больше фото»).
      const short = () => free() - (arr.focus === 'photos' ? r.photo.max : r.photo.comfortable);
      // 36 pages promise every friend a page of their own; shorter issues get them when there is room.
      const friendPagesFirst = arr.focus === 'stories' || (target >= 36 && friends <= 10);
      if (friends > 0 && friends <= 12 && (friendPagesFirst || short() > 0)) attempt({ ...plan, spacious: true });
      if (arr.focus === 'stories' ? short() > 0 : free() - r.photo.max > 0) attempt({ ...plan, room: 1 });
    }

    // The flexible pages: exactly what is left of the format.
    const total = minimum(r) <= target ? target : roundToSignature(minimum(r));
    plan = allocate(plan, r, total, arr);
    // Rather than pages for the guests: every rule and fact on a page of its own.
    if (plan.keepsakes > 0) {
      const base = { ...plan, photoPages: 0, posters: 0, keepsakes: 0 };
      const roomier = run({ ...base, room: 2 });
      if (roomier.pages > r.pages && minimum(roomier) <= target) {
        r = roomier;
        plan = allocate({ ...base, room: 2 }, r, total, arr);
      }
    }
    r = run(plan);
    // Photos taken by rubrics after an early photo story, or a spread that could not start on a left page,
    // can shift the count by a page or two: settle it with the posters and guest pages, which are one page each.
    for (let i = 0; i < 4 && r.pages !== total; i++) {
      let { photoPages, posters, keepsakes } = plan;
      let diff = total - r.pages;
      if (diff > 0) {
        const add = Math.min(diff, r.posterCount - posters);
        posters += add;
        keepsakes += diff - add;
      } else {
        diff = -diff;
        const k = Math.min(diff, keepsakes);
        keepsakes -= k;
        const p = Math.min(diff - k, posters);
        posters -= p;
        photoPages = Math.max(0, photoPages - (diff - k - p));
      }
      plan = { ...plan, photoPages, posters, keepsakes };
      r = run(plan);
    }

    const { composer } = r;
    if (!PAGE_COUNTS[input.source.formatId]) composer.warn(`Неизвестный формат «${input.source.formatId}», свёрстано на 24 страницы`);
    const pagesWord = (n: number) => `${n} ${plural(n, ['страницу', 'страницы', 'страниц'])}`;
    const missed = plan.dropped.filter((id) => !SILENT_DROPS.has(id));
    if (missed.length > 0) {
      const names = missed.map((id) => `«${RUBRIC_NAMES[id]}»`).join(', ');
      const fits = missed.length > 1 ? 'Войдут' : 'Войдёт';
      composer.warn(
        target < 36
          ? `Не поместилось в ${pagesWord(target)}: ${names}. ${fits}, если выбрать журнал на 36 страниц или сократить другие ответы`
          : `Не поместилось в ${pagesWord(target)}: ${names}. ${fits}, если сократить другие ответы`,
      );
    }
    if (composer.pages.length > target) {
      composer.warn(`Материалов больше, чем помещается в ${pagesWord(target)}: макет занял ${composer.pages.length}. Сократите самые длинные ответы`);
    }
    if (plan.keepsakes > 0) {
      composer.warn(`Не хватает материалов на ${pagesWord(plan.keepsakes)}: пока там страницы для пожеланий гостей. Добавьте фото или ответы — их место займут настоящие рубрики`);
    }
    // What would make the issue fuller: only when it needed pages not made of new material.
    if (plan.keepsakes > 0 || r.ownPosters > 0) {
      for (const hint of materialHints(materials, { target, skipped: arr.skipped, contributions: friends })) composer.warn(hint);
    }
    return composer.document(r.title, glossyTemplate.id);
  },
};

/** Splits the pages left after the rubrics between the photo story, the posters and (last) the guest pages. */
function allocate(plan: Plan, r: Built, total: number, arr: Arrangement): Plan {
  let rest = Math.max(0, total - r.pages);
  const cap = r.photo;
  let photoPages = Math.min(rest, Math.max(cap.min, arr.focus === 'photos' ? cap.max : cap.comfortable));
  rest -= photoPages;
  let posters = 0;
  const morePhotos = () => {
    const add = Math.min(rest, cap.max - photoPages);
    photoPages += add;
    rest -= add;
  };
  const addPosters = () => {
    const add = Math.min(rest, r.posterCount);
    posters += add;
    rest -= add;
  };
  if (arr.focus === 'stories') {
    addPosters();
    morePhotos();
  } else {
    morePhotos();
    addPosters();
  }
  return { ...plan, photoPages, posters, keepsakes: rest };
}

interface ContentsEntry {
  title: string;
  note: string;
  page: number;
}

interface Built {
  composer: Composer;
  title: string;
  /** Pages of the issue, back cover included. */
  pages: number;
  /** What the photo story can do with the photos left for it: pages at four per page, at its natural pace, with spreads. */
  photo: { min: number; comfortable: number; max: number };
  /** Posters the materials allow. */
  posterCount: number;
  /** Posters set from the hero's answers (not the friends' wishes). */
  ownPosters: number;
  rendered: Array<RubricId | 'album'>;
}

// ---------- Rhythm plan ----------

export type Loudness = 'quiet' | 'medium' | 'loud';
export type Density = 'dense' | 'airy';

export interface RhythmSlot {
  kind: string;
  surface: Surface;
  loudness: Loudness;
  density: Density;
  device: string;
}

export interface RhythmRequest {
  kind: string;
  /** Preferred surfaces in priority order; the planner chooses the best fit against neighbours and lookahead. */
  surfaces: Surface[];
  density: Density;
  device: string;
  /** Preferred surface of the immediately following rubric/page, for lookahead. */
  nextPreferred?: Surface;
  /** Pin the first surface unconditionally (cover, opening spread, paired spreads). */
  pin?: boolean;
}

export interface RhythmPlan {
  readonly slots: readonly RhythmSlot[];
  readonly last: RhythmSlot | undefined;
  next(req: RhythmRequest): RhythmSlot;
  /** Pick the first visual device from `candidates` that does not repeat the previous page's device. */
  pickDevice<T extends string>(candidates: readonly T[]): T;
}

const isLoudSurface = (s: Surface) => s === 'dark' || s === 'accent';

/**
 * Deterministic page-by-page rhythm planner for one Cover Me issue.
 * Decides each page's background surface and loudness so that:
 *  - neighbouring pages differ in background surface (except pinned opening/photo spreads),
 *  - two dark/accent pages never sit in a row,
 *  - two pages with the same visual device never sit in a row when an alternative exists,
 *  - lookahead avoids starving an upcoming signature dark/accent page (e.g. «Одним словом», «Плейлист»).
 */
export function createRhythmPlan(): RhythmPlan {
  const slots: RhythmSlot[] = [];
  return {
    slots,
    get last() {
      return slots.at(-1);
    },
    next(req) {
      const prev = slots.at(-1);
      const prev2 = slots.at(-2);
      let surface = req.surfaces[0]!;
      if (!req.pin && req.surfaces.length > 1) {
        let bestScore = Infinity;
        req.surfaces.forEach((candidate, index) => {
          let score = index * 5;
          if (prev) {
            if (isLoudSurface(prev.surface) && isLoudSurface(candidate)) score += 1000;
            if (prev.surface === candidate) score += 500;
          }
          if (prev2 && isLoudSurface(prev2.surface) && isLoudSurface(candidate)) score += 20;
          if (req.nextPreferred) {
            if (isLoudSurface(req.nextPreferred) && isLoudSurface(candidate)) score += 80;
            else if (req.nextPreferred === candidate) score += 35;
          }
          if (score < bestScore) {
            bestScore = score;
            surface = candidate;
          }
        });
      }
      const loudness: Loudness =
        surface === 'photo' || surface === 'dark' || surface === 'accent'
          ? 'loud'
          : surface === 'tint'
            ? 'medium'
            : 'quiet';
      const slot: RhythmSlot = { kind: req.kind, surface, loudness, density: req.density, device: req.device };
      slots.push(slot);
      return slot;
    },
    pickDevice<T extends string>(candidates: readonly T[]): T {
      const prevDevice = slots.at(-1)?.device;
      return candidates.find((d) => d !== prevDevice) ?? candidates[0]!;
    },
  };
}

/** Natural preferred surface of each rubric, used by the rhythm planner for lookahead once `order` is known. */
function rubricPreferredSurface(
  id: RubricId,
  t: GlossyTheme,
  ctx: { hasOpenerPhoto: boolean; numbersPoster: boolean; hasQuiz: boolean },
): Surface {
  switch (id) {
    case 'dossier':
    case 'blitz':
    case 'bag':
    case 'people':
    case 'horoscope':
    case 'rules':
    case 'letter':
      return 'tint';
    case 'interview':
      return ctx.hasOpenerPhoto ? 'photo' : 'paper';
    case 'playlist':
      return 'dark';
    case 'numbers':
      return ctx.numbersPoster ? 'dark' : 'paper';
    case 'games':
      return ctx.hasQuiz ? 'tint' : 'accent';
    case 'photos':
      return 'photo';
    default:
      return t.quotes === 'editorial' ? 'paper' : 'paper';
  }
}

/** True for drafts made from the answers without a model: the offline generator and the customer's preview. */
function fromAnswers(input: TemplateInput): boolean {
  return input.draft.generator === 'template' || input.draft.generator === 'preview';
}

function buildMagazine(input: TemplateInput, metrics: FontMetrics, arr: Arrangement, plan: Plan): Built {
  const c = new Composer(input, metrics);
  const m = c.materials;
  const hero = m.text('hero', 'heroName') || input.source.subject;
  const issue: Issue = {
    hero,
    name: heroName(hero, m.text('hero', 'heroKind'), input.draft.art?.hero),
    occasion: m.optionLabel('hero', 'occasion'),
    eventDate: m.text('hero', 'eventDate'),
    month: issueMonth(m.text('hero', 'eventDate')),
    templateDraft: fromAnswers(input),
    art: input.draft.art,
  };
  const birthYear = /^(\d{4})-/.exec(m.text('hero', 'birthday'))?.[1];
  const eventYear = /^(\d{4})-/.exec(issue.eventDate)?.[1];
  if (birthYear) issue.birthYear = birthYear;
  if (birthYear && eventYear && ['birthday', 'jubilee'].includes(m.text('hero', 'occasion'))) {
    const age = Number(eventYear) - Number(birthYear);
    if (age > 0 && age < 120) issue.age = age;
  }
  const title = issue.templateDraft ? templateTitle(hero, m.text('interview', 'threeWords')) : input.draft.title;
  const dropped = new Set(plan.dropped);

  // Photo pools.
  const coverPhotos = c.resolve(m.photos('photos', 'cover'));
  const gallery = c.resolve(m.photos('photos', 'gallery'));
  const childhood = c.resolve(m.photos('photos', 'childhood'));
  const owner = [...coverPhotos, ...gallery];
  const portraits = owner.filter((p) => p.height > p.width * 1.05);
  // The first cover photo with a clear person wins: it can stand in front of the masthead.
  const coverPhoto = coverPhotos.find((p) => p.silhouette) ?? coverPhotos[0] ?? portraits[0] ?? owner[0];
  if (!coverPhoto) c.warn('Нет фото для обложки: добавьте портрет героя крупным планом');
  const nextPortrait = () => portraits.find((p) => !c.isUsed(p)) ?? owner.find((p) => !c.isUsed(p));
  // The hero on the collage pages: a photo with a clear figure not used yet, else the next free portrait. When the
  // photos are few, the collage repeats the cover portrait rather than taking a photo from the photo story.
  const figures = owner.filter(hasFigure);
  const nextFigure = () => (owner.filter((p) => !c.isUsed(p)).length > 4 ? (figures.find((p) => !c.isUsed(p)) ?? nextPortrait()) : coverPhoto);
  const nextPhoto = () => gallery.find((p) => !c.isUsed(p)) ?? owner.find((p) => !c.isUsed(p));

  // The style the customer chose, with the accent taken from the cover photo.
  const s = styles(themeFor(m.text('hero', 'tone'), coverPhoto?.vivid), plan.scale);
  const t = s.t;

  // Material of every rubric, so the order, the posters and the editor's letter know what the issue holds.
  const interview = interviewSection(input);
  const pull = interview ? pullQuote(c, interview) : undefined;
  const tastes = favorites(c);
  const events = timeline(c);
  const facts = m
    .list('numbers', 'facts')
    .map((f) => ({ value: asText(f.value), label: asText(f.label) }))
    .filter((f) => f.value && f.label);
  const sign = zodiac(m.text('hero', 'birthday'));
  const horoscope = issue.art?.horoscope.trim() ?? '';
  const rules = m.list('rules', 'rules').map((x) => asText(x.text)).filter(Boolean);
  const friends = friendEntries(c);
  const essay = essaySection(input);
  // Pages of one idea: what is in the bag (from the blitz answer), the playlist, the AI's facts from the answers.
  const bag = listItems(m.text('blitz', 'pockets'));
  const tracks = playlist(m);
  const artFacts = (issue.art?.facts ?? []).map((x) => x.trim()).filter(Boolean);
  const bagPageOn = bag.length >= 3 && arr.order.includes('bag') && !dropped.has('bag');
  // The bag answer gets its own page: the blitz does not repeat it.
  const blitz = blitzItems(c).filter((x) => !(bagPageOn && x.field === 'pockets'));
  const people: Person[] = m
    .list('people', 'people')
    .map((p) => ({ name: asText(p.name), who: asText(p.who), about: asText(p.about), photo: c.resolve(asPhotos(p.photo))[0] }))
    .filter((p) => p.name);
  const places: Place[] = m
    .list('places', 'places')
    .map((p) => ({ name: asText(p.name), story: asText(p.story), photos: c.resolve(asPhotos(p.photos)) }))
    .filter((p) => p.name);
  const letter = { text: m.text('letter', 'text'), signature: m.text('letter', 'signature') };
  const letterPhoto = c.resolve(m.photos('letter', 'photo'))[0];
  const allPhotos = owner.length + childhood.length + friends.reduce((n, f) => n + f.photos.length, 0);

  // Games for the guests, made from the answers: a quiz and a word search.
  const quiz = quizQuestions(c, issue, sign?.name, facts);
  const hidden = puzzleWords(c, issue, friends.map((f) => f.oneWord));
  const has: Record<RubricId, boolean> = {
    dossier: hasDossier(c),
    interview: Boolean(interview),
    blitz: blitz.length >= 3,
    tastes: tastes.length >= 3,
    bag: bag.length >= 3,
    playlist: tracks.length >= 3,
    facts: artFacts.length >= 6,
    timeline: events.length >= 2,
    thenNow: childhood.length > 0,
    people: people.length > 0,
    places: places.length > 0,
    numbers: facts.length >= 2,
    horoscope: Boolean(horoscope && sign),
    rules: rules.length > 0,
    friends: friends.length > 0,
    games: quiz.length >= 4 || hidden.length >= 5,
    photos: allPhotos > 0,
    letter: Boolean(letter.text),
  };
  const order = arr.order.filter((id) => has[id] && !dropped.has(id));

  // Posters between the rubrics: each after the rubric it belongs to, spread out so they never pile up.
  const candidates = posterCandidates(c, issue, { interview, pull, friends });
  const placed = candidates.slice(0, plan.posters);
  const after = assignPosters(placed, order);

  // Rhythm plan: now that `order`, `after` and `plan` are known, every page receives its surface & loudness from here.
  const rhythm = createRhythmPlan();
  const backPreferred: Surface = t.quotes === 'editorial' ? 'paper' : 'dark';
  const rubricLookaheadCtx = {
    hasOpenerPhoto: owner.length > 1,
    numbersPoster: facts.length <= 3,
    hasQuiz: quiz.length >= 4,
  };
  const nextPreferredAfter = (index: number): Surface => {
    const id = order[index];
    if (id && (after.get(id)?.length ?? 0) > 0) return t.quotes === 'editorial' ? 'dark' : 'accent';
    const nextId = order[index + 1];
    if (nextId) return rubricPreferredSurface(nextId, t, rubricLookaheadCtx);
    return plan.keepsakes > 0 ? 'paper' : backPreferred;
  };
  const posterSurfaces: Surface[] = t.quotes === 'editorial' ? ['dark', 'paper', 'accent', 'tint'] : ['accent', 'dark', 'tint', 'paper'];
  const posters = (id: RubricId, index: number) => {
    const nextPref = order[index + 1] ? rubricPreferredSurface(order[index + 1]!, t, rubricLookaheadCtx) : backPreferred;
    for (const poster of after.get(id) ?? []) {
      const slot = rhythm.next({
        kind: poster.kind === 'quote' ? 'quote' : 'manifesto',
        surfaces: posterSurfaces,
        density: 'airy',
        device: 'poster',
        nextPreferred: nextPref,
      });
      posterPage(c, s, issue, poster, slot.surface);
    }
  };

  const contents: ContentsEntry[] = [];
  const mark = (title: string, note: string) => contents.push({ title, note, page: c.pages.length + 1 });
  const rendered: Array<RubricId | 'album'> = [];
  let photo = { min: 0, comfortable: 0, max: 0 };

  // 1. Cover
  rhythm.next({ kind: 'cover', surfaces: [t.cover === 'airy' ? 'paper' : 'photo'], density: 'airy', device: 'cover', pin: true });
  coverPage(c, s, issue, coverPhoto, coverLines(input, c, issue), issue.art?.tagline.trim() || templateTagline(issue, m.text('hero', 'city')));

  // 2–3. Contents and letter (contents are filled in at the end, when page numbers are known)
  rhythm.next({ kind: 'contents', surfaces: ['paper'], density: 'dense', device: 'index', pin: true });
  const contentsPage = c.addPage('contents', A4, t.paper);
  const contentsPhoto = nextPhoto();
  if (contentsPhoto) {
    c.image(contentsPage, contentsPhoto, { x: A4.w * 0.56, y: -BLEED, w: A4.w * 0.44 + BLEED, h: A4.h + 2 * BLEED });
    shade(c, s, contentsPage, A4.h - mm(40), A4.h + BLEED, 0.45, 'up');
    photoCaption(c, s, contentsPage, `${hero}. Фото из личного архива`, { x: A4.w * 0.56 + mm(6), y: A4.h - mm(16), w: A4.w * 0.44 - mm(12), h: mm(4) }, { surface: 'photo', credit: true, maxLines: 1 });
  }
  const letterSlot = rhythm.next({ kind: 'letter', surfaces: ['paper'], density: 'airy', device: 'letter', pin: true });
  letterPage(c, s, issue, title, coverPhoto, order, letterSlot.surface);

  const keepsakes = () => {
    if (plan.keepsakes <= 0) return;
    contents.push({ title: 'Пожелания гостей', note: 'Страницы для автографов на празднике', page: c.pages.length + 1 });
    // Signatures and photo frames alternate, so the guest pages read as a section of the party, not as blanks.
    for (let i = 0; i < plan.keepsakes; i++) {
      const nextPref = i === plan.keepsakes - 1 ? (order.at(-1) === 'letter' ? 'tint' : backPreferred) : (i % 2 === 1 ? 'paper' : 'tint');
      if (i % 2 === 1) {
        const slot = rhythm.next({ kind: 'wishes', surfaces: ['tint', 'paper'], density: 'airy', device: 'photo-frames', nextPreferred: nextPref });
        partyPhotosPage(c, s, issue, slot.surface);
      } else {
        const slot = rhythm.next({ kind: 'wishes', surfaces: ['paper', 'tint'], density: 'airy', device: 'guest-lines', nextPreferred: nextPref });
        guestBookPage(c, s, issue, i / 2, slot.surface);
      }
    }
  };

  const render: Record<RubricId, (index: number) => void> = {
    dossier: (index) => {
      const r = rubric(issue, 'dossier', { title: issue.hero, deck: '' });
      mark('Досье', r.deck);
      const slot = rhythm.next({ kind: 'dossier', surfaces: ['tint', 'paper'], density: 'dense', device: 'split', nextPreferred: nextPreferredAfter(index) });
      dossierPage(c, s, issue, r, nextPortrait(), slot.surface);
    },
    interview: (index) => {
      const r = rubric(issue, 'interview', { title: interview!.heading, deck: m.text('interview', 'threeWords') });
      mark('Большое интервью', r.deck || 'История героя номера');
      interviewPages(c, s, issue, interview!, r, pull, nextPhoto(), nextPhoto, plan.room > 0, rhythm, nextPreferredAfter(index));
    },
    blitz: (index) => {
      const r = rubric(issue, 'blitz', { title: `Блиц: ${issue.hero}`, deck: '' });
      mark(r.title, `${blitz.length} ${plural(blitz.length, ['вопрос', 'вопроса', 'вопросов'])} без раздумий`);
      const interviewStyle = blitz.length > 3 && blitz.reduce((n, item) => n + item.answer.length, 0) > 44 * blitz.length;
      const slot = rhythm.next({
        kind: 'blitz',
        surfaces: interviewStyle ? ['paper', 'tint'] : ['tint', 'paper'],
        density: blitz.length <= 3 ? 'airy' : 'dense',
        device: 'qa-grid',
        nextPreferred: nextPreferredAfter(index),
      });
      blitzPage(c, s, issue, r, blitz, slot.surface);
    },
    tastes: (index) => {
      const r = rubric(issue, 'tastes', { title: tastes.slice(0, 3).map((x) => x.value).join(', '), deck: '' });
      mark(r.title, 'Еда, музыка, места и коронная фраза');
      // Room to spare: the tastes over two pages, in larger cells.
      const perPage = plan.room === 2 && tastes.length > 3 ? Math.ceil(tastes.length / 2) : tastes.length;
      for (let i = 0; i < tastes.length; i += perPage) {
        const chunk = tastes.slice(i, i + perPage);
        const slot = rhythm.next({
          kind: 'tastes',
          surfaces: ['paper', 'tint'],
          density: chunk.length <= 3 ? 'airy' : 'dense',
          device: 'tastes',
          nextPreferred: i + perPage < tastes.length ? 'paper' : nextPreferredAfter(index),
        });
        tastesCollage(c, s, issue, r, chunk, i === 0, slot.surface);
      }
    },
    bag: (index) => {
      const r = rubric(issue, 'bag', { title: issue.name.kind === 'he' ? 'Что в карманах' : 'Что в сумке', deck: '' });
      mark(r.title, `${bag.length} ${plural(bag.length, ['вещь', 'вещи', 'вещей'])}, без которых не выходит из дома`);
      const slot = rhythm.next({ kind: 'bag', surfaces: ['tint', 'paper'], density: 'airy', device: 'diagram', nextPreferred: nextPreferredAfter(index) });
      bagPage(c, s, issue, r, bag, slot.surface);
    },
    playlist: (index) => {
      const r = rubric(issue, 'playlist', { title: 'Что играет в наушниках', deck: '' });
      mark(r.title, tracks.map((x) => x.artist || x.title).slice(0, 3).join(', '));
      const slot = rhythm.next({ kind: 'playlist', surfaces: ['dark', 'tint', 'paper'], density: 'dense', device: 'player', nextPreferred: nextPreferredAfter(index) });
      playlistPage(c, s, issue, r, tracks, nextPortrait(), slot.surface);
    },
    facts: (index) => {
      const r = rubric(issue, 'facts', { title: issue.hero, deck: '' });
      mark(`${artFacts.length} ${plural(artFacts.length, ['факт', 'факта', 'фактов'])}`, `${about(issue.name, true)} — из ответов друзей и близких`);
      const slot = rhythm.next({ kind: 'facts', surfaces: ['paper', 'tint'], density: 'dense', device: 'facts-grid', nextPreferred: nextPreferredAfter(index) });
      factsPage(c, s, issue, r, artFacts, nextPortrait(), slot.surface);
    },
    timeline: (index) => {
      const r = rubric(issue, 'timeline', { title: 'Жизнь в датах', deck: `${events[0]!.year} — ${events.at(-1)!.year}` });
      mark(r.title, 'Хронология');
      timelinePages(c, s, issue, r, events, plan.room > 0, rhythm, nextPreferredAfter(index));
    },
    thenNow: (index) => {
      const r = rubric(issue, 'thenNow', { title: 'Тогда и сейчас' });
      mark(r.title, 'Из семейного альбома');
      const freeChildhood = childhood.filter((p) => !c.isUsed(p));
      const willAlbum = freeChildhood.length >= 3 && !dropped.has('album');
      const nowPhoto = nextPortrait();
      // When no separate album page will follow (2 childhood photos, or album dropped), use 2–3 childhood photos on then-now itself.
      const thenPhotos = willAlbum ? freeChildhood.slice(0, 1) : freeChildhood.slice(0, 3);
      const device = !nowPhoto ? 'childhood-hero' : thenPhotos.length >= 2 ? 'then-now-triptych' : 'split-halves';
      const slot = rhythm.next({ kind: 'then-now', surfaces: ['paper', 'tint'], density: 'airy', device, nextPreferred: willAlbum ? 'tint' : nextPreferredAfter(index) });
      thenAndNowPage(c, s, issue, r, thenPhotos, nowPhoto, m.text('interview', 'childhood'), m.text('hero', 'city'), slot.surface);
      // The other childhood photos get a page of their own instead of going to the photo story.
      const remainingAlbum = childhood.filter((p) => !c.isUsed(p)).slice(0, 4);
      if (remainingAlbum.length >= 2 && !dropped.has('album')) {
        const albumSlot = rhythm.next({ kind: 'album', surfaces: ['tint', 'paper'], density: 'airy', device: 'album-grid', nextPreferred: nextPreferredAfter(index) });
        const albumNote = m.text('interview', 'touches') || m.text('blitz', 'bestGift') || '';
        albumPage(
          c,
          s,
          issue,
          rubric(issue, 'album', { title: 'Семейный альбом', deck: '' }),
          remainingAlbum,
          albumSlot.surface,
          { city: m.text('hero', 'city'), note: albumNote },
        );
        rendered.push('album');
      }
    },
    people: (index) => {
      const r = rubric(issue, 'people', { title: 'Близкий круг', deck: people.map((p) => p.name).slice(0, 4).join(', ') });
      mark(r.title, `${people.length} ${plural(people.length, ['человек', 'человека', 'человек'])} рядом с героем`);
      const nextPref = nextPreferredAfter(index);
      peoplePages(c, s, issue, r, people, plan.room > 0, () =>
        rhythm.next({ kind: 'people', surfaces: ['tint', 'paper'], density: plan.room > 0 ? 'airy' : 'dense', device: 'people-grid', nextPreferred: nextPref }).surface,
      );
    },
    places: (index) => {
      const r = rubric(issue, 'places', { title: 'Места силы', deck: places.map((p) => p.name).slice(0, 3).join(', ') });
      mark(r.title, places.map((p) => p.name).slice(0, 3).join(', '));
      const nextPref = nextPreferredAfter(index);
      placesPages(c, s, issue, r, places, plan.room > 0, () =>
        rhythm.next({ kind: 'places', surfaces: ['paper', 'tint'], density: 'airy', device: 'places', nextPreferred: nextPref }).surface,
      );
    },
    numbers: (index) => {
      const r = rubric(issue, 'numbers', { title: `${issue.hero} в цифрах` });
      mark(r.title, `${facts.length} ${plural(facts.length, ['факт', 'факта', 'фактов'])} о герое`);
      const perPage = plan.room === 2 ? 2 : 8;
      for (let i = 0; i < facts.length; i += perPage) {
        const chunk = facts.slice(i, i + perPage);
        const fig = i === 0 ? nextFigure() : undefined;
        const isPoster = chunk.length <= 3;
        const hasPortrait = !isPoster && chunk.length <= 6 && Boolean(fig);
        const surfaces: Surface[] = isPoster ? ['dark', 'tint', 'paper'] : hasPortrait ? ['paper', 'tint', 'dark'] : ['dark', 'paper', 'tint'];
        const slot = rhythm.next({
          kind: 'numbers',
          surfaces,
          density: isPoster ? 'airy' : 'dense',
          device: 'numerals',
          nextPreferred: i + perPage < facts.length ? 'paper' : nextPreferredAfter(index),
        });
        numbersCollage(c, s, issue, r, chunk, fig, i === 0, slot.surface);
      }
    },
    horoscope: (index) => {
      const r = rubric(issue, 'horoscope', { title: sign!.name });
      mark('Гороскоп номера', `${sign!.name}: что звёзды говорят о герое`);
      const slot = rhythm.next({ kind: 'horoscope', surfaces: ['tint', 'paper'], density: 'airy', device: 'wheel', nextPreferred: nextPreferredAfter(index) });
      horoscopePage(c, s, issue, r, sign!, horoscope, slot.surface);
    },
    rules: (index) => {
      const r = rubric(issue, 'rules', { title: 'Правила жизни', deck: m.text('hero', 'profession') });
      mark(r.title, `${rules.length} ${plural(rules.length, ['правило', 'правила', 'правил'])} героя`);
      rulesPages(c, s, issue, r, rules, nextPortrait(), plan.room, rhythm, nextPreferredAfter(index));
    },
    friends: (index) => {
      const r = rubric(issue, 'friends', { title: 'Говорят друзья' });
      mark(r.title, `${friends.length} ${plural(friends.length, ['история', 'истории', 'историй'])} из первых уст`);
      const words = friends.map((f) => ({ word: f.oneWord, author: f.author })).filter((w) => w.word);
      const hasWords = words.length >= 2;
      const afterFriendsPref: Surface = hasWords ? 'accent' : essay ? 'paper' : nextPreferredAfter(index);
      if (plan.spacious) friends.forEach((friend, i) => friendFeaturePage(c, s, issue, friend, i, rhythm, i === friends.length - 1 ? afterFriendsPref : undefined));
      else friendsPages(c, s, issue, r, friends, rhythm, afterFriendsPref);
      if (hasWords) {
        const wordSlot = rhythm.next({
          kind: 'words',
          surfaces: ['accent', 'dark', 'tint', 'paper'],
          density: 'airy',
          device: 'word-cloud',
          nextPreferred: essay ? 'paper' : nextPreferredAfter(index),
        });
        wordsCollage(c, s, issue, rubric(issue, 'words', { title: `${issue.hero} одним словом` }), words, nextFigure(), wordSlot.surface);
      }
      // Friends' essay (AI drafts only)
      if (essay) {
        mark(essay.heading, 'Портрет, собранный из историй друзей');
        essayPages(c, s, issue, essay, nextPhoto(), rhythm, nextPreferredAfter(index));
      }
    },
    games: (index) => {
      mark('Игры для гостей', 'Тест и филворд: кто знает героя лучше');
      const hasPuzzle = hidden.length >= 5;
      if (quiz.length >= 4) {
        const slot = rhythm.next({ kind: 'quiz', surfaces: ['tint', 'paper'], density: 'dense', device: 'quiz-cards', nextPreferred: hasPuzzle ? 'accent' : nextPreferredAfter(index) });
        quizPage(c, s, issue, quiz, slot.surface);
      }
      if (hasPuzzle) {
        const slot = rhythm.next({ kind: 'puzzle', surfaces: ['accent', 'dark', 'tint', 'paper'], density: 'dense', device: 'word-grid', nextPreferred: nextPreferredAfter(index) });
        puzzlePage(c, s, issue, hidden, slot.surface);
      }
    },
    photos: (index) => {
      // Photos the later rubrics still need stay out of the story.
      const later = new Set(order.slice(index + 1));
      const pool = storyPool(c, { owner, childhood, friends, later, laterNeeds: genericPhotoNeeds(later, { letterPhoto: Boolean(letterPhoto) }) });
      photo = photoCapacity(pool);
      const story = after.get('photos') ?? [];
      after.delete('photos');
      const r = rubric(issue, 'photos', { title: 'Лучшие кадры' });
      if (plan.photoPages > 0 && pool.length > 0) mark(r.title, 'Фотосессия');
      photoStory(c, s, issue, r, pool, plan.photoPages, story, rhythm, nextPreferredAfter(index));
    },
    letter: (index) => {
      const r = rubric(issue, 'letter', { title: 'Письмо герою' });
      mark(r.title, letter.signature ? `От: ${letter.signature}` : 'Несколько слов от того, кто собрал этот номер');
      const nextPref = nextPreferredAfter(index);
      heroLetterPages(c, s, issue, r, letter, letterPhoto ?? nextPortrait(), () =>
        rhythm.next({ kind: 'hero-letter', surfaces: ['tint', 'paper'], density: 'airy', device: 'letter', nextPreferred: nextPref }).surface,
      );
    },
  };

  order.forEach((id, index) => {
    // The customer's letter closes the issue: the guest pages, if any, come before it.
    if (id === 'letter' && index === order.length - 1) keepsakes();
    const before = c.pages.length;
    render[id](index);
    if (c.pages.length > before) rendered.push(id);
    posters(id, index);
  });
  if (order.at(-1) !== 'letter') keepsakes();
  if (order.includes('photos') === false && allPhotos > 0) {
    const left = [...owner, ...childhood].filter((p) => !c.isUsed(p)).length;
    if (left > 0) c.warn(`Фотосессия убрана из номера: ${left} фото в него не вошли`);
  }

  const backSlot = rhythm.next({
    kind: 'back',
    surfaces: t.quotes === 'editorial' ? ['paper', 'tint', 'dark'] : ['dark', 'paper', 'tint'],
    density: 'airy',
    device: 'back-cover',
  });
  backCover(c, s, issue, m.text('favorites', 'phrase'), input.draft.cards.at(-1)?.title, input.source.issueUrl, backSlot.surface);
  fillContents(c, s, contentsPage, issue, contents);
  return {
    composer: c,
    title,
    pages: c.pages.length,
    photo,
    posterCount: candidates.length,
    ownPosters: placed.filter((p) => p.own).length,
    rendered,
  };
}

/**
 * Posters the materials allow, best first: the friends' wishes, the hero's own short answers (the lesson, advice,
 * the signature phrase, the dream…), the three words as a manifesto, then strong sentences of the interview.
 * Nothing that is already the pull quote of the interview.
 */
function posterCandidates(
  c: Composer,
  issue: Issue,
  material: { interview: { body: string } | undefined; pull: string | undefined; friends: Friend[] },
): Poster[] {
  const m = c.materials;
  const seen = new Set<string>(material.pull ? [normalize(material.pull)] : []);
  const out: Poster[] = [];
  const quote = (text: string, author: string, anchor: string, own: boolean) => {
    const clean = text.trim().replace(/^[«"]|[»"]$/g, '');
    if (clean.length < 8 || clean.length > 220 || seen.has(normalize(clean))) return;
    seen.add(normalize(clean));
    out.push({ kind: 'quote', text: clean, author, anchor, own });
  };
  for (const friend of material.friends) if (friend.wish) quote(friend.wish, friend.author, 'photos', false);
  const own: Array<[string, string, RubricId]> = [
    ['interview', 'lesson', 'interview'],
    ['interview', 'advice', 'timeline'],
    ['favorites', 'phrase', 'tastes'],
    ['interview', 'dream', 'dossier'],
    ['blitz', 'happiness', 'blitz'],
    ['interview', 'touches', 'people'],
  ];
  for (const [step, field, anchor] of own) quote(m.text(step, field), issue.hero, anchor, true);
  const words = m
    .text('interview', 'threeWords')
    .split(/[,;.\n]+|\s+и\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
  if (words.length >= 2 && words.length <= 4 && words.every((w) => w.length <= 24)) out.push({ kind: 'words', words: words.map(capitalize), anchor: 'dossier', own: true });
  // Sentences of the interview are the editor's words, not the hero's: at most one, as the very last resort before
  // the guest pages, signed as a line of the interview (not as the hero's quote).
  // The friends' stories are their own words: their strongest sentences can stand on a page, signed.
  for (const friend of material.friends) {
    const sentences = paragraphs(friend.story)
      .flatMap((p) => p.split(/(?<=[.!?…])\s+/))
      .map((x) => x.trim())
      .filter((x) => x.length >= 50 && x.length <= 170);
    const best = sentences.sort((a, b) => b.length - a.length)[0];
    if (best) quote(best.replace(/[.]$/, ''), friend.author, 'friends', false);
  }
  if (material.interview) {
    const line = paragraphs(material.interview.body)
      .map((p) => (issue.templateDraft ? (splitLabel(p)?.value ?? p) : p))
      .flatMap((p) => p.split(/(?<=[.!?])\s+/))
      .find((x) => x.length >= 50 && x.length <= 160 && !/[«»]/.test(x));
    if (line) quote(line.replace(/[.]$/, ''), 'из большого интервью', 'interview', true);
  }
  return out;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function capitalize(word: string): string {
  return word.charAt(0).toLocaleUpperCase('ru-RU') + word.slice(1);
}

/**
 * Which rubric each poster follows: its own when it is in the issue and has no poster yet, otherwise the rubric
 * with the fewest posters so far. Never after the customer's closing letter.
 */
function assignPosters(posters: Poster[], order: RubricId[]): Map<RubricId, Poster[]> {
  const slots = order.filter((id, i) => !(id === 'letter' && i === order.length - 1));
  const out = new Map<RubricId, Poster[]>();
  if (slots.length === 0) return out;
  const load = (id: RubricId) => out.get(id)?.length ?? 0;
  for (const poster of posters) {
    const own = slots.find((id) => id === poster.anchor);
    const target = own && load(own) === 0 ? own : slots.reduce((best, id) => (load(id) < load(best) ? id : best), slots[0]!);
    out.set(target, [...(out.get(target) ?? []), poster]);
  }
  return out;
}

/** Generic photos (not their own) the rubrics take: the photo story leaves that many when it comes before them. */
function genericPhotoNeeds(later: ReadonlySet<RubricId>, options: { letterPhoto: boolean }): number {
  const needs: Partial<Record<RubricId, number>> = { dossier: 1, interview: 2, thenNow: 1, rules: 1, friends: 1, playlist: 1, facts: 1, letter: options.letterPhoto ? 0 : 1 };
  return [...later].reduce((n, id) => n + (needs[id] ?? 0), 0);
}

/** Photos for the story: everything not placed yet, minus what the rubrics after it will need. */
function storyPool(
  c: Composer,
  material: { owner: PhotoRef[]; childhood: PhotoRef[]; friends: Friend[]; later: ReadonlySet<RubricId>; laterNeeds: number },
): PhotoRef[] {
  const { owner, childhood, friends, later } = material;
  const unused = (p: PhotoRef) => !c.isUsed(p);
  const ownerLeft = owner.filter(unused);
  // Portraits first: that is what the dossier, the rules and the letter take.
  const reserve = new Set([...ownerLeft.filter((p) => p.height > p.width), ...ownerLeft].slice(0, material.laterNeeds));
  const pool = [
    ...ownerLeft.filter((p) => !reserve.has(p)),
    ...(later.has('thenNow') ? [] : childhood.filter(unused)),
    ...friends.flatMap((f) => (later.has('friends') ? f.photos.slice(1) : f.photos)).filter(unused),
  ];
  return [...new Set(pool)];
}

function blitzItems(c: Composer): Array<{ field: string; question: string; answer: string }> {
  const m = c.materials;
  return BLITZ_FIELDS.map((id) => ({ field: id as string, question: m.field('blitz', id)?.label ?? '', answer: m.text('blitz', id) })).filter((x) => x.question && x.answer);
}

// ---------- Rubrics ----------

function letterPage(c: Composer, s: Styles, issue: Issue, title: string, portrait: PhotoRef | undefined, order: RubricId[], surface: Surface = 'paper') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('letter', A4, p.bg);
  let y = rubricHeader(c, s, page, {
    kicker: 'Письмо редактора',
    title,
    w: mm(150),
    size: 40,
    minSize: 24,
    maxLines: 4,
    titleMaxH: mm(56),
    surface,
    gapAfter: mm(10),
  });
  const sy = y;
  const lead = issue.templateDraft || !c.input.draft.lead.trim() ? templateLetter(c, issue, order) : c.input.draft.lead;
  // A short letter is set larger: it should hold the page, not sit in its corner.
  const leadRoom = A4.h - BOTTOM - mm(34) - y - mm(34);
  const leadScale = [1.6, 1.45, 1.3, 1.15].find((k) => c.measure(paragraphs(lead).map((par) => ({ text: par, style: { ...s.lede, size: s.lede.size * k, leading: 1.45 } })), mm(112)) <= leadRoom) ?? 1.15;
  const leadStyle: TextStyle = { ...s.lede, size: s.lede.size * leadScale, leading: 1.45, color: p.ink };
  const leadFlow = withDropCap(c, s, page, paragraphs(lead).map((par) => ({ text: par, style: leadStyle })), { x: MARGIN, y, w: mm(112), h: mm(120) });
  const { used } = c.text(page, leadFlow.flowables, leadFlow.frame);
  y = leadFlow.frame.y + used + mm(8);
  c.fit(page, 'С любовью,', { ...s.deck, size: 13, color: p.ink }, { x: MARGIN, y, w: mm(80), h: mm(7) }, { minSize: 9, maxLines: 1 });
  // Allowed script accent #1 of 2: the editorial signature.
  scriptWord(c, s, page, 'редакция Cover Me', { x: MARGIN, y: y + mm(6), w: mm(100), h: mm(15) }, { angle: -3 });

  // Side column: the hero portrait print (clean, without tape or sticker).
  const side = { x: MARGIN + mm(122), w: CONTENT.w - mm(122) };
  if (portrait) {
    const w = side.w + mm(4);
    const h = printHeight(portrait, w, true, 1.15);
    const cx = side.x + side.w / 2 - mm(1);
    print(c, s, page, portrait, { cx, cy: sy + h / 2 + mm(3), w, angle: 2, caption: issue.hero, ratio: 1.15, tape: false, focusY: 0.25 });
  }
  // Impressum at the foot of the page, like a real masthead.
  const credits = c.input.source.contributions.map((x) => x.authorName);
  const impY = A4.h - BOTTOM - mm(34);
  rule(c, s, page, MARGIN, impY, CONTENT.w, { variant: 'strong', surface });
  const cols = columns({ x: MARGIN, y: impY + mm(5), w: CONTENT.w, h: mm(28) }, 3, GUTTER);
  const blocks: Array<[string, string]> = [
    ['Герой номера', issue.hero],
    ['Над номером работали', credits.length > 0 ? credits.slice(0, 10).join(', ') : 'Редакция Cover Me'],
    ['Выпуск', [`№ 01, ${issue.month.toLowerCase()}`, issue.occasion].filter(Boolean).join(' · ')],
  ];
  blocks.forEach(([label, value], i) => {
    c.fit(page, label, { ...s.label, color: p.muted }, { ...cols[i]!, h: mm(4) }, { minSize: 5, maxLines: 1 });
    c.fit(page, value, { font: t.fonts.sans, size: 8.5, leading: 1.35, color: p.ink }, { ...cols[i]!, y: cols[i]!.y + mm(5.5), h: mm(22) }, { minSize: 6.5, maxLines: 5 });
  });
  folio(c, s, page, issue, undefined, { surface });
}

function fillContents(c: Composer, s: Styles, page: Page, issue: Issue, entries: ContentsEntry[]) {
  const t = s.t;
  const width = A4.w * 0.56 - MARGIN - mm(8);
  let y = rubricHeader(c, s, page, {
    kicker: 'В этом номере',
    title: 'Содержание',
    w: width,
    size: 40,
    minSize: 22,
    maxLines: 1,
    titleMaxH: mm(20),
    rule: 'short',
    surface: 'paper',
    gapAfter: mm(6),
  });
  const list = entries.slice(0, 14);
  const step = Math.min(mm(21), (A4.h - BOTTOM - mm(10) - y) / Math.max(1, list.length));
  for (const entry of list) {
    c.fit(page, String(entry.page).padStart(2, '0'), { font: t.fonts.numeral, size: 28, leading: 1, color: s.kicker.color }, { x: MARGIN, y, w: mm(18), h: mm(11) }, { minSize: 16, maxLines: 1 });
    const used = c.fit(page, entry.title, { font: t.fonts.serifBold, size: 14, leading: 1.1, color: t.ink, uppercase: t.headlineUppercase }, { x: MARGIN + mm(20), y: y + mm(0.5), w: width - mm(20), h: mm(7) }, { minSize: 9, maxLines: 1 });
    c.fit(page, entry.note, { font: t.fonts.sans, size: 8, leading: 1.3, color: t.muted }, { x: MARGIN + mm(20), y: y + used + mm(1.5), w: width - mm(20), h: mm(5) }, { minSize: 6, maxLines: 1 });
    rule(c, s, page, MARGIN, y + step - mm(3), width, { surface: 'paper', thickness: 0.5 });
    y += step;
  }
  folio(c, s, page, issue, 2, { surface: 'paper' });
}

function hasDossier(c: Composer): boolean {
  const m = c.materials;
  return ['birthday', 'profession', 'city'].some((f) => m.text('hero', f)) || Boolean(m.text('interview', 'threeWords'));
}

function dossierPage(c: Composer, s: Styles, issue: Issue, r: { title: string; deck: string }, portrait: PhotoRef | undefined, surface: Surface = 'tint') {
  const t = s.t;
  const p = palette(t, surface);
  const m = c.materials;
  const page = c.addPage('dossier', A4, p.bg);
  let x = MARGIN;
  if (portrait && t.portraitShape === 'circle') {
    // Tender: a large round portrait at the top, the file below it.
    const d = mm(96);
    c.image(page, portrait, { x: (A4.w - d) / 2, y: TOP, w: d, h: d }, { shape: 'circle', focusY: 0.25 });
    c.rect(page, { x: (A4.w - d) / 2 - mm(3), y: TOP - mm(3), w: d + mm(6), h: d + mm(6) }, undefined, { stroke: { color: p.accent, width: 0.6 }, radius: (d + mm(6)) / 2 });
  } else if (portrait) {
    const split = A4.w * 0.46;
    c.image(page, portrait, { x: -BLEED, y: -BLEED, w: split + BLEED, h: A4.h + 2 * BLEED }, { focusY: 0.25 });
    if (c.pages.length % 2 === 0) {
      c.rect(page, { x: -BLEED, y: A4.h - mm(28), w: split + BLEED, h: mm(28) + BLEED }, undefined, {
        gradient: { color: t.shadow, stops: [[0, 0], [0.5, 0.14], [1, 0.4]] },
      });
    }
    x = split + mm(10);
  }
  const round = Boolean(portrait) && t.portraitShape === 'circle';
  const top = round ? TOP + mm(108) : TOP;
  const w = A4.w - x - MARGIN;
  let y = rubricHeader(c, s, page, {
    kicker: 'Досье',
    title: r.title,
    deck: r.deck,
    x,
    y: top,
    w,
    size: round ? 40 : 42,
    minSize: 22,
    maxLines: 2,
    titleMaxH: mm(30),
    surface,
    gapAfter: mm(8),
  });

  const birthday = m.text('hero', 'birthday');
  const rows: Array<[string, string]> = [
    ['Дата рождения', birthday ? formatDate(birthday) : ''],
    ['Знак зодиака', zodiac(birthday)?.name ?? ''],
    ['Город', m.text('hero', 'city')],
    ['Чем занимается', m.text('hero', 'profession')],
    ['Повод номера', [issue.occasion, issue.eventDate ? formatDate(issue.eventDate) : ''].filter(Boolean).join(', ')],
    ['В трёх словах', m.text('interview', 'threeWords')],
    ['Мечтает', m.text('interview', 'dream')],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  // Two columns of facts under a round portrait, one column beside a tall one.
  const colCount = round ? 2 : 1;
  const colW = (w - GUTTER * (colCount - 1)) / colCount;
  const startY = y;
  // Beside a tall portrait the rows share the height of the page, with larger type when there is room.
  const step = Math.min(mm(32), (A4.h - BOTTOM - mm(4) - y) / Math.max(1, rows.length));
  const roomy = !round && step > mm(25);
  rows.forEach(([label, value], i) => {
    const col = round ? i % 2 : 0;
    const cx = x + col * (colW + GUTTER);
    const rowY = round ? startY + Math.floor(i / 2) * mm(19) : roomy ? startY + i * step : y;
    if (rowY > A4.h - BOTTOM - mm(14)) return;
    rule(c, s, page, cx, rowY, colW, { variant: 'accent', surface, thickness: 0.6 });
    c.fit(page, label, { ...s.label, color: p.muted }, { x: cx, y: rowY + mm(3), w: colW, h: mm(4) }, { minSize: 5, maxLines: 1 });
    const h = c.fit(page, value, { ...(roomy ? { ...s.value, size: s.value.size * 1.3 } : s.value), color: p.ink }, { x: cx, y: rowY + mm(8), w: colW, h: round ? mm(10) : roomy ? step - mm(11) : mm(20) }, { minSize: 9, maxLines: round ? 1 : 3 });
    if (!round) y += h + mm(12);
  });
  const folioOnPhoto = Boolean(portrait) && !round && c.pages.length % 2 === 0;
  folio(c, s, page, issue, undefined, folioOnPhoto ? { surface, color: t.onPhoto } : { surface });
}

function interviewSection(input: TemplateInput): { heading: string; body: string } | undefined {
  const sections = editorialSections(input, STRUCTURAL_STEPS);
  if (fromAnswers(input)) {
    const step = input.product.steps.find((x) => x.id === 'interview');
    const title = step?.title.trim().toLowerCase();
    const found = sections.find((x) => x.heading.trim().toLowerCase() === title);
    if (found || !step) return found;
    // A draft without the interview section (e.g. built before the questionnaire changed): straight from the answers.
    const body = describeAnswers(step, input.source.answers.interview);
    return body ? { heading: step.title, body } : undefined;
  }
  return sections.find((x) => /интервью/i.test(x.heading)) ?? sections.find((x) => !/друз|правил|хронолог/i.test(x.heading));
}

function essaySection(input: TemplateInput): { heading: string; body: string } | undefined {
  if (fromAnswers(input)) return undefined;
  return editorialSections(input, []).find((x) => /друз/i.test(x.heading) && !/инсайд/i.test(x.heading));
}

function interviewPages(
  c: Composer,
  s: Styles,
  issue: Issue,
  section: { heading: string; body: string },
  r: { title: string; deck: string },
  pullText: string | undefined,
  opener: PhotoRef | undefined,
  spare: () => PhotoRef | undefined,
  room: boolean,
  rhythm: RhythmPlan,
  nextPreferred: Surface,
) {
  const t = s.t;
  // Opener: full-bleed photo with the headline set over it.
  if (opener) {
    rhythm.next({ kind: 'article', surfaces: ['photo'], density: 'airy', device: 'photo-opener', pin: true });
    const page = c.addPage('article', A4, t.shadow);
    c.image(page, opener, FULL_BLEED);
    shade(c, s, page, A4.h - mm(130), A4.h + BLEED, 0.7, 'up');
    kicker(c, s, page, 'Большое интервью', { x: MARGIN, y: A4.h - mm(96), w: CONTENT.w, h: mm(5) }, { surface: 'photo' });
    const used = c.fit(page, issue.hero, { ...s.headline, size: 118, color: t.onPhoto, uppercase: true }, { x: MARGIN, y: A4.h - mm(88), w: CONTENT.w, h: mm(44) }, { minSize: 44, maxLines: 1 });
    // Allowed script accent #2 of 2: the cover-story deck on the interview opener.
    if (r.deck) scriptWord(c, s, page, r.deck, { x: MARGIN + mm(6), y: A4.h - mm(86) + used * 0.72, w: CONTENT.w - mm(12), h: mm(22) }, { angle: -3, color: t.onPhoto, size: 40 });
  }

  // Text pages: lede, Q&A or prose in two columns, a shared pullQuote component.
  const flowables = articleFlowables(section, s, issue.templateDraft, room ? 1.15 : 1);
  const colW = (CONTENT.w - GUTTER) / 2;
  let story: Story | undefined;
  let capUsed = 0;
  let first = true;
  while (!story?.done) {
    const slot = rhythm.next({ kind: 'article', surfaces: ['paper', 'tint'], density: 'dense', device: 'columns', nextPreferred });
    const surface = slot.surface;
    const p = palette(t, surface);
    const page = c.addPage('article', A4, p.bg);
    let top = TOP;
    if (first) {
      top = rubricHeader(c, s, page, {
        kicker: 'Большое интервью',
        title: opener ? r.title : issue.hero,
        size: 40,
        minSize: 22,
        maxLines: 2,
        titleMaxH: mm(30),
        rule: 'short',
        credit: `Текст: редакция Cover Me   ·   Фото: из личного архива ${issue.name.gen}`,
        surface,
        gapAfter: mm(8),
      });
    }
    let [left, right] = columns({ x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top }, 2, GUTTER) as [Box, Box];
    if (!story) {
      const capped = withDropCap(c, s, page, flowables, left);
      capUsed = left.h - capped.frame.h;
      left = capped.frame;
      story = c.story(capped.flowables, colW);
    }
    let banded = false;
    // A short interview leaves the page half empty: give its lower part to a photo.
    if (first && story.remainingHeight < (left.h + right.h) * 0.5) {
      const band = Math.min(mm(110), left.h - story.remainingHeight / 2 - mm(70));
      const photo = band > mm(60) ? spare() : undefined;
      if (photo) {
        c.image(page, photo, { x: -BLEED, y: A4.h - band, w: A4.w + 2 * BLEED, h: band + BLEED });
        left = { ...left, h: left.h - band - mm(6) + BOTTOM };
        right = { ...right, h: right.h - band - mm(6) + BOTTOM };
        banded = true;
      }
    }
    // An interview a little longer than one column: balanced columns, the pull quote across the page under them.
    const quoteSpace = pullText ? mm(56) : 0;
    const balanced = first && !banded && story.remainingHeight > left.h * 0.8 && story.remainingHeight <= 2 * left.h - quoteSpace - mm(24);
    if (balanced) {
      const colH = Math.min(right.h, (story.remainingHeight + capUsed) / 2 + mm(10));
      c.flow(page, story, [{ ...left, h: colH - capUsed }, { ...right, h: colH }]);
      if (pullText) {
        const qy = top + colH + mm(8);
        renderPullQuote(c, s, page, pullText, { x: MARGIN, y: qy, w: CONTENT.w * 0.85, h: A4.h - BOTTOM - qy }, {
          surface,
          rule: 'bar',
          size: s.pull.size * 1.35,
          minSize: 12,
          maxLines: 4,
        });
      }
      folio(c, s, page, issue, undefined, { surface });
      first = false;
      continue;
    }
    const frames = [left, right];
    if (first && pullText) {
      const quoteH = mm(52);
      frames[1] = { ...right, h: right.h - quoteH - mm(4) };
      const qy = right.y + right.h - quoteH;
      renderPullQuote(c, s, page, pullText, { x: right.x, y: qy, w: right.w, h: quoteH }, {
        surface,
        rule: 'full',
        size: s.pull.size * 1.2,
        minSize: 14,
        maxLines: 5,
      });
    }
    c.flow(page, story, frames);
    folio(c, s, page, issue, undefined, { surface });
    first = false;
  }
}

/**
 * A drop cap on the first paragraph when the style has them: the first lines are set beside
 * the letter, the rest of the paragraph continues at full width in the returned frame.
 */
function withDropCap(c: Composer, s: Styles, page: Page, flowables: Flowable[], frame: Box): { flowables: Flowable[]; frame: Box } {
  const head = flowables[0];
  if (!s.t.dropCap || !head) return { flowables, frame };
  const { rest, used } = dropCap(c, s, page, head.text, head.style, frame);
  if (!used) return { flowables, frame };
  return {
    flowables: [{ ...head, text: rest }, ...flowables.slice(1)],
    frame: { ...frame, y: frame.y + used, h: frame.h - used },
  };
}

/** Prose with a lede; "Question: answer" lines become Q&A only in drafts of the template generator. */
function articleFlowables(section: { heading: string; body: string }, s: Styles, qa: boolean, scale = 1): Flowable[] {
  const items = paragraphs(section.body);
  const body = { ...s.body, size: s.body.size * scale };
  const question = { ...s.question, size: s.question.size * scale };
  const lede = { ...s.lede, size: s.lede.size * scale };
  return items.flatMap((p, i): Flowable[] => {
    const pair = qa ? splitLabel(p) : null;
    if (pair) return [{ text: pair.label, style: question, keepWithNext: true, spaceBefore: i === 0 ? 0 : 7 * scale }, { text: pair.value, style: body }];
    if (i === 0) return [{ text: p, style: lede }];
    return [{ text: p, style: body }];
  });
}

function pullQuote(c: Composer, section: { body: string }): string | undefined {
  const m = c.materials;
  const candidates = [m.text('interview', 'lesson'), m.text('favorites', 'phrase'), m.text('interview', 'dream'), m.text('interview', 'advice')];
  const own = candidates.find((x) => x && x.length <= 160);
  if (own) return own.replace(/^[«"]|[»"]$/g, '');
  const sentence = paragraphs(section.body)
    .map((p) => (fromAnswers(c.input) ? (splitLabel(p)?.value ?? p) : p))
    .flatMap((p) => p.split(/(?<=[.!?])\s+/))
    .find((x) => x.length >= 40 && x.length <= 140);
  return sentence?.replace(/[.]$/, '');
}

function favorites(c: Composer): Array<{ label: string; value: string }> {
  const m = c.materials;
  const fields: Array<[string, string]> = [
    ['food', 'Еда'],
    ['drink', 'Напиток'],
    ['music', 'Музыка'],
    ['film', 'Кино'],
    ['place', 'Место'],
    ['phrase', 'Коронная фраза'],
  ];
  return fields.map(([id, label]) => ({ label, value: m.text('favorites', id) })).filter((f) => f.value);
}


function timeline(c: Composer): Array<{ year: string; title: string; photo?: PhotoRef }> {
  const yearOf = (label: string) => Number(label.match(/\d{4}/u)?.[0]) || parseInt(label, 10) || 0;
  return c.materials
    .list('timeline', 'events')
    .map((e) => ({ year: asText(e.year), title: asText(e.title), photo: c.resolve(asPhotos(e.photo))[0] }))
    .filter((e) => e.year && e.title)
    .sort((a, b) => yearOf(a.year) - yearOf(b.year));
}

function timelinePages(
  c: Composer,
  s: Styles,
  issue: Issue,
  r: { title: string; deck: string },
  events: Array<{ year: string; title: string; photo?: PhotoRef }>,
  room: boolean,
  rhythm: RhythmPlan,
  nextPreferred: Surface,
) {
  const t = s.t;
  // Room: taller rows and larger photos of the time.
  const photoRow = room ? mm(62) : mm(44);
  const textRow = room ? mm(32) : mm(24);
  const rowOf = (event: { photo?: PhotoRef }) => (event.photo ? photoRow : textRow);
  const open = (first: boolean) => {
    const surface = rhythm.next({ kind: 'timeline', surfaces: ['paper', 'tint'], density: 'dense', device: 'timeline', nextPreferred }).surface;
    const p = palette(t, surface);
    const page = c.addPage('timeline', A4, p.bg);
    const top = first
      ? rubricHeader(c, s, page, {
          kicker: 'Хронология',
          title: r.title,
          deck: r.deck,
          surface,
          size: 54,
          minSize: 26,
          maxLines: 2,
          titleMaxH: mm(40),
          deckMaxLines: 1,
          gapAfter: mm(10),
        })
      : TOP + mm(2);
    return { page, y: top, surface, p };
  };

  // Events split evenly over the pages they need (no lone event on a last page), rows spaced to fill each page.
  let current = open(true);
  const firstCap = A4.h - BOTTOM - current.y;
  const nextCap = A4.h - BOTTOM - (TOP + mm(2));
  const total = events.reduce((h, e) => h + rowOf(e), 0);
  const split = (limit: (page: number) => number) => {
    const pages: Array<typeof events> = [[]];
    let used = 0;
    for (const event of events) {
      const cap = limit(pages.length - 1);
      if (used + rowOf(event) > cap && pages.at(-1)!.length > 0) {
        pages.push([]);
        used = 0;
      }
      pages.at(-1)!.push(event);
      used += rowOf(event);
    }
    return pages;
  };
  const capOf = (i: number) => (i === 0 ? firstCap : nextCap);
  const greedy = split(capOf);
  const share = total / greedy.length + Math.max(photoRow, textRow) / 2;
  const even = split((i) => Math.min(capOf(i), share));
  const pages = even.length === greedy.length ? even : greedy;

  pages.forEach((group, index) => {
    if (index > 0) current = open(false);
    const { page, surface, p } = current;
    const pictures = group.filter(event => event.photo);
    let y = current.y;
    let x = MARGIN, w = CONTENT.w;
    if (pictures.length === 1) {
      // One archival photograph gets a portrait column; its date keys it to the chronology.
      const event = pictures[0]!;
      const pw = CONTENT.w * 0.42;
      const ph = Math.min(capOf(index) - mm(13), pw * 1.6);
      c.image(page, event.photo!, { x, y, w: pw, h: ph });
      photoCaption(c, s, page, event.year, { x, y: y + ph + mm(2), w: pw, h: mm(7) }, { surface, maxLines: 2 });
      x += pw + GUTTER;
      w -= pw + GUTTER;
    } else if (pictures.length > 1) {
      const gap = mm(2);
      const pw = (w - (pictures.length - 1) * gap) / pictures.length;
      const ph = Math.min(capOf(index) * 0.38, pw * 1.22);
      pictures.forEach((event, i) => {
        const px = x + i * (pw + gap);
        c.image(page, event.photo!, { x: px, y, w: pw, h: ph });
        photoCaption(c, s, page, event.year, { x: px, y: y + mm(2) + ph, w: pw, h: mm(6) }, { surface, maxLines: 1 });
      });
      y += ph + mm(11);
    }
    const sparse = pictures.length === 0 && group.length <= 3;
    const side = pictures.length !== 1;
    const dateW = side ? w * (sparse ? 0.44 : 0.25) : w;
    const copyW = side ? w - dateW - GUTTER : w;
    const copyStyle = { font: t.fonts.serif, size: sparse ? 27 : 19, leading: 1.15, color: p.ink };
    const weights = group.map(event => mm(side ? 12 : 19) + c.measure([{ text: event.title, style: copyStyle }], copyW));
    const totalWeight = weights.reduce((sum, v) => sum + v, 0);
    const space = A4.h - BOTTOM - y;
    group.forEach((event, i) => {
      const h = space * weights[i]! / totalWeight;
      rule(c, s, page, x, y, w, { surface });
      const dateH = c.fit(page, event.year, { font: t.fonts.numeral, size: sparse ? 88 : side ? 39 : 31, leading: 1.04, color: p.accent },
        { x, y: y + mm(3), w: dateW, h: side ? h - mm(6) : h * 0.35 }, { minSize: 9, maxLines: 2 });
      const textY = y + (side ? mm(3) : dateH + mm(5));
      c.fit(page, event.title, copyStyle, { x: side ? x + dateW + GUTTER : x, y: textY, w: copyW, h: y + h - textY - mm(2) },
        { minSize: 8, maxLines: 14 });
      y += h;
    });
    folio(c, s, page, issue, undefined, { surface });
  });
}

/** A zodiac wheel with the hero's sign and the AI's playful forecast. */
function horoscopePage(c: Composer, s: Styles, issue: Issue, r: { title: string; deck: string }, sign: { name: string; dates: string; index: number }, text: string, surface: Surface = 'tint') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('horoscope', A4, p.bg);
  kicker(c, s, page, 'Гороскоп номера', { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(5) }, { surface });
  // The wheel: twelve segments, the hero's highlighted.
  const cx = A4.w / 2;
  const cy = TOP + mm(66);
  const outer = mm(52);
  const inner = mm(36);
  page.elements.push({ type: 'ellipse', cx, cy, rx: outer, ry: outer, stroke: { color: p.ink, width: 0.8 } });
  page.elements.push({ type: 'ellipse', cx, cy, rx: inner, ry: inner, stroke: { color: p.ink, width: 0.5 } });
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12 - Math.PI / 2;
    const a2 = (Math.PI * 2 * (i + 1)) / 12 - Math.PI / 2;
    if (i === sign.index) {
      const pt = (rad: number, ang: number) => `${(cx + rad * Math.cos(ang)).toFixed(2)} ${(cy + rad * Math.sin(ang)).toFixed(2)}`;
      page.elements.push({ type: 'path', d: `M${pt(inner, a)} L${pt(outer, a)} A${outer} ${outer} 0 0 1 ${pt(outer, a2)} L${pt(inner, a2)} A${inner} ${inner} 0 0 0 ${pt(inner, a)} Z`, fill: p.accent });
    }
    page.elements.push({ type: 'line', from: { x: cx + inner * Math.cos(a), y: cy + inner * Math.sin(a) }, to: { x: cx + outer * Math.cos(a), y: cy + outer * Math.sin(a) }, color: p.ink, width: 0.5 });
  }
  c.fit(page, sign.name, { font: t.fonts.displayItalic, size: 30, leading: 1, color: p.ink, align: 'center', uppercase: t.headlineUppercase }, { x: cx - inner + mm(4), y: cy - mm(7), w: inner * 2 - mm(8), h: mm(12) }, { minSize: 14, maxLines: 1 });
  c.fit(page, sign.dates, { ...s.label, color: p.muted, align: 'center' }, { x: cx - inner, y: cy + mm(6), w: inner * 2, h: mm(4) }, { minSize: 5, maxLines: 1 });

  const top = cy + outer + mm(14);
  const used = c.fit(page, r.title === sign.name ? `Звёзды ${about(issue.name)}` : r.title, { ...s.headline, size: 36, color: p.ink, align: 'center' }, { x: MARGIN, y: top, w: CONTENT.w, h: mm(24) }, { minSize: 20, maxLines: 2 });
  const textY = top + used + mm(10);
  const textW = CONTENT.w - mm(24);
  const textH = A4.h - BOTTOM - textY;
  // A short horoscope is set larger rather than leaving the page half-empty.
  const set = (k: number) => paragraphs(text).map((par) => ({ text: par, style: { ...s.lede, size: s.lede.size * k, leading: 1.45, color: p.ink, align: 'center' as const } }));
  const scale = [1.35, 1.2, 1.1, 1].find((k) => c.measure(set(k), textW) <= textH - mm(8)) ?? 1;
  c.text(page, set(scale), { x: MARGIN + mm(12), y: textY, w: textW, h: textH });
  folio(c, s, page, issue, undefined, { surface });
}

/**
 * «Тогда и сейчас»: 3 deterministic editorial compositions by childhood photo count and current portrait availability
 * (no tilted polaroids, no half-empty bottom):
 *  - 1 childhood + current portrait: split-page full-bleed Then|Now halves with big year numerals + full-width story band.
 *  - 2–3 childhood + current portrait (when no separate album page): asymmetric triptych/grid pairing childhood with now.
 *  - No current portrait: childhood-led full-width editorial with oversized birth-year numeral and scaled story.
 */
function thenAndNowPage(
  c: Composer,
  s: Styles,
  issue: Issue,
  r: { title: string; deck: string },
  thenPhotos: PhotoRef[],
  now: PhotoRef | undefined,
  story: string,
  city: string,
  surface: Surface = 'paper',
) {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('then-now', A4, p.bg);
  const sameAsDefault = r.title.trim().toLowerCase() === 'тогда и сейчас';
  const eventYear = /^(\d{4})-/.exec(issue.eventDate)?.[1];
  const spanDeck = r.deck || (issue.birthYear && eventYear ? `${issue.birthYear} — ${eventYear}${city ? ` · ${city}` : ''}` : city);
  const top = rubricHeader(c, s, page, {
    kicker: sameAsDefault ? 'Из семейного альбома' : 'Тогда и сейчас',
    title: r.title,
    deck: spanDeck,
    surface,
    size: 44,
    minSize: 20,
    maxLines: 2,
    gapAfter: mm(6),
  });

  const cleanStory = story.trim();
  const shortStory = cleanStory.length > 0 && cleanStory.length <= 95;
  // Reserve a grounded bottom band that matches the copy length so there is never an empty void below.
  const bottomBandH = cleanStory ? (shortStory ? mm(44) : mm(56)) : mm(15);
  const visualBottom = A4.h - BOTTOM - bottomBandH - mm(6);
  const visualH = Math.max(mm(110), visualBottom - top);
  const thenYear = issue.birthYear || '';
  const nowYear = eventYear || '';

  if (now && thenPhotos.length === 1) {
    // Variant 1: Split-page full-bleed Then | Now halves with big year numerals.
    const spineGap = mm(1.6);
    const halfW = (A4.w + 2 * BLEED - spineGap) / 2;
    const leftBox: Box = { x: -BLEED, y: top, w: halfW, h: visualH };
    const rightBox: Box = { x: -BLEED + halfW + spineGap, y: top, w: halfW, h: visualH };
    c.image(page, thenPhotos[0]!, leftBox, { focusY: 0.28 });
    c.image(page, now, rightBox, { focusY: 0.28 });
    // Soft bottom shade across both halves so the big numerals & «Тогда / Сейчас» labels read crisply over any photo.
    shade(c, s, page, top + visualH - mm(54), top + visualH, 0.72, 'up');
    // Re-draw crisp center spine hairline over the shade so the two halves read as distinct panels.
    c.rect(page, { x: A4.w / 2 - spineGap / 2, y: top, w: spineGap, h: visualH }, p.bg);

    const numY = top + visualH - mm(26);
    const lblY = top + visualH - mm(34);
    const halfTextW = A4.w / 2 - MARGIN - mm(5);
    c.fit(page, 'Тогда', { ...s.caption, size: 8, color: t.onPhoto, tracking: 1.6, uppercase: false }, { x: MARGIN, y: lblY, w: halfTextW, h: mm(5) }, { minSize: 6.5, maxLines: 1 });
    c.fit(page, thenYear || 'Тогда', { font: t.fonts.numeral, size: thenYear ? 48 : 34, leading: 1, color: t.onPhoto }, { x: MARGIN, y: numY, w: halfTextW, h: mm(20) }, { minSize: 22, maxLines: 1 });

    const rightTextX = A4.w / 2 + mm(5);
    c.fit(page, 'Сейчас', { ...s.caption, size: 8, color: t.onPhoto, tracking: 1.6, uppercase: false, align: 'right' }, { x: rightTextX, y: lblY, w: halfTextW, h: mm(5) }, { minSize: 6.5, maxLines: 1 });
    c.fit(page, nowYear || 'Сейчас', { font: t.fonts.numeral, size: nowYear ? 48 : 34, leading: 1, color: t.onPhoto, align: 'right' }, { x: rightTextX, y: numY, w: halfTextW, h: mm(20) }, { minSize: 22, maxLines: 1 });
  } else if (now && thenPhotos.length >= 2) {
    // Variant 2: 2–3 childhood photos paired with current portrait in an editorial split triptych.
    const gap = mm(4);
    const leftW = (CONTENT.w - gap) * 0.46;
    const rightW = CONTENT.w - leftW - gap;
    const rightX = MARGIN + leftW + gap;
    const capH = mm(12);
    const photosH = visualH - capH;
    const count = Math.min(thenPhotos.length, 2);
    const cellH = (photosH - gap * (count - 1)) / count;
    thenPhotos.slice(0, 2).forEach((ph, i) => {
      c.image(page, ph, { x: MARGIN, y: top + i * (cellH + gap), w: leftW, h: cellH }, { focusY: 0.28 });
    });
    c.image(page, now, { x: rightX, y: top, w: rightW, h: photosH }, { focusY: 0.28 });
    // Aligned numeral/label strip beneath both columns.
    const capY = top + photosH + mm(2.5);
    c.fit(page, thenYear ? `${thenYear} · Тогда` : 'Тогда', { font: t.fonts.numeral, size: 17, leading: 1, color: p.accent }, { x: MARGIN, y: capY, w: leftW, h: mm(8) }, { minSize: 11, maxLines: 1 });
    c.fit(page, nowYear ? `${nowYear} · Сейчас` : 'Сейчас', { font: t.fonts.numeral, size: 17, leading: 1, color: p.ink, align: 'right' }, { x: rightX, y: capY, w: rightW, h: mm(8) }, { minSize: 11, maxLines: 1 });
  } else {
    // Variant 3: Childhood-only editorial (no spare current portrait).
    const gap = mm(4);
    const capH = mm(16);
    const photosH = visualH - capH;
    if (thenPhotos.length === 1) {
      c.image(page, thenPhotos[0]!, { x: -BLEED, y: top, w: A4.w + 2 * BLEED, h: photosH }, { focusY: 0.3 });
    } else if (thenPhotos.length === 2) {
      const colW = (CONTENT.w - gap) / 2;
      c.image(page, thenPhotos[0]!, { x: MARGIN, y: top, w: colW, h: photosH }, { focusY: 0.28 });
      c.image(page, thenPhotos[1]!, { x: MARGIN + colW + gap, y: top, w: colW, h: photosH }, { focusY: 0.28 });
    } else {
      const leftW = (CONTENT.w - gap) * 0.56;
      const rightW = CONTENT.w - leftW - gap;
      const smallH = (photosH - gap) / 2;
      c.image(page, thenPhotos[0]!, { x: MARGIN, y: top, w: leftW, h: photosH }, { focusY: 0.28 });
      c.image(page, thenPhotos[1]!, { x: MARGIN + leftW + gap, y: top, w: rightW, h: smallH }, { focusY: 0.3 });
      c.image(page, thenPhotos[2]!, { x: MARGIN + leftW + gap, y: top + smallH + gap, w: rightW, h: smallH }, { focusY: 0.3 });
    }
    const barY = top + photosH + mm(3);
    c.fit(page, thenYear || 'Тогда', { font: t.fonts.numeral, size: 30, leading: 1, color: p.accent }, { x: MARGIN, y: barY, w: mm(54), h: mm(11) }, { minSize: 16, maxLines: 1 });
    photoCaption(c, s, page, ['Тогда', city, issue.hero].filter(Boolean).join('  ·  '), { x: MARGIN + mm(56), y: barY + mm(4), w: CONTENT.w - mm(56), h: mm(5) }, { surface, align: 'right', credit: true, maxLines: 1 });
  }

  // Grounded bottom editorial band: scaled story quote or clean two-column archive footer.
  const bandY = visualBottom + mm(5);
  rule(c, s, page, MARGIN, bandY, CONTENT.w, { variant: 'hairline', surface });
  if (cleanStory) {
    const railW = mm(34);
    const storyX = MARGIN + railW + GUTTER;
    const storyW = CONTENT.w - railW - GUTTER;
    const storyH = A4.h - BOTTOM - (bandY + mm(5));
    c.fit(page, 'Из детства', { ...s.label, color: p.accent }, { x: MARGIN, y: bandY + mm(5), w: railW, h: mm(5) }, { minSize: 5.5, maxLines: 1 });
    if (thenYear && nowYear) {
      c.fit(page, `${Number(nowYear) - Number(thenYear)} лет спустя`, { ...s.caption, size: 6.5, color: p.muted, uppercase: false }, { x: MARGIN, y: bandY + mm(11), w: railW, h: mm(5) }, { minSize: 5.5, maxLines: 1 });
    }
    renderPullQuote(c, s, page, cleanStory, { x: storyX, y: bandY + mm(4), w: storyW, h: storyH }, {
      surface,
      rule: 'none',
      size: shortStory ? 24 : 18,
      minSize: 11,
      maxLines: shortStory ? 3 : 5,
      color: p.ink,
    });
    rule(c, s, page, MARGIN, A4.h - BOTTOM, CONTENT.w, { variant: 'hairline', surface });
  } else {
    photoCaption(
      c,
      s,
      page,
      ['Тогда', thenYear, city].filter(Boolean).join('  ·  '),
      { x: MARGIN, y: bandY + mm(3.5), w: CONTENT.w / 2, h: mm(5) },
      { surface, credit: true, maxLines: 1 },
    );
    photoCaption(
      c,
      s,
      page,
      ['Сейчас', issue.month || nowYear].filter(Boolean).join('  ·  '),
      { x: MARGIN + CONTENT.w / 2, y: bandY + mm(3.5), w: CONTENT.w / 2, h: mm(5) },
      { surface, align: 'right', credit: true, maxLines: 1 },
    );
  }
  folio(c, s, page, issue, undefined, { surface });
}

function rulesPages(c: Composer, s: Styles, issue: Issue, r: { title: string; deck: string }, rules: string[], portrait: PhotoRef | undefined, room: 0 | 1 | 2, rhythm: RhythmPlan, nextPreferred: Surface) {
  const t = s.t;
  // The spacious issue already reserves a page per rule. Otherwise share a page and flow
  // genuinely long free-text responses into continuation frames instead of clipping them.
  const groups = room === 2 ? rules.map(ruleText => [ruleText]) : [rules];
  groups.forEach((group, groupIndex) => {
    const large = group.length <= 3;
    const dense = group.length >= 8;
    const surface = rhythm.next({
      kind: 'rules',
      surfaces: large ? ['tint', 'paper'] : ['paper', 'tint'],
      density: large ? 'airy' : 'dense',
      device: 'numbered-list',
      nextPreferred: groupIndex < groups.length - 1 ? 'paper' : nextPreferred,
    }).surface;
    const p = palette(t, surface);
    const page = c.addPage('rules', A4, p.bg);
    const photo = groupIndex === 0 && !dense ? portrait : undefined;
    const railW = photo ? CONTENT.w * (large ? 0.35 : 0.38) : 0;
    const headingW = photo ? CONTENT.w - railW - GUTTER : CONTENT.w;
    let y = rubricHeader(c, s, page, {
      kicker: groupIndex === 0 && r.title.toLocaleLowerCase('ru-RU') !== 'правила жизни' ? 'Правила жизни' : undefined,
      title: r.title,
      deck: groupIndex === 0 ? r.deck : '',
      w: headingW,
      surface,
      size: groupIndex === 0 ? 50 : 27,
      minSize: 16,
      maxLines: 3,
      titleMaxH: mm(40),
      deckSize: 14,
      deckMaxLines: 3,
      continuation: groupIndex > 0,
      gapAfter: 0,
    });
    if (photo) {
      const ph = large ? railW * 1.05 : CONTENT.h;
      c.image(page, photo, { x: A4.w - MARGIN - railW, y: TOP, w: railW, h: ph });
      if (large) y = Math.max(y, TOP + ph);
    }
    y += mm(9);
    const areaW = large ? CONTENT.w : headingW;
    const cols = dense ? 2 : 1;
    const gap = 2 * GUTTER;
    const colW = (areaW - gap * (cols - 1)) / cols;
    const numW = large ? mm(19) : mm(12);
    const bodyW = colW - numW;
    const h = A4.h - BOTTOM - y;
    const style = { font: large ? t.fonts.display : t.fonts.serif, size: large ? 56 : dense ? 28 : 31, leading: 1.13, color: p.ink };
    const count = (i: number) => String(groupIndex + i + 1).padStart(2, '0');
    // Measure at reading size first: unusually long single rules may exceed even a whole page.
    const heights = (size: number) => group.map(text => mm(7) + c.measure([{ text, style: { ...style, size } }], bodyW));
    const minHeights = heights(12);
    const split = dense ? balancedColumnBreak(minHeights) : group.length;
    const ranges = dense ? [[0, split], [split, group.length]] as const : [[0, group.length]] as const;
    if (ranges.some(([start, end]) => minHeights.slice(start, end).reduce((sum, n) => sum + n, 0) > h)) {
      const copyAt = (size: number) => group.flatMap((text, i): Flowable[] => [
        { text: count(i), style: { ...s.label, color: p.accent }, keepWithNext: true, spaceBefore: i ? mm(4) : 0 },
        { text, style: { ...s.body, size, leading: 1.3, color: p.ink } },
      ]);
      let story = c.story(copyAt(12), colW);
      // Use spare space on the continuation for larger type throughout the article.
      const extraPages = Math.max(0, Math.ceil((story.remainingHeight / cols - h) / CONTENT.h));
      const budget = cols * (h + extraPages * CONTENT.h - mm(8) * (1 + extraPages));
      for (const size of [16, 14.5, 13]) {
        const larger = c.story(copyAt(size), colW);
        if (larger.remainingHeight <= budget) {
          story = larger;
          break;
        }
      }
      let sheet = page, sheetSurface = surface, startY = y;
      while (!story.done) {
        const available = A4.h - BOTTOM - startY;
        const balancedH = Math.min(available, story.remainingHeight / cols + mm(6));
        c.flow(sheet, story, ranges.map((_, i) => ({
          x: MARGIN + i * (colW + gap), y: startY, w: colW, h: i < cols - 1 ? balancedH : available,
        })));
        folio(c, s, sheet, issue, undefined, { surface: sheetSurface });
        if (!story.done) {
          sheetSurface = rhythm.next({ kind: 'rules', surfaces: ['paper', 'tint'], density: 'dense', device: 'numbered-list', nextPreferred }).surface;
          sheet = c.addPage('rules', A4, palette(t, sheetSurface).bg);
          startY = TOP;
        }
      }
      return;
    }
    const ideal = heights(style.size);
    ranges.forEach(([start, end], col) => {
      const x = MARGIN + col * (colW + gap);
      const minimum = minHeights.slice(start, end).reduce((sum, n) => sum + n, 0);
      const weight = ideal.slice(start, end).reduce((sum, n) => sum + n, 0);
      let row = y;
      for (let i = start; i < end; i++) {
        const rh = minHeights[i]! + (h - minimum) * ideal[i]! / weight;
        rule(c, s, page, x, row, colW, { surface });
        c.fit(page, count(i), { font: t.fonts.numeral, size: large ? 23 : 16, leading: 1, color: p.accent },
          { x, y: row + mm(4), w: numW - mm(2), h: rh - mm(5) }, { minSize: 8, maxLines: 1 });
        c.fit(page, group[i]!, style, { x: x + numW, y: row + mm(3), w: bodyW, h: rh - mm(6) },
          { minSize: 12, maxLines: Math.max(1, Math.ceil(rh / 12)), verticalAlign: large ? 'middle' : 'top' });
        row += rh;
      }
    });
    folio(c, s, page, issue, undefined, { surface });
  });
}

interface Friend {
  author: string;
  relation: string;
  story: string;
  wish: string;
  oneWord: string;
  photos: PhotoRef[];
}

function friendEntries(c: Composer): Friend[] {
  const step = c.input.product.steps.find((st) => st.audience === 'contributor');
  if (!step) return [];
  return c.input.source.contributions.map((contribution) => {
    const answers = contribution.answers[step.id] ?? {};
    return {
      author: contribution.authorName,
      relation: asText(answers.relation),
      story: asText(answers.story),
      wish: asText(answers.wish),
      oneWord: asText(answers.oneWord),
      photos: c.resolve(asPhotos(answers.photos)),
    };
  });
}

/** Renders a friend's name + relation byline and returns the y coordinate below it. */
function friendByline(
  c: Composer,
  s: Styles,
  page: Page,
  friend: Friend,
  box: { x: number; y: number; w: number },
  surface: Surface,
  options: { nameScale?: number; maxLines?: number; oneWord?: boolean } = {},
): number {
  const p = palette(s.t, surface);
  let y = box.y;
  const nameSize = s.author.size * (options.nameScale ?? 1.15);
  const nameH = c.fit(
    page,
    friend.author,
    { ...s.author, size: nameSize, color: p.ink },
    { x: box.x, y, w: box.w, h: mm(14) },
    { minSize: 10, maxLines: options.maxLines ?? 2 },
  );
  y += nameH + mm(1.4);
  const sub = [friend.relation, options.oneWord && friend.oneWord ? `«${friend.oneWord}»` : ''].filter(Boolean).join('  ·  ');
  if (sub) {
    const relH = c.fit(
      page,
      sub,
      { ...s.label, color: p.accent },
      { x: box.x, y, w: box.w, h: mm(5) },
      { minSize: 5.5, maxLines: 1 },
    );
    y += relH + mm(2.8);
  }
  return y;
}

/**
 * «Говорят друзья»: deterministic editorial variants by friend count, story length, and photos:
 *  - 1 friend → full portrait-led feature page (`friendFeaturePage`).
 *  - 2 friends (fits on one page) → two full-width stacked editorial bands (alternating photo/rail sides) with scaled copy and pull-quote wish.
 *  - 3 friends (fits on one page) → 1+2 photo-led layout (when ≥2 have photos) or 3 stacked horizontal editorial bands (text-led).
 *  - 4+ friends → strict 2-column editorial grid (2×2, 2×3, or 2×4) with rectangular photos, strong bylines, and balanced continuation pages.
 */
function friendsPages(c: Composer, s: Styles, issue: Issue, r: { title: string; deck: string }, friends: Friend[], rhythm: RhythmPlan, nextPreferred: Surface) {
  if (friends.length === 1) {
    friendFeaturePage(c, s, issue, friends[0]!, 0, rhythm, nextPreferred);
    return;
  }
  const t = s.t;
  const colW = (CONTENT.w - GUTTER) / 2;

  const styledFlowables = (friend: Friend, surface: Surface, scale = 1, includeWish = true): Flowable[] => {
    const p = palette(t, surface);
    const bodyStyle: TextStyle = {
      ...s.body,
      size: s.body.size * scale,
      leading: scale >= 1.15 ? 1.42 : s.body.leading,
      color: p.ink,
    };
    const wishStyle: TextStyle = { ...s.wish, size: s.wish.size * Math.min(scale, 1.18), color: p.accent };
    return [
      ...paragraphs(friend.story).map((par) => ({ text: par, style: bodyStyle })),
      ...(includeWish && friend.wish ? [{ text: `«${friend.wish}»`, style: wishStyle, spaceBefore: 4 }] : []),
    ];
  };

  /** Picks the largest readable body scale so short stories fill their allotted height cleanly. */
  const fitFlowables = (friend: Friend, surface: Surface, width: number, maxH: number, scales: number[], includeWish = true): Flowable[] => {
    const chosen = scales.find((k) => c.measure(styledFlowables(friend, surface, k, includeWish), width) <= maxH) ?? scales.at(-1)!;
    return styledFlowables(friend, surface, chosen, includeWish);
  };

  /** Draws a single editorial page for 2 or 3 friends (returns true if rendered, false if too tall for one page). */
  const renderTwoOrThree = (group: Friend[], firstPage: boolean, pageNextPref: Surface): boolean => {
    const previewHeights = group.map((f) => mm(24) + c.measure(styledFlowables(f, 'paper', 1), colW));
    const sumH = previewHeights.reduce((a, b) => a + b, 0);
    const estAvail = A4.h - BOTTOM - (firstPage ? TOP + mm(34) : TOP + mm(18));
    if (sumH > estAvail * 1.45) return false;

    const withPhotos = group.filter((f) => f.photos.some((ph) => !c.isUsed(ph))).length;
    const device = group.length === 2 ? 'friends-stacked' : withPhotos >= 2 ? 'friends-1plus2' : 'friends-bands';
    const surface = rhythm.next({ kind: 'friends', surfaces: ['paper', 'tint'], density: 'airy', device, nextPreferred: pageNextPref }).surface;
    const p = palette(t, surface);
    const page = c.addPage('friends', A4, p.bg);
    const top = firstPage
      ? rubricHeader(c, s, page, {
          kicker: 'Инсайды',
          title: r.title,
          deck: r.deck,
          surface,
          size: 46,
          minSize: 22,
          maxLines: 1,
          titleMaxH: mm(26),
          deckMaxLines: 1,
          rule: 'hairline',
          gapAfter: mm(7),
        })
      : rubricHeader(c, s, page, { title: r.title, surface, continuation: true, rule: 'hairline', gapAfter: mm(7) });
    const available = A4.h - BOTTOM - top;

    if (group.length === 2) {
      const bandGap = mm(9);
      const rowH = (available - bandGap) / 2;
      group.forEach((friend, i) => {
        const y0 = top + i * (rowH + bandGap);
        if (i > 0) rule(c, s, page, MARGIN, y0 - bandGap / 2, CONTENT.w, { variant: 'hairline', surface });
        const fresh = friend.photos.filter((ph) => !c.isUsed(ph));
        const flip = i % 2 === 1;
        if (fresh.length > 0) {
          const pw = CONTENT.w * 0.42;
          const px = flip ? A4.w - MARGIN - pw : MARGIN;
          const tx = flip ? MARGIN : MARGIN + pw + mm(8);
          const tw = CONTENT.w - pw - mm(8);
          if (fresh.length >= 2 && rowH >= mm(90)) {
            const phGap = mm(3);
            const ph = (rowH - phGap) / 2;
            c.image(page, fresh[0]!, { x: px, y: y0, w: pw, h: ph }, { focusY: 0.28 });
            c.image(page, fresh[1]!, { x: px, y: y0 + ph + phGap, w: pw, h: ph }, { focusY: 0.28 });
          } else {
            c.image(page, fresh[0]!, { x: px, y: y0, w: pw, h: rowH }, { focusY: 0.28 });
          }
          const ty = friendByline(c, s, page, friend, { x: tx, y: y0 + mm(1), w: tw }, surface, { nameScale: 1.35, oneWord: Boolean(!friend.wish) });
          const wishH = friend.wish ? Math.min(mm(30), rowH * 0.3) : 0;
          const storyMaxH = y0 + rowH - ty - (wishH ? wishH + mm(4) : mm(2));
          const flow = fitFlowables(friend, surface, tw, storyMaxH, [1.35, 1.22, 1.12, 1.02, 0.92], !wishH);
          c.text(page, flow, { x: tx, y: ty, w: tw, h: storyMaxH });
          if (friend.wish) {
            renderPullQuote(c, s, page, friend.wish, { x: tx, y: y0 + rowH - wishH, w: tw, h: wishH }, {
              surface,
              rule: 'bar',
              size: 16,
              minSize: 10,
              maxLines: 3,
            });
          }
        } else {
          // Photo-less friend in 2-friend stacked layout: editorial numeral + byline rail on one side, large story + pull-quote wish on the other.
          const railW = CONTENT.w * 0.3;
          const rx = flip ? A4.w - MARGIN - railW : MARGIN;
          const tx = flip ? MARGIN : MARGIN + railW + mm(8);
          const tw = CONTENT.w - railW - mm(8);
          c.fit(page, String(i + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 36, leading: 1, color: p.accent }, { x: rx, y: y0, w: railW, h: mm(15) }, { minSize: 18, maxLines: 1 });
          const afterBy = friendByline(c, s, page, friend, { x: rx, y: y0 + mm(17), w: railW }, surface, { nameScale: 1.25 });
          if (friend.oneWord) {
            rule(c, s, page, rx, afterBy + mm(2), mm(16), { variant: 'accent', surface });
            c.fit(page, friend.oneWord, { font: t.fonts.displayItalic, size: 22, leading: 1.05, color: p.accent }, { x: rx, y: afterBy + mm(6), w: railW, h: mm(14) }, { minSize: 12, maxLines: 2 });
          }
          const wishH = friend.wish ? Math.min(mm(30), rowH * 0.3) : 0;
          const storyMaxH = rowH - (wishH ? wishH + mm(4) : mm(2));
          const flow = fitFlowables(friend, surface, tw, storyMaxH, [1.45, 1.3, 1.18, 1.06, 0.95], !wishH);
          c.text(page, flow, { x: tx, y: y0 + mm(1), w: tw, h: storyMaxH });
          if (friend.wish) {
            renderPullQuote(c, s, page, friend.wish, { x: tx, y: y0 + rowH - wishH, w: tw, h: wishH }, {
              surface,
              rule: 'bar',
              size: 16,
              minSize: 10,
              maxLines: 3,
            });
          }
        }
      });
      rule(c, s, page, MARGIN, A4.h - BOTTOM, CONTENT.w, { variant: 'hairline', surface });
      folio(c, s, page, issue, undefined, { surface });
      return true;
    }

    // 3 friends: 1+2 composition when ≥2 friends have photos; otherwise 3 stacked horizontal editorial bands.
    if (withPhotos >= 2) {
      // Lead with the friend who has a photo and the longest story so the wider top band carries the richest text.
      const leadIndex = group.reduce((best, f, idx) => {
        const hasPh = f.photos.some((ph) => !c.isUsed(ph));
        const bestHasPh = group[best]!.photos.some((ph) => !c.isUsed(ph));
        if (hasPh && !bestHasPh) return idx;
        if (hasPh === bestHasPh && f.story.length > group[best]!.story.length) return idx;
        return best;
      }, 0);
      const lead = group[leadIndex]!;
      const rest = group.filter((_, idx) => idx !== leadIndex);
      const leadH = available * 0.43;
      const pw = CONTENT.w * 0.43;
      const leadPhoto = lead.photos.find((ph) => !c.isUsed(ph));
      if (leadPhoto) {
        c.image(page, leadPhoto, { x: MARGIN, y: top, w: pw, h: leadH }, { focusY: 0.28 });
        const ltx = MARGIN + pw + mm(7);
        const ltw = CONTENT.w - pw - mm(7);
        const lty = friendByline(c, s, page, lead, { x: ltx, y: top, w: ltw }, surface, { nameScale: 1.25 });
        const leadFlow = fitFlowables(lead, surface, ltw, top + leadH - lty, [1.2, 1.1, 1.0, 0.92]);
        c.text(page, leadFlow, { x: ltx, y: lty, w: ltw, h: top + leadH - lty });
      } else {
        const lty = friendByline(c, s, page, lead, { x: MARGIN, y: top, w: CONTENT.w }, surface, { nameScale: 1.3 });
        const leadFlow = fitFlowables(lead, surface, CONTENT.w, top + leadH - lty, [1.3, 1.18, 1.08, 0.96]);
        c.text(page, leadFlow, { x: MARGIN, y: lty, w: CONTENT.w, h: top + leadH - lty });
      }

      const rowY = top + leadH + mm(8);
      rule(c, s, page, MARGIN, rowY - mm(4), CONTENT.w, { variant: 'hairline', surface });
      const remH = A4.h - BOTTOM - rowY;
      // Vertical divider between the two lower columns.
      c.line(page, { x: MARGIN + colW + GUTTER / 2, y: rowY }, { x: MARGIN + colW + GUTTER / 2, y: A4.h - BOTTOM - mm(2) }, p.rule, 0.5);
      const photoH = Math.min(mm(50), remH * 0.44);
      rest.forEach((friend, i) => {
        const cx = MARGIN + i * (colW + GUTTER);
        const photo = friend.photos.find((ph) => !c.isUsed(ph));
        let ty = rowY;
        if (photo) {
          c.image(page, photo, { x: cx, y: rowY, w: colW, h: photoH }, { focusY: 0.28 });
          ty = rowY + photoH + mm(4);
        } else {
          // Photo-less companion column: clean accent rule + big oneWord callout so both lower columns have balanced weight.
          rule(c, s, page, cx, rowY + mm(1), mm(18), { variant: 'accent', surface });
          if (friend.oneWord) {
            c.fit(page, friend.oneWord, { font: t.fonts.displayItalic, size: 28, leading: 1, color: p.accent }, { x: cx, y: rowY + mm(5), w: colW, h: mm(14) }, { minSize: 16, maxLines: 1 });
            ty = rowY + mm(21);
          } else {
            ty = rowY + mm(6);
          }
        }
        ty = friendByline(c, s, page, friend, { x: cx, y: ty, w: colW }, surface, { nameScale: 1.12 });
        const boxH = A4.h - BOTTOM - ty;
        const stFlow = fitFlowables(friend, surface, colW, boxH, [1.28, 1.16, 1.06, 0.96, 0.88]);
        c.text(page, stFlow, { x: cx, y: ty, w: colW, h: boxH });
      });
      folio(c, s, page, issue, undefined, { surface });
      return true;
    }

    // 3 friends, text-led: 3 stacked full-width editorial bands.
    const bandGap = mm(7);
    const rowH = (available - bandGap * 2) / 3;
    const railW = CONTENT.w * 0.3;
    const tx = MARGIN + railW + mm(7);
    const tw = CONTENT.w - railW - mm(7);
    group.forEach((friend, i) => {
      const y0 = top + i * (rowH + bandGap);
      if (i > 0) rule(c, s, page, MARGIN, y0 - bandGap / 2, CONTENT.w, { variant: 'hairline', surface });
      const photo = friend.photos.find((ph) => !c.isUsed(ph));
      if (photo) {
        const ph = Math.min(rowH - mm(2), railW * 0.9);
        c.image(page, photo, { x: MARGIN, y: y0, w: railW, h: ph }, { focusY: 0.28 });
        const byY = friendByline(c, s, page, friend, { x: tx, y: y0, w: tw }, surface, { nameScale: 1.15 });
        const flow = fitFlowables(friend, surface, tw, y0 + rowH - byY, [1.55, 1.4, 1.25, 1.12, 1.0, 0.9]);
        c.text(page, flow, { x: tx, y: byY, w: tw, h: y0 + rowH - byY });
      } else {
        c.fit(page, String(i + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 26, leading: 1, color: p.accent }, { x: MARGIN, y: y0, w: railW, h: mm(10) }, { minSize: 14, maxLines: 1 });
        friendByline(c, s, page, friend, { x: MARGIN, y: y0 + mm(11.5), w: railW }, surface, { nameScale: 1.18, oneWord: true });
        const flow = fitFlowables(friend, surface, tw, rowH - mm(4), [1.65, 1.5, 1.38, 1.25, 1.12, 1.0]);
        c.text(page, flow, { x: tx, y: y0 + mm(1), w: tw, h: rowH - mm(2) });
      }
    });
    rule(c, s, page, MARGIN, A4.h - BOTTOM, CONTENT.w, { variant: 'hairline', surface });
    folio(c, s, page, issue, undefined, { surface });
    return true;
  };

  /** Renders a strict 2-column editorial grid of 4–8 friends on one page when their stories fit. */
  const renderGridPage = (group: Friend[], firstPage: boolean, pageNextPref: Surface): boolean => {
    const rows = Math.ceil(group.length / 2);
    const estAvail = A4.h - BOTTOM - (firstPage ? TOP + mm(34) : TOP + mm(18));
    const cellGap = mm(6);
    const cellH = (estAvail - cellGap * (rows - 1)) / rows;
    const fitsAll = group.every((f) => {
      const hasPh = f.photos.some((ph) => !c.isUsed(ph));
      const headReserve = hasPh ? mm(28) : mm(19);
      return c.measure(styledFlowables(f, 'paper', 0.9), colW) <= cellH - headReserve;
    });
    if (!fitsAll) return false;

    const surface = rhythm.next({ kind: 'friends', surfaces: ['paper', 'tint'], density: 'dense', device: 'friends-grid', nextPreferred: pageNextPref }).surface;
    const p = palette(t, surface);
    const page = c.addPage('friends', A4, p.bg);
    const top = firstPage
      ? rubricHeader(c, s, page, {
          kicker: 'Инсайды',
          title: r.title,
          deck: r.deck,
          surface,
          size: 46,
          minSize: 22,
          maxLines: 1,
          titleMaxH: mm(26),
          deckMaxLines: 1,
          gapAfter: mm(7),
        })
      : rubricHeader(c, s, page, { title: r.title, surface, continuation: true, gapAfter: mm(6) });

    const avail = A4.h - BOTTOM - top;
    const rowH = (avail - cellGap * (rows - 1)) / rows;
    group.forEach((friend, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = MARGIN + col * (colW + GUTTER);
      const y = top + row * (rowH + cellGap);
      rule(c, s, page, x, y, colW, { variant: 'hairline', surface });
      const photo = friend.photos.find((ph) => !c.isUsed(ph));
      let ty = y + mm(3.5);
      if (photo) {
        const thumbW = Math.min(mm(26), colW * 0.34);
        const thumbH = Math.min(mm(28), rowH * 0.34);
        c.image(page, photo, { x, y: ty, w: thumbW, h: thumbH }, { focusY: 0.25 });
        const bx = x + thumbW + mm(4);
        const bw = colW - thumbW - mm(4);
        const byEnd = friendByline(c, s, page, friend, { x: bx, y: ty, w: bw }, surface, { nameScale: 1.0, oneWord: true });
        ty = Math.max(ty + thumbH, byEnd) + mm(3);
      } else {
        ty = friendByline(c, s, page, friend, { x, y: ty, w: colW }, surface, { nameScale: 1.05, oneWord: true });
      }
      const rem = y + rowH - ty - mm(1);
      const flow = fitFlowables(friend, surface, colW, rem, [1.32, 1.2, 1.1, 1.0, 0.92, 0.88]);
      c.text(page, flow, { x, y: ty, w: colW, h: rem });
    });
    folio(c, s, page, issue, undefined, { surface });
    return true;
  };

  // Try structured editorial compositions first: 2–3 on one page, or 4–8 in a crisp 2-column grid (single or paginated).
  if (friends.length <= 3) {
    if (renderTwoOrThree(friends, true, nextPreferred)) return;
  } else if (friends.length <= 8 && renderGridPage(friends, true, nextPreferred)) {
    return;
  } else if (friends.length >= 4) {
    // Paginate into clean 4-per-page grids, handling remainders of 1/2/3 with dedicated compositions when stories fit.
    const canChunk = friends.every((f) => c.measure(styledFlowables(f, 'paper', 0.92), colW) <= mm(88));
    if (canChunk) {
      let idx = 0;
      while (idx < friends.length) {
        const left = friends.length - idx;
        const take = left === 5 ? 3 : left === 6 ? 3 : Math.min(4, left);
        const group = friends.slice(idx, idx + take);
        const isFirst = idx === 0;
        const chunkNextPref = idx + take < friends.length ? 'paper' : nextPreferred;
        if (group.length === 1) {
          friendFeaturePage(c, s, issue, group[0]!, idx, rhythm, chunkNextPref);
        } else if (group.length <= 3) {
          renderTwoOrThree(group, isFirst, chunkNextPref);
        } else {
          renderGridPage(group, isFirst, chunkNextPref);
        }
        idx += take;
      }
      return;
    }
  }

  // Fallback for very long essays by multiple friends: balanced two-column magazine flow with rectangular photos & strong bylines.
  let page: Page | undefined;
  let surface: Surface = 'paper';
  let col = 0;
  let y = 0;
  let top = 0;
  const open = (first: boolean) => {
    surface = rhythm.next({ kind: 'friends', surfaces: ['paper', 'tint'], density: 'dense', device: 'friends-columns', nextPreferred }).surface;
    const p = palette(t, surface);
    page = c.addPage('friends', A4, p.bg);
    top = first
      ? rubricHeader(c, s, page, {
          kicker: 'Инсайды',
          title: r.title,
          deck: r.deck,
          surface,
          size: 46,
          minSize: 22,
          maxLines: 1,
          titleMaxH: mm(26),
          deckMaxLines: 1,
          rule: 'hairline',
          gapAfter: mm(7),
        })
      : rubricHeader(c, s, page, { title: r.title, surface, continuation: true, gapAfter: mm(6) });
    col = 0;
    y = top;
  };
  const nextColumn = () => {
    if (col === 0) {
      col = 1;
      y = top;
    } else {
      folio(c, s, page!, issue, undefined, { surface });
      open(false);
    }
  };
  open(true);
  const available = A4.h - BOTTOM - top;
  const heights = friends.map((f) => mm(32) + c.measure(styledFlowables(f, surface, 1), colW));
  const total = heights.reduce((a, b) => a + b, 0);
  let placedHeight = 0;
  friends.forEach((friend, index) => {
    if (col === 0 && placedHeight > 0 && total <= available * 2 && placedHeight + heights[index]! / 2 > total / 2) nextColumn();
    placedHeight += heights[index]!;
    const textX = () => MARGIN + col * (colW + GUTTER);
    if (A4.h - BOTTOM - y < mm(44)) nextColumn();
    const photo = friend.photos.find((ph) => !c.isUsed(ph));
    if (photo) {
      const thumbW = mm(22);
      const thumbH = mm(25);
      c.image(page!, photo, { x: textX(), y, w: thumbW, h: thumbH }, { focusY: 0.25 });
      const byEnd = friendByline(c, s, page!, friend, { x: textX() + thumbW + mm(4), y, w: colW - thumbW - mm(4) }, surface, { nameScale: 1.05 });
      y = Math.max(y + thumbH, byEnd) + mm(3);
    } else {
      y = friendByline(c, s, page!, friend, { x: textX(), y, w: colW }, surface, { nameScale: 1.08 });
    }
    const story = c.story(styledFlowables(friend, surface, 1), colW);
    while (!story.done) {
      const used = c.flow(page!, story, [{ x: textX(), y, w: colW, h: A4.h - BOTTOM - y }]);
      y += used;
      if (!story.done) nextColumn();
    }
    rule(c, s, page!, textX(), y + mm(5), mm(16), { variant: 'accent', surface, thickness: 1.1 });
    y += mm(11);
  });
  folio(c, s, page!, issue, undefined, { surface });
}

/**
 * One friend, one page — 4 deterministic compositions chosen from photo count, story length, and reading index:
 *  - F1 (≥2 unused photos): asymmetric editorial diptych on top + scaled story & pull-quote wish below.
 *  - F2 (1 photo + short story or odd index): full-height 50/50 vertical split (portrait rail beside full-height story column).
 *  - F3 (1 photo + medium/long story, even index): top full-bleed editorial portrait sized to story length + byline + story + pull quote.
 *  - F4 (no photo): bold typographic opener with optional one-word side rail, drop cap, large scaled story, and bottom pull quote.
 */
function friendFeaturePage(c: Composer, s: Styles, issue: Issue, friend: Friend, index: number, rhythm: RhythmPlan, nextPreferred?: Surface) {
  const t = s.t;
  const freshPhotos = friend.photos.filter((ph) => !c.isUsed(ph));
  const shortStory = friend.story.trim().length <= 185;
  const variant: 'diptych' | 'split' | 'bleed' | 'type' =
    freshPhotos.length >= 2
      ? 'diptych'
      : freshPhotos.length === 1
        ? shortStory || index % 2 === 1
          ? 'split'
          : 'bleed'
        : 'type';

  const surface = rhythm.next({
    kind: 'friends',
    surfaces: variant === 'split' || variant === 'type' ? ['tint', 'paper'] : ['paper', 'tint'],
    density: 'airy',
    device: `friend-${variant}`,
    nextPreferred,
  }).surface;
  const p = palette(t, surface);
  const page = c.addPage('friends', A4, p.bg);

  const storyFlow = (k: number): Flowable[] =>
    paragraphs(friend.story).map((par) => ({ text: par, style: { ...s.lede, size: s.lede.size * k, leading: 1.42, color: p.ink } }));

  // Variant F2: Full-height vertical split (photo fills one half cleanly from TOP to BOTTOM; story & wish fill the other half).
  if (variant === 'split') {
    const flip = index % 2 === 1;
    const photoW = CONTENT.w * 0.48;
    const textW = CONTENT.w - photoW - mm(9);
    const photoX = flip ? A4.w - MARGIN - photoW : MARGIN;
    const textX = flip ? MARGIN : MARGIN + photoW + mm(9);
    c.image(page, freshPhotos[0]!, { x: photoX, y: TOP, w: photoW, h: CONTENT.h }, { focusY: 0.25 });

    let ty = rubricHeader(c, s, page, {
      kicker: friend.relation || 'Инсайд',
      title: friend.author,
      x: textX,
      y: TOP + mm(2),
      w: textW,
      size: 36,
      minSize: 18,
      maxLines: 3,
      titleMaxH: mm(34),
      rule: 'short',
      surface,
      gapAfter: mm(6),
    });
    if (friend.oneWord) {
      c.fit(page, `${issue.hero} одним словом`, { ...s.label, color: p.muted }, { x: textX, y: ty, w: textW, h: mm(4.5) }, { minSize: 5.5, maxLines: 1 });
      const wordH = c.fit(page, friend.oneWord, { font: t.fonts.displayItalic, size: 28, leading: 1.05, color: p.accent }, { x: textX, y: ty + mm(5), w: textW, h: mm(16) }, { minSize: 15, maxLines: 2 });
      ty += mm(5) + wordH + mm(5);
      rule(c, s, page, textX, ty, textW, { variant: 'hairline', surface });
      ty += mm(7);
    }

    const wishH = friend.wish ? mm(46) : 0;
    const storyRoom = A4.h - BOTTOM - ty - (wishH ? wishH + mm(8) : mm(6));
    const scales = [2.0, 1.8, 1.62, 1.45, 1.3, 1.18, 1.08, 0.98, 0.9];
    const scale = scales.find((k) => c.measure(storyFlow(k), textW) <= storyRoom) ?? 0.85;
    const measured = c.measure(storyFlow(scale), textW);
    const storyY = measured < storyRoom * 0.65 ? ty + (storyRoom - measured) * 0.36 : ty;
    const story = c.story(storyFlow(scale), textW);
    c.flow(page, story, [{ x: textX, y: storyY, w: textW, h: A4.h - BOTTOM - storyY - (wishH ? wishH + mm(6) : 0) }]);

    if (friend.wish) {
      renderPullQuote(c, s, page, friend.wish, { x: textX, y: A4.h - BOTTOM - wishH, w: textW, h: wishH }, {
        surface,
        rule: 'bar',
        size: 19,
        minSize: 11,
        maxLines: 4,
      });
    } else {
      rule(c, s, page, textX, A4.h - BOTTOM, textW, { variant: 'hairline', surface });
    }
    folio(c, s, page, issue, undefined, { surface });
    while (!story.done) {
      const nextSurface = rhythm.next({ kind: 'friends', surfaces: ['paper', 'tint'], density: 'dense', device: 'friends-columns', nextPreferred }).surface;
      const next = c.addPage('friends', A4, palette(t, nextSurface).bg);
      c.flow(next, story, [CONTENT]);
      folio(c, s, next, issue, undefined, { surface: nextSurface });
    }
    return;
  }

  // Variants F1 (diptych), F3 (full-bleed top), F4 (typographic no-photo).
  let textTop = TOP;
  if (variant === 'diptych') {
    const gap = mm(4);
    const photoH = shortStory ? mm(136) : mm(116);
    const leftW = (CONTENT.w - gap) * 0.57;
    const rightW = CONTENT.w - leftW - gap;
    c.image(page, freshPhotos[0]!, { x: MARGIN, y: TOP, w: leftW, h: photoH }, { focusY: 0.25 });
    c.image(page, freshPhotos[1]!, { x: MARGIN + leftW + gap, y: TOP, w: rightW, h: photoH }, { focusY: 0.28 });
    textTop = rubricHeader(c, s, page, {
      kicker: [friend.relation || 'Инсайд', friend.oneWord ? `Одним словом: ${friend.oneWord}` : ''].filter(Boolean).join('  ·  '),
      title: friend.author,
      y: TOP + photoH + mm(8),
      size: 36,
      minSize: 20,
      maxLines: 2,
      titleMaxH: mm(24),
      rule: 'hairline',
      surface,
      gapAfter: mm(6),
    });
  } else if (variant === 'bleed') {
    const photoH = friend.story.length > 360 ? mm(120) : mm(136);
    c.image(page, freshPhotos[0]!, { x: -BLEED, y: -BLEED, w: A4.w + 2 * BLEED, h: photoH + BLEED }, { focusY: 0.28 });
    textTop = rubricHeader(c, s, page, {
      kicker: [friend.relation ? `Инсайд · ${friend.relation}` : 'Инсайд', friend.oneWord ? `Одним словом: ${friend.oneWord}` : ''].filter(Boolean).join('  ·  '),
      title: friend.author,
      y: photoH + mm(9),
      size: 36,
      minSize: 20,
      maxLines: 2,
      titleMaxH: mm(24),
      rule: 'short',
      surface,
      gapAfter: mm(6),
    });
  } else {
    textTop = rubricHeader(c, s, page, {
      kicker: friend.relation ? `Инсайд · ${friend.relation}` : 'Инсайд',
      title: friend.author,
      y: TOP,
      size: 50,
      minSize: 24,
      maxLines: 2,
      titleMaxH: mm(34),
      rule: 'strong',
      surface,
      gapAfter: mm(9),
    });
  }

  const wishH = friend.wish ? mm(40) : 0;
  const room = A4.h - BOTTOM - textTop - (wishH ? wishH + mm(7) : mm(4));

  // On typographic no-photo pages with `oneWord`, place a structured side rail beside the story.
  const hasRail = variant === 'type' && Boolean(friend.oneWord);
  const railW = hasRail ? mm(44) : 0;
  const storyX = hasRail ? MARGIN + railW + mm(8) : MARGIN;
  const storyW = hasRail ? CONTENT.w - railW - mm(8) : CONTENT.w;

  if (hasRail) {
    c.fit(page, `${issue.hero} одним словом`, { ...s.label, color: p.muted }, { x: MARGIN, y: textTop + mm(1), w: railW, h: mm(4.5) }, { minSize: 5.5, maxLines: 1 });
    c.fit(page, friend.oneWord, { font: t.fonts.displayItalic, size: 30, leading: 1.05, color: p.accent }, { x: MARGIN, y: textTop + mm(7), w: railW, h: mm(22) }, { minSize: 14, maxLines: 2 });
    rule(c, s, page, MARGIN, textTop + mm(32), mm(18), { variant: 'accent', surface });
  }

  const scales = variant === 'type'
    ? [2.6, 2.3, 2.0, 1.8, 1.6, 1.45, 1.3, 1.15, 1.0]
    : friend.wish
      ? [1.8, 1.6, 1.45, 1.32, 1.2, 1.1, 1.0]
      : [2.1, 1.85, 1.65, 1.5, 1.35, 1.2, 1.08];
  const scale = scales.find((k) => c.measure(storyFlow(k), storyW) <= room - mm(4)) ?? 0.92;
  const rawFlow = storyFlow(scale);
  const measured = c.measure(rawFlow, storyW);
  const storyY = measured < room * 0.65 ? textTop + (room - measured) * 0.36 : textTop;

  const baseFrame: Box = { x: storyX, y: storyY, w: storyW, h: A4.h - BOTTOM - storyY - (wishH ? wishH + mm(7) : 0) };
  const cap = variant === 'type' ? withDropCap(c, s, page, rawFlow, baseFrame) : { flowables: rawFlow, frame: baseFrame };
  const story = c.story(cap.flowables, cap.frame.w);
  c.flow(page, story, [cap.frame]);

  if (friend.wish) {
    renderPullQuote(c, s, page, friend.wish, { x: MARGIN, y: A4.h - BOTTOM - wishH, w: CONTENT.w * 0.88, h: wishH }, {
      surface,
      rule: 'bar',
      size: 21,
      minSize: 12,
      maxLines: 3,
    });
  } else {
    rule(c, s, page, MARGIN, A4.h - BOTTOM, CONTENT.w, { variant: 'hairline', surface });
  }
  folio(c, s, page, issue, undefined, { surface });
  while (!story.done) {
    const nextSurface = rhythm.next({ kind: 'friends', surfaces: ['paper', 'tint'], density: 'dense', device: 'friends-columns', nextPreferred }).surface;
    const next = c.addPage('friends', A4, palette(t, nextSurface).bg);
    c.flow(next, story, [CONTENT]);
    folio(c, s, next, issue, undefined, { surface: nextSurface });
  }
}

/**
 * «Глазами друзей» essay: 2 deterministic variants by copy length and photo availability:
 *  - Short essay (≤560 chars): editorial feature opener with scaled lede, optional verbatim side pull-quote rail, and full-bleed photo (or framed typographic page if no photo).
 *  - Long essay (>560 chars): balanced two-column magazine essay with drop cap and optional closing photo.
 */
function essayPages(c: Composer, s: Styles, issue: Issue, section: { heading: string; body: string }, photo: PhotoRef | undefined, rhythm: RhythmPlan, nextPreferred: Surface) {
  const t = s.t;
  const paras = paragraphs(section.body);
  const shortEssay = section.body.trim().length <= 560;
  // Extract a verbatim «guillemet» quote if the essay contains one (never invented copy).
  const verbatimQuote = /«([^»]{22,120})»/.exec(section.body)?.[1];

  if (shortEssay) {
    const surface = rhythm.next({ kind: 'article', surfaces: ['paper', 'tint'], density: 'airy', device: photo ? 'essay-photo' : 'essay-framed', nextPreferred }).surface;
    const p = palette(t, surface);
    const page = c.addPage('article', A4, p.bg);
    const top = rubricHeader(c, s, page, {
      kicker: 'Очерк · Говорят друзья',
      title: section.heading,
      size: 46,
      minSize: 22,
      maxLines: 2,
      titleMaxH: mm(30),
      rule: 'short',
      surface,
      gapAfter: mm(7),
    });

    if (photo) {
      const hasRail = Boolean(verbatimQuote);
      const textW = hasRail ? CONTENT.w * 0.58 : CONTENT.w * 0.88;
      const maxTextH = mm(94);
      const makeFlow = (k: number): Flowable[] => paras.map((par) => ({ text: par, style: { ...s.lede, size: s.lede.size * k, leading: 1.46, color: p.ink, paragraphSpacing: 7 } }));
      const scale = [1.22, 1.12, 1.02, 0.94].find((k) => c.measure(makeFlow(k), textW) <= maxTextH) ?? 0.88;
      const cap = withDropCap(c, s, page, makeFlow(scale), { x: MARGIN, y: top, w: textW, h: maxTextH });
      const story = c.story(cap.flowables, cap.frame.w);
      const used = c.flow(page, story, [cap.frame]) + (cap.frame.y - top);
      if (hasRail && verbatimQuote) {
        const rx = MARGIN + textW + mm(8);
        const rw = CONTENT.w - textW - mm(8);
        renderPullQuote(c, s, page, verbatimQuote, { x: rx, y: top, w: rw, h: Math.max(used, mm(52)) }, {
          surface,
          rule: 'bar',
          size: 16,
          minSize: 10,
          maxLines: 5,
        });
      }
      const photoTop = Math.min(A4.h - mm(112), Math.max(top + used + mm(9), A4.h * 0.44));
      c.image(page, photo, { x: -BLEED, y: photoTop, w: A4.w + 2 * BLEED, h: A4.h - photoTop + BLEED }, { focusY: 0.3 });
      shade(c, s, page, A4.h - mm(36), A4.h + BLEED, 0.58, 'up');
      const pageNum = c.pages.length;
      const capAlign = pageNum % 2 === 0 ? ('right' as const) : ('left' as const);
      photoCaption(c, s, page, `Из личного архива ${issue.name.gen}`, { x: MARGIN, y: A4.h - mm(17.5), w: CONTENT.w, h: mm(4.5) }, { surface: 'photo', align: capAlign, credit: true, maxLines: 1 });
      folio(c, s, page, issue, undefined, { surface: 'photo' });
      return;
    }

    // No photo: framed editorial page with scaled-up lede and verbatim quote below.
    const textW = CONTENT.w * 0.86;
    const quoteH = verbatimQuote ? mm(46) : 0;
    const room = A4.h - BOTTOM - top - (quoteH ? quoteH + mm(10) : mm(8));
    const makeFlow = (k: number): Flowable[] => paras.map((par) => ({ text: par, style: { ...s.lede, size: s.lede.size * k, leading: 1.48, color: p.ink, paragraphSpacing: 9 } }));
    const scale = [1.55, 1.4, 1.28, 1.15, 1.05].find((k) => c.measure(makeFlow(k), textW) <= room) ?? 0.96;
    const cap = withDropCap(c, s, page, makeFlow(scale), { x: MARGIN, y: top + mm(2), w: textW, h: room });
    const story = c.story(cap.flowables, cap.frame.w);
    c.flow(page, story, [cap.frame]);
    if (verbatimQuote) {
      renderPullQuote(c, s, page, verbatimQuote, { x: MARGIN, y: A4.h - BOTTOM - quoteH, w: CONTENT.w * 0.86, h: quoteH }, {
        surface,
        rule: 'bar',
        size: 22,
        minSize: 13,
        maxLines: 3,
      });
    } else {
      rule(c, s, page, MARGIN, A4.h - BOTTOM, CONTENT.w, { variant: 'hairline', surface });
    }
    folio(c, s, page, issue, undefined, { surface });
    return;
  }

  // Longer essay: two balanced magazine columns across as many pages as needed.
  const colW = (CONTENT.w - GUTTER) / 2;
  let first = true;
  let story: Story | undefined;
  let firstSurface: Surface = 'paper';
  while (first || (story && !story.done)) {
    const surface = rhythm.next({ kind: 'article', surfaces: ['paper', 'tint'], density: 'dense', device: 'essay-columns', nextPreferred }).surface;
    const p = palette(t, surface);
    const page = c.addPage('article', A4, p.bg);
    const top = first
      ? rubricHeader(c, s, page, {
          kicker: 'Очерк · Говорят друзья',
          title: section.heading,
          size: 46,
          minSize: 22,
          maxLines: 2,
          titleMaxH: mm(30),
          rule: 'short',
          surface,
          gapAfter: mm(7),
        })
      : rubricHeader(c, s, page, { title: section.heading, surface, continuation: true, gapAfter: mm(6) });
    if (first) {
      firstSurface = surface;
      const bodyStyle: TextStyle = { ...s.body, size: s.body.size * 1.06, leading: 1.48, color: p.ink };
      const cap = withDropCap(c, s, page, paras.map((par) => ({ text: par, style: bodyStyle })), { x: MARGIN, y: top, w: colW, h: A4.h - BOTTOM - top });
      story = c.story(cap.flowables, colW);
      const frames = [cap.frame, { x: MARGIN + colW + GUTTER, y: top, w: colW, h: A4.h - BOTTOM - top }];
      const used = c.flow(page, story, frames);
      if (story.done && photo && A4.h - BOTTOM - (top + used) > mm(76)) {
        const photoY = Math.max(cap.frame.y + used, top + used) + mm(10);
        if (A4.h - photoY > mm(70)) {
          c.image(page, photo, { x: -BLEED, y: photoY, w: A4.w + 2 * BLEED, h: A4.h - photoY + BLEED }, { focusY: 0.3 });
          folio(c, s, page, issue, undefined, { surface: 'photo' });
          first = false;
          continue;
        }
      }
      folio(c, s, page, issue, undefined, { surface: firstSurface });
    } else {
      const frames = columns({ x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top }, 2, GUTTER);
      c.flow(page, story!, frames);
      folio(c, s, page, issue, undefined, { surface });
    }
    first = false;
  }
}

/** What the photo story can do with `photos`: pages at four photos a page, at its natural pace, with a photo a page and spreads. */
function photoCapacity(photos: PhotoRef[]): { min: number; comfortable: number; max: number } {
  if (photos.length === 0) return { min: 0, comfortable: 0, max: 0 };
  const rest = photos.length - 1; // the opener takes one
  const spreads = photos.filter((p) => p !== storyOpener(photos) && isLandscape(p)).length;
  return { min: 1 + Math.ceil(rest / 4), comfortable: 1 + Math.ceil(rest / 2.25), max: 1 + rest + spreads };
}

function storyOpener(photos: PhotoRef[]): PhotoRef {
  return photos.find((p) => p.height > p.width) ?? photos[0]!;
}

function isLandscape(photo: PhotoRef): boolean {
  return photo.width > photo.height * 1.15;
}

/** Real photo captions sourced strictly from the questionnaire answers (never template filler). */
function answerPhotoCaptions(c: Composer, issue: Issue): string[] {
  const m = c.materials;
  const raw = [
    m.text('favorites', 'place'),
    [m.text('hero', 'city'), issue.month].filter(Boolean).join('  ·  '),
    m.text('interview', 'dream'),
    m.text('favorites', 'phrase') ? `«${m.text('favorites', 'phrase').replace(/^[«"]|[»"]$/g, '')}»` : '',
    m.text('interview', 'lesson'),
    m.text('blitz', 'happiness'),
    m.text('hero', 'profession'),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = item.trim();
    if (!clean || clean.length > 90 || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Photo story in exactly `budget` pages (as far as the photos allow): an opener, then photo pages across
 * 6+ distinct editorial grids chosen by photo count & orientation so neighbouring pages never repeat a grid
 * and the vertical big-word device appears at most once per issue.
 */
function photoStory(
  c: Composer,
  s: Styles,
  issue: Issue,
  r: { title: string; deck: string },
  photos: PhotoRef[],
  budget: number,
  quotes: Poster[],
  rhythm: RhythmPlan,
  nextPreferred: Surface,
) {
  const t = s.t;
  const posterSurfaces: Surface[] = t.quotes === 'editorial' ? ['dark', 'paper', 'accent', 'tint'] : ['accent', 'dark', 'tint', 'paper'];
  const pages = Math.min(budget, photoCapacity(photos).max);
  if (pages <= 0) {
    if (photos.length > 0 && budget > 0) c.warn(`Не поместилось ${photos.length} фото из галереи`);
    for (const quote of quotes) {
      const slot = rhythm.next({ kind: quote.kind === 'quote' ? 'quote' : 'manifesto', surfaces: posterSurfaces, density: 'airy', device: 'poster', nextPreferred });
      posterPage(c, s, issue, quote, slot.surface);
    }
    return;
  }
  const opener = storyOpener(photos);
  rhythm.next({ kind: 'photos', surfaces: ['photo'], density: 'airy', device: 'photo-opener', pin: true });
  const first = c.addPage('photos', A4, t.shadow);
  c.image(first, opener, FULL_BLEED);
  shade(c, s, first, -BLEED, mm(76), 0.45, 'down');
  shade(c, s, first, A4.h - mm(140), A4.h + BLEED, 0.72, 'up');
  kicker(c, s, first, 'Фотосессия', { x: MARGIN, y: TOP, w: CONTENT.w, h: mm(5) }, { surface: 'photo' });
  rubricHeader(c, s, first, {
    title: r.title,
    deck: r.deck,
    y: A4.h - mm(76),
    surface: 'photo',
    size: 68,
    minSize: 30,
    maxLines: 2,
    titleMaxH: mm(48),
    gapAfter: 0,
  });

  const rest = photos.filter((p) => p !== opener);
  const left = pages - 1;
  type Item = { kind: 'page'; photos: PhotoRef[] } | { kind: 'spread'; photo: PhotoRef } | { kind: 'quote'; poster: Poster };
  const items: Item[] = [];
  if (left >= rest.length) {
    // A page per photo, and the extra pages turn landscapes into spreads.
    let spreads = left - rest.length;
    for (const photo of rest) {
      if (spreads > 0 && isLandscape(photo)) {
        items.push({ kind: 'spread', photo });
        spreads--;
      } else items.push({ kind: 'page', photos: [photo] });
    }
  } else {
    const placeable = rest.slice(0, left * 4);
    if (placeable.length < rest.length) c.warn(`Не поместилось ${rest.length - placeable.length} фото из галереи`);
    let cursor = 0;
    for (const count of photoRhythm(placeable.length, left)) {
      items.push({ kind: 'page', photos: placeable.slice(cursor, cursor + count) });
      cursor += count;
    }
  }
  // Quotes evenly between the photo pages, never two in a row while there are photos to put between them.
  const sequence: Item[] = [];
  let quoted = 0;
  items.forEach((item, i) => {
    sequence.push(item);
    const due = Math.floor(((i + 1) * quotes.length) / items.length);
    while (quoted < due) sequence.push({ kind: 'quote', poster: quotes[quoted++]! });
  });
  while (quoted < quotes.length) sequence.push({ kind: 'quote', poster: quotes[quoted++]! });

  const state: PhotoStoryState = {
    singles: 0,
    calmSingles: 0,
    pairs: 0,
    trios: 0,
    quads: 0,
    verticalUsed: false,
    lastGrid: 'photo-opener',
    captions: answerPhotoCaptions(c, issue),
    captionCursor: 0,
  };
  for (let i = 0; i < sequence.length; i++) {
    let item = sequence[i]!;
    // A spread opens on a left-hand (even) page: bring the next single page or quote forward if needed.
    if (item.kind === 'spread' && (c.pages.length + 1) % 2 === 1) {
      const swap = sequence.findIndex((x, j) => j > i && x.kind !== 'spread');
      if (swap > 0) {
        [sequence[i], sequence[swap]] = [sequence[swap]!, sequence[i]!];
        item = sequence[i]!;
      } else item = { kind: 'page', photos: [item.photo] };
    }
    const itemNextPref: Surface = i === sequence.length - 1 ? nextPreferred : (sequence[i + 1]?.kind === 'spread' ? 'photo' : 'paper');
    if (item.kind === 'quote') {
      const slot = rhythm.next({
        kind: item.poster.kind === 'quote' ? 'quote' : 'manifesto',
        surfaces: posterSurfaces,
        density: 'airy',
        device: 'poster',
        nextPreferred: itemNextPref,
      });
      posterPage(c, s, issue, item.poster, slot.surface);
      state.lastGrid = 'poster';
    } else if (item.kind === 'spread') {
      rhythm.next({ kind: 'spread', surfaces: ['photo'], density: 'airy', device: 'spread', pin: true });
      rhythm.next({ kind: 'spread', surfaces: ['photo'], density: 'airy', device: 'spread', pin: true });
      spreadPages(c, s, item.photo);
      state.lastGrid = 'spread';
    } else {
      photoPage(c, s, issue, item.photos, state, rhythm, itemNextPref);
    }
  }
}

interface PhotoStoryState {
  singles: number;
  calmSingles: number;
  pairs: number;
  trios: number;
  quads: number;
  verticalUsed: boolean;
  lastGrid: string;
  captions: string[];
  captionCursor: number;
}

/**
 * Photos per page: follows a varied pattern (one big photo, a trio, a pair, a grid…) while
 * staying feasible, so every page gets 1–4 photos and all photos are placed.
 */
function photoRhythm(photos: number, pages: number): number[] {
  const pattern = [1, 3, 2, 4, 1, 2, 3, 2];
  const out: number[] = [];
  let left = photos;
  for (let i = 0; i < pages && left > 0; i++) {
    const pagesLeft = pages - i;
    const min = Math.max(1, left - 4 * (pagesLeft - 1));
    const max = Math.min(4, left - (pagesLeft - 1));
    const count = Math.max(min, Math.min(max, pattern[i % pattern.length]!));
    out.push(count);
    left -= count;
  }
  return out;
}

/**
 * Six+ distinct photo-story grids chosen deterministically by photo count and orientation:
 *  1 photo:  `grid-bleed-single` (full-bleed), `grid-bleed-word` (vertical big word, at most once per issue),
 *            `grid-airy-caption` (photo + white space + answer caption), `grid-framed-single` (asymmetric offset + caption rail).
 *  2 photos: `grid-2-vertical` (2 vertical columns side-by-side) or `grid-2-stacked` (2 horizontal bands stacked).
 *  3 photos: `grid-1big-2small` (1 dominant + 2 stacked/paired) or `grid-3-strip` (3-panel triptych strip).
 *  4 photos: `grid-4-clean` (2×2 editorial grid with micro indices) or `contact-sheet` (film contact sheet).
 * Neighbouring pages never repeat a grid device.
 */
function photoPage(
  c: Composer,
  s: Styles,
  issue: Issue,
  photos: PhotoRef[],
  state: PhotoStoryState,
  rhythm: RhythmPlan,
  nextPreferred: Surface,
) {
  const t = s.t;
  const seed = `${issue.hero}:photos:${c.pages.length}`;
  const isPortrait = (p: PhotoRef) => p.height > p.width * 1.04;
  const nextCaption = () => {
    if (state.captions.length === 0) return undefined;
    const cap = state.captions[state.captionCursor % state.captions.length];
    state.captionCursor++;
    return cap;
  };
  const pickNonRepeating = <T extends string>(candidates: readonly T[]): T =>
    candidates.find((d) => d !== state.lastGrid && d !== rhythm.last?.device) ?? candidates[0]!;

  // 1 photo: full-bleed single, vertical big-word (max once/issue), airy photo + white space + answer caption, or framed offset single.
  if (photos.length === 1) {
    const photo = photos[0]!;
    const tall = isPortrait(photo);
    const idx = state.singles++;
    const canVertical = tall && !state.verticalUsed;
    const prevWasFullPhoto = rhythm.last?.surface === 'photo';
    const calmFirst = state.calmSingles % 2 === 0 ? 'grid-airy-caption' : 'grid-framed-single';
    const calmSecond = state.calmSingles % 2 === 0 ? 'grid-framed-single' : 'grid-airy-caption';
    const candidates: Array<'grid-airy-caption' | 'grid-framed-single' | 'grid-bleed-single' | 'grid-bleed-word'> = prevWasFullPhoto
      ? [calmFirst, calmSecond, 'grid-bleed-single']
      : canVertical && idx >= 1
        ? ['grid-bleed-word', calmFirst, calmSecond, 'grid-bleed-single']
        : idx % 3 === 0
          ? [calmFirst, 'grid-bleed-single', calmSecond]
          : ['grid-bleed-single', calmFirst, calmSecond];
    const grid = pickNonRepeating(candidates);
    state.lastGrid = grid;
    if (grid === 'grid-airy-caption' || grid === 'grid-framed-single') state.calmSingles++;

    if (grid === 'grid-airy-caption') {
      const surface = rhythm.next({ kind: 'photos', surfaces: ['paper', 'tint'], density: 'airy', device: grid, nextPreferred }).surface;
      const page = c.addPage('photos', A4, palette(t, surface).bg);
      airyPhotoPage(c, s, issue, page, photo, surface, nextCaption());
      return;
    }

    if (grid === 'grid-framed-single') {
      const surface = rhythm.next({ kind: 'photos', surfaces: ['tint', 'paper'], density: 'airy', device: grid, nextPreferred }).surface;
      const p = palette(t, surface);
      const page = c.addPage('photos', A4, p.bg);
      const cap = nextCaption() || [issue.hero, issue.month].filter(Boolean).join(' · ');
      const flip = idx % 2 === 1;
      if (tall) {
        const photoW = CONTENT.w * 0.68;
        const railW = CONTENT.w - photoW - mm(8);
        const px = flip ? A4.w - MARGIN - photoW : MARGIN;
        const rx = flip ? MARGIN : MARGIN + photoW + mm(8);
        c.image(page, photo, { x: px, y: TOP, w: photoW, h: CONTENT.h }, { focusY: 0.28 });
        c.fit(page, String(idx + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 32, leading: 1, color: p.accent }, { x: rx, y: TOP, w: railW, h: mm(14) }, { minSize: 16, maxLines: 1 });
        rule(c, s, page, rx, TOP + mm(16), mm(16), { variant: 'accent', surface });
        const capY = A4.h - BOTTOM - mm(44);
        rule(c, s, page, rx, capY, railW, { variant: 'hairline', surface });
        c.fit(page, cap, { ...s.lede, size: 13.5, leading: 1.32, color: p.ink }, { x: rx, y: capY + mm(5), w: railW, h: mm(28) }, { minSize: 8.5, maxLines: 5, verticalAlign: 'top' });
        photoCaption(c, s, page, issue.month || issue.hero, { x: rx, y: A4.h - BOTTOM - mm(5), w: railW, h: mm(4.5) }, { surface, credit: true, maxLines: 1 });
      } else {
        const ph = CONTENT.h * 0.68;
        c.image(page, photo, { x: MARGIN, y: TOP, w: CONTENT.w, h: ph }, { focusY: 0.35 });
        const footY = TOP + ph + mm(8);
        rule(c, s, page, MARGIN, footY, CONTENT.w, { variant: 'hairline', surface });
        c.fit(page, String(idx + 1).padStart(2, '0'), { font: t.fonts.numeral, size: 24, leading: 1, color: p.accent }, { x: MARGIN, y: footY + mm(4), w: mm(18), h: mm(10) }, { minSize: 12, maxLines: 1 });
        c.fit(page, cap, { ...s.lede, size: 16, leading: 1.32, color: p.ink }, { x: MARGIN + mm(22), y: footY + mm(4.5), w: CONTENT.w - mm(22), h: mm(26) }, { minSize: 9.5, maxLines: 3, verticalAlign: 'top' });
      }
      folio(c, s, page, issue, undefined, { surface });
      return;
    }

    if (grid === 'grid-bleed-word') state.verticalUsed = true;
    rhythm.next({ kind: 'photos', surfaces: ['photo'], density: 'airy', device: grid, pin: true });
    const page = c.addPage('photos', A4, t.shadow);
    c.image(page, photo, FULL_BLEED);
    if (grid === 'grid-bleed-word' && tall) bigWord(c, s, page, issue);
    return;
  }

  // 2 photos: 2 vertical side-by-side (`grid-2-vertical`) vs 2 horizontal stacked (`grid-2-stacked`), chosen by orientation & non-repetition.
  if (photos.length === 2) {
    const idx = state.pairs++;
    const bothLand = photos.every(isLandscape);
    const prefer: Array<'grid-2-vertical' | 'grid-2-stacked'> = bothLand
      ? ['grid-2-stacked', 'grid-2-vertical']
      : idx % 2 === 0
        ? ['grid-2-vertical', 'grid-2-stacked']
        : ['grid-2-stacked', 'grid-2-vertical'];
    const grid = pickNonRepeating(prefer);
    state.lastGrid = grid;
    const surface = rhythm.next({ kind: 'photos', surfaces: ['paper', 'tint'], density: 'airy', device: grid, nextPreferred }).surface;
    const page = c.addPage('photos', A4, palette(t, surface).bg);
    const gap = mm(4);
    const footerH = mm(9);
    const frame: Box = { x: MARGIN, y: TOP, w: CONTENT.w, h: CONTENT.h - footerH };

    if (grid === 'grid-2-vertical') {
      const mixed = isPortrait(photos[0]!) !== isPortrait(photos[1]!);
      if (mixed) {
        // Asymmetric 58/42 vertical diptych: tall portrait on the wider side, companion framed cleanly on the other.
        const portraitFirst = isPortrait(photos[0]!);
        const [first, second] = portraitFirst ? [photos[0]!, photos[1]!] : [photos[1]!, photos[0]!];
        const w1 = (frame.w - gap) * 0.58;
        const w2 = frame.w - w1 - gap;
        const capH = mm(24);
        c.image(page, first, { x: frame.x, y: frame.y, w: w1, h: frame.h }, { focusY: 0.28 });
        c.image(page, second, { x: frame.x + w1 + gap, y: frame.y, w: w2, h: frame.h - capH }, { focusY: 0.35 });
        const cap = nextCaption() || [issue.hero, issue.month].filter(Boolean).join(' · ');
        const cy = frame.y + frame.h - capH + mm(5);
        rule(c, s, page, frame.x + w1 + gap, cy, mm(14), { variant: 'accent', surface });
        photoCaption(c, s, page, cap, { x: frame.x + w1 + gap, y: cy + mm(3.5), w: w2, h: capH - mm(9) }, { surface, maxLines: 3 });
      } else {
        const cols = columns(frame, 2, gap);
        photos.forEach((ph, i) => c.image(page, ph, cols[i]!, { focusY: 0.28 }));
      }
    } else {
      const rowH = (frame.h - gap) / 2;
      c.image(page, photos[0]!, { x: frame.x, y: frame.y, w: frame.w, h: rowH }, { focusY: 0.32 });
      c.image(page, photos[1]!, { x: frame.x, y: frame.y + rowH + gap, w: frame.w, h: rowH }, { focusY: 0.32 });
    }
    const footY = frame.y + frame.h + mm(3.5);
    rule(c, s, page, MARGIN, footY, CONTENT.w, { variant: 'hairline', surface });
    photoCaption(c, s, page, `01 — 02  ·  ${issue.hero}`, { x: MARGIN, y: footY + mm(2), w: CONTENT.w, h: mm(4) }, { surface, credit: true, maxLines: 1 });
    folio(c, s, page, issue, undefined, { surface });
    return;
  }

  // 3 photos: `grid-1big-2small` (L-mosaic) vs `grid-3-strip` (3-panel triptych strip), never repeating on neighbouring pages.
  if (photos.length === 3) {
    const idx = state.trios++;
    const prefer: Array<'grid-1big-2small' | 'grid-3-strip'> = idx % 2 === 0 ? ['grid-1big-2small', 'grid-3-strip'] : ['grid-3-strip', 'grid-1big-2small'];
    const grid = pickNonRepeating(prefer);
    state.lastGrid = grid;
    const surface = rhythm.next({ kind: 'photos', surfaces: ['paper', 'tint'], density: 'dense', device: grid, nextPreferred }).surface;
    const page = c.addPage('photos', A4, palette(t, surface).bg);
    const gap = mm(3.8);
    const footerH = mm(9);
    const frame: Box = { x: MARGIN, y: TOP, w: CONTENT.w, h: CONTENT.h - footerH };

    if (grid === 'grid-1big-2small') {
      const portraitIdx = photos.findIndex(isPortrait);
      if (portraitIdx >= 0) {
        const ordered = [photos[portraitIdx]!, ...photos.filter((_, i) => i !== portraitIdx)];
        const flip = idx % 2 === 1;
        const bigW = (frame.w - gap) * 0.58;
        const smallW = frame.w - bigW - gap;
        const smallH = (frame.h - gap) / 2;
        const bigX = flip ? frame.x + smallW + gap : frame.x;
        const smallX = flip ? frame.x : frame.x + bigW + gap;
        c.image(page, ordered[0]!, { x: bigX, y: frame.y, w: bigW, h: frame.h }, { focusY: 0.28 });
        c.image(page, ordered[1]!, { x: smallX, y: frame.y, w: smallW, h: smallH }, { focusY: 0.3 });
        c.image(page, ordered[2]!, { x: smallX, y: frame.y + smallH + gap, w: smallW, h: smallH }, { focusY: 0.3 });
      } else {
        // All 3 landscapes: 1 wide dominant lead on top + 2 equal frames below.
        const topH = (frame.h - gap) * 0.57;
        const botH = frame.h - topH - gap;
        const botW = (frame.w - gap) / 2;
        c.image(page, photos[0]!, { x: frame.x, y: frame.y, w: frame.w, h: topH }, { focusY: 0.35 });
        c.image(page, photos[1]!, { x: frame.x, y: frame.y + topH + gap, w: botW, h: botH }, { focusY: 0.35 });
        c.image(page, photos[2]!, { x: frame.x + botW + gap, y: frame.y + topH + gap, w: botW, h: botH }, { focusY: 0.35 });
      }
    } else {
      // `grid-3-strip`: 3 vertical panels when portraits dominate, or 3 panoramic horizontal bands stacked when landscapes dominate.
      const portraitCount = photos.filter(isPortrait).length;
      if (portraitCount >= 2) {
        const cols = columns(frame, 3, gap);
        photos.forEach((ph, i) => c.image(page, ph, cols[i]!, { focusY: 0.28 }));
      } else {
        const bandH = (frame.h - gap * 2) / 3;
        photos.forEach((ph, i) => c.image(page, ph, { x: frame.x, y: frame.y + i * (bandH + gap), w: frame.w, h: bandH }, { focusY: 0.35 }));
      }
    }

    const footY = frame.y + frame.h + mm(3.5);
    rule(c, s, page, MARGIN, footY, CONTENT.w, { variant: 'hairline', surface });
    photoCaption(c, s, page, `01 · 02 · 03  —  ${nextCaption() || issue.hero}`, { x: MARGIN, y: footY + mm(2), w: CONTENT.w, h: mm(4) }, { surface, credit: true, maxLines: 1 });
    folio(c, s, page, issue, undefined, { surface });
    return;
  }

  // 4 photos: `grid-4-clean` (2×2 editorial grid) or `contact-sheet` (dark-table film strip), alternating cleanly.
  const idx = state.quads++;
  const prevLoud = rhythm.last?.surface === 'dark' || rhythm.last?.surface === 'accent';
  const prefer: Array<'grid-4-clean' | 'contact-sheet'> =
    prevLoud || idx % 2 === 0 ? ['grid-4-clean', 'contact-sheet'] : ['contact-sheet', 'grid-4-clean'];
  const grid = pickNonRepeating(prefer);
  state.lastGrid = grid;

  if (grid === 'contact-sheet') {
    const surface = rhythm.next({ kind: 'photos', surfaces: ['dark', 'tint', 'paper'], density: 'dense', device: grid, nextPreferred }).surface;
    const page = c.addPage('photos', A4, palette(t, surface).bg);
    contactSheet(c, s, issue, page, photos, seed, surface);
    return;
  }

  const surface = rhythm.next({ kind: 'photos', surfaces: ['paper', 'tint'], density: 'dense', device: grid, nextPreferred }).surface;
  const page = c.addPage('photos', A4, palette(t, surface).bg);
  const gap = mm(4);
  const labelH = mm(5.5);
  const frame: Box = { x: MARGIN, y: TOP, w: CONTENT.w, h: CONTENT.h - mm(4) };
  const cellW = (frame.w - gap) / 2;
  const cellH = (frame.h - gap) / 2;
  const imgH = cellH - labelH;
  photos.slice(0, 4).forEach((photo, i) => {
    const x = frame.x + (i % 2) * (cellW + gap);
    const y = frame.y + Math.floor(i / 2) * (cellH + gap);
    c.image(page, photo, { x, y, w: cellW, h: imgH }, { focusY: 0.28 });
    photoCaption(c, s, page, `${String(i + 1).padStart(2, '0')}  ·  ${issue.hero}`, { x, y: y + imgH + mm(1.5), w: cellW, h: mm(3.8) }, { surface, credit: true, maxLines: 1 });
  });
  folio(c, s, page, issue, undefined, { surface });
}

/**
 * Four photos as a contact sheet: two strips of film on a dark table, frame numbers, and a crisp
 * editorial selection frame on the pick of the roll.
 */
function contactSheet(c: Composer, s: Styles, issue: Issue, page: Page, photos: PhotoRef[], seed: string, surface: Surface = 'dark') {
  const t = s.t;
  const p = palette(t, surface);
  const random = rng(seed);
  const amber = '#f0b429';
  const darkTable = p.isDark;
  const bg = p.bg;
  const fg = p.ink;
  c.rect(page, FULL_BLEED, bg);
  photoCaption(c, s, page, `Контактный лист · ${issue.hero}`, { x: MARGIN, y: TOP - mm(3), w: mm(115), h: mm(5) }, { color: fg, credit: true, maxLines: 1 });
  photoCaption(c, s, page, `Плёнка № ${String(1 + Math.floor(random() * 8)).padStart(2, '0')} · 36 кадров`, { x: A4.w - MARGIN - mm(70), y: TOP - mm(3), w: mm(70), h: mm(5) }, { color: darkTable ? amber : p.accent, align: 'right', credit: true, maxLines: 1 });
  const top = TOP + mm(8);
  const gap = mm(9);
  const stripH = (A4.h - BOTTOM - mm(4) - top - gap) / 2;
  const rail = mm(8.5);
  const frameGap = mm(4);
  const frameW = (A4.w + 2 * BLEED - frameGap * 3) / 2;
  const first = 3 + Math.floor(random() * 20);
  const pick = Math.floor(random() * 4);
  let pickBox: Box | undefined;
  photos.slice(0, 4).forEach((photo, i) => {
    const row = Math.floor(i / 2);
    const y = top + row * (stripH + gap);
    if (i % 2 === 0) {
      c.rect(page, { x: -BLEED, y, w: A4.w + 2 * BLEED, h: stripH }, '#050505');
      const holes: string[] = [];
      const hw = mm(3.6);
      const hh = mm(3.4);
      for (let x = -BLEED + mm(2); x < A4.w + BLEED; x += mm(6.2)) {
        for (const hy of [y + mm(2.2), y + stripH - mm(2.2) - hh]) holes.push(`M${x.toFixed(2)} ${hy.toFixed(2)} h${hw.toFixed(2)} v${hh.toFixed(2)} h${(-hw).toFixed(2)} Z`);
      }
      page.elements.push({ type: 'path', d: holes.join(' '), fill: '#2a2826' });
    }
    const box = { x: -BLEED + frameGap + (i % 2) * (frameW + frameGap), y: y + rail, w: frameW, h: stripH - 2 * rail };
    c.image(page, photo, box);
    c.fit(page, `${first + i}${i % 2 === 1 ? 'A' : ''}`, { font: t.fonts.sansBold, size: 6.5, leading: 1, color: amber, tracking: 1 }, { x: Math.max(box.x, MARGIN) + mm(2), y: y + stripH - mm(6.6), w: mm(20), h: mm(4) }, { minSize: 5, maxLines: 1 });
    if (i === pick) pickBox = box;
  });
  const chosen = pickBox as Box | undefined;
  if (chosen) {
    const cx = Math.min(A4.w - mm(48), Math.max(mm(48), chosen.x + chosen.w / 2));
    const cy = chosen.y + chosen.h / 2;
    const mark = luminance(t.accent) < 0.1 ? amber : t.accent;
    for (const [dr, da] of [[0, -6], [mm(2), -2.5]] as const) {
      tilt(page, da, { x: cx, y: cy }, (layer) => {
        layer.elements.push({ type: 'ellipse', cx, cy, rx: mm(42) + dr, ry: chosen.h * 0.45 + dr, stroke: { color: mark, width: 2 } });
      });
    }
    photoCaption(c, s, page, 'Выбор редакции', { x: cx - mm(28), y: chosen.y + chosen.h - mm(10), w: mm(56), h: mm(5) }, { color: '#ffffff', align: 'center', credit: true, maxLines: 1 });
  }
  folio(c, s, page, issue, undefined, { surface });
}

/** Each guest-book page asks its own question, so guests do not all write «С днём рождения!». */
const GUEST_PROMPTS: Array<(hero: HeroName) => { kicker: string; title: string; prompt: string; lines: 'ruled' | 'numbered' }> = [
  (hero) => ({ kicker: 'Автографы', title: 'Пожелания гостей', prompt: `Напишите ${hero.dat} пару слов — этот журнал останется на годы`, lines: 'ruled' }),
  (hero) => ({ kicker: 'Воспоминания', title: 'Та самая история', prompt: `Самая смешная история про ${hero.acc}, которую нельзя забыть`, lines: 'ruled' }),
  (hero) => ({ kicker: 'Прогноз', title: 'Ставки на год', prompt: `Что ждёт ${hero.acc} в ближайший год? Победителя наградят`, lines: 'numbered' }),
  (hero) => ({ kicker: 'Совет', title: 'Через десять лет', prompt: `Один совет, который пригодится ${hero.dat} в будущем`, lines: 'ruled' }),
];

function guestBookPage(c: Composer, s: Styles, issue: Issue, index: number, surface: Surface = 'paper') {
  const t = s.t;
  const p = palette(t, surface);
  const { kicker: label, title, prompt, lines } = GUEST_PROMPTS[index % GUEST_PROMPTS.length]!(issue.name);
  const page = c.addPage('wishes', A4, p.bg);
  const editorial = t.quotes === 'editorial';
  const frame = { x: MARGIN, y: TOP, w: CONTENT.w, h: CONTENT.h - mm(6) };
  if (editorial) {
    // Hairlines top and bottom instead of a box: stationery of a fashion house.
    rule(c, s, page, frame.x, frame.y, frame.w, { variant: 'strong', surface });
    rule(c, s, page, frame.x, frame.y + frame.h, frame.w, { variant: 'strong', surface });
  } else c.rect(page, frame, undefined, { stroke: { color: p.accent, width: 1.2 } });
  const headBottom = rubricHeader(c, s, page, {
    kicker: label,
    title,
    deck: prompt,
    x: frame.x + mm(10),
    y: frame.y + mm(12),
    w: frame.w - mm(20),
    size: 40,
    minSize: 22,
    maxLines: 1,
    titleMaxH: mm(20),
    deckSize: 12,
    deckMaxLines: 1,
    align: 'center',
    surface,
    gapAfter: mm(14),
  });
  let n = 1;
  for (let y = Math.max(frame.y + mm(66), headBottom); y < frame.y + frame.h - mm(10); y += mm(13)) {
    const x0 = frame.x + mm(12);
    if (lines === 'numbered') c.fit(page, String(n++).padStart(2, '0'), { font: t.fonts.numeral, size: 13, leading: 1, color: p.accent }, { x: x0, y: y - mm(6), w: mm(10), h: mm(6) }, { minSize: 8, maxLines: 1 });
    rule(c, s, page, x0 + (lines === 'numbered' ? mm(12) : 0), y, frame.w - mm(24) - (lines === 'numbered' ? mm(12) : 0), { surface, dash: editorial ? undefined : [1.5, 2.5] });
  }
  folio(c, s, page, issue, undefined, { surface });
}

/** Frames for instant photos from the party, with a line under each for a caption. */
function partyPhotosPage(c: Composer, s: Styles, issue: Issue, surface: Surface = 'tint') {
  const t = s.t;
  const p = palette(t, surface);
  const page = c.addPage('wishes', A4, p.bg);
  const top = rubricHeader(c, s, page, {
    kicker: 'На празднике',
    title: 'Фото с праздника',
    deck: 'Вклейте сюда снимки этого вечера и подпишите, кто на них',
    size: 40,
    minSize: 22,
    maxLines: 1,
    titleMaxH: mm(20),
    deckSize: 12,
    deckMaxLines: 1,
    surface,
    gapAfter: mm(10),
  });
  const frame = { x: MARGIN, y: top, w: CONTENT.w, h: A4.h - BOTTOM - top - mm(4) };
  for (const box of photoGrid(frame, 4, mm(8))) {
    const photoBox = { ...box, h: box.h - mm(12) };
    c.rect(page, photoBox, t.card, { stroke: { color: t.hairline, width: 0.8 } });
    c.rect(page, { x: photoBox.x + mm(5), y: photoBox.y + mm(5), w: photoBox.w - mm(10), h: photoBox.h - mm(10) }, undefined, { stroke: { color: p.accent, width: 0.6, dash: [2, 2] } });
    rule(c, s, page, box.x, box.y + box.h - mm(3), box.w, { surface, dash: [1.5, 2.5] });
  }
  folio(c, s, page, issue, undefined, { surface });
}

// ---------- Copy built from the answers ----------

/**
 * Cover lines. Claude writes them as draft cards; with the template generator the lines
 * are built from the answers so the cover announces what is really inside.
 */
function coverLines(input: TemplateInput, c: Composer, issue: Issue): CoverLine[] {
  if (!issue.templateDraft && input.draft.cards.length > 0) return input.draft.cards;
  // Without the AI the lines are the answers themselves: a number, a rule, a phrase — nothing that only sounds catchy.
  const m = c.materials;
  const rules = m.list('rules', 'rules').map((x) => asText(x.text)).filter(Boolean);
  const friends = input.source.contributions.length;
  const facts = m.list('numbers', 'facts').map((f) => ({ value: asText(f.value), label: asText(f.label) })).filter((f) => f.value && f.label);
  const events = m.list('timeline', 'events').map((e) => asText(e.year)).filter(Boolean);
  const lines: CoverLine[] = [];
  const words = m.text('interview', 'threeWords');
  if (words) lines.push({ title: 'Большое интервью', text: words });
  if (facts[0]) lines.push({ title: `${facts[0].value} ${facts[0].label}`.slice(0, 40), text: 'В цифрах' });
  if (rules[0]) lines.push({ title: 'Правила жизни', text: `«${rules[0]}»` });
  if (friends > 0) lines.push({ title: `${friends} ${plural(friends, ['друг', 'друга', 'друзей'])}`, text: `${plural(friends, ['рассказал', 'рассказали', 'рассказали'])} свои истории` });
  else if (events.length > 1) lines.push({ title: `${events[0]}–${events.at(-1)}`, text: 'Жизнь в датах' });
  return lines.slice(0, 4);
}

/** The line under the masthead without the AI: the occasion, the age, the city — facts of this one issue. */
function templateTagline(issue: Issue, city: string): string {
  const occasion = issue.age && /рожд|юбил/i.test(issue.occasion) ? `Выпуск к ${issue.age}-летию` : issue.occasion ? `Выпуск: ${issue.occasion.toLowerCase()}` : 'Выпуск № 01';
  return [occasion, city].filter(Boolean).join(' · ');
}

function templateTitle(hero: string, threeWords: string): string {
  const words = threeWords.trim().replace(/[.!]+$/, '');
  return words ? `${hero}: ${words.charAt(0).toLowerCase()}${words.slice(1)}` : `${hero}. Специальный выпуск`;
}

/** Editor's letter when no AI draft is available: built from the facts of the order. */
function templateLetter(c: Composer, issue: Issue, order: RubricId[]): string {
  const friends = c.input.source.contributions.length;
  const occasion = issue.occasion ? `Повод — ${issue.occasion.toLowerCase()}${issue.eventDate ? `, ${formatDate(issue.eventDate)}` : ''}. ` : '';
  const crew = friends > 0 ? `Над ним втайне работали ${friends} ${plural(friends, ['человек', 'человека', 'человек'])}: они вспоминали истории, искали фотографии и честно отвечали на вопросы редакции. ` : '';
  const names = order.filter((id) => id !== 'letter' && id !== 'dossier').slice(0, 4).map((id) => (id === 'bag' && issue.name.kind === 'he' ? 'что в карманах' : RUBRIC_NAMES[id].toLowerCase()));
  const inside = names.length > 1 ? `${names.slice(0, -1).join(', ')} и ${names.at(-1)}` : names[0] ?? 'интервью';
  return `Этот номер — ${isMany(issue.name) ? about(issue.name) : `о человеке по имени ${issue.hero}`}. ${occasion}${crew}Здесь всё как в настоящем глянце: ${inside}. Только герой номера — свой.`;
}

function issueMonth(date: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(date);
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) - 1 : now.getMonth();
  const name = MONTHS_NOMINATIVE[month]!;
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`;
}

const SIGNS: Array<{ end: number; name: string; dates: string }> = [
  { end: 119, name: 'Козерог', dates: '22 декабря — 19 января' },
  { end: 218, name: 'Водолей', dates: '20 января — 18 февраля' },
  { end: 320, name: 'Рыбы', dates: '19 февраля — 20 марта' },
  { end: 419, name: 'Овен', dates: '21 марта — 19 апреля' },
  { end: 520, name: 'Телец', dates: '20 апреля — 20 мая' },
  { end: 620, name: 'Близнецы', dates: '21 мая — 20 июня' },
  { end: 722, name: 'Рак', dates: '21 июня — 22 июля' },
  { end: 822, name: 'Лев', dates: '23 июля — 22 августа' },
  { end: 922, name: 'Дева', dates: '23 августа — 22 сентября' },
  { end: 1022, name: 'Весы', dates: '23 сентября — 22 октября' },
  { end: 1121, name: 'Скорпион', dates: '23 октября — 21 ноября' },
  { end: 1221, name: 'Стрелец', dates: '22 ноября — 21 декабря' },
  { end: 1231, name: 'Козерог', dates: '22 декабря — 19 января' },
];

function zodiac(date: string): { name: string; dates: string; index: number } | undefined {
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return undefined;
  const md = Number(match[1]) * 100 + Number(match[2]);
  const i = SIGNS.findIndex((x) => md <= x.end);
  if (i < 0) return undefined;
  return { name: SIGNS[i]!.name, dates: SIGNS[i]!.dates, index: i % 12 };
}
