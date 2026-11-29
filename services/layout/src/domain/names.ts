import type { DraftHero, HeroKind } from '@px/contracts';

/**
 * The hero's name in the cases the layout's phrases need: «Насколько хорошо вы знаете Ерлана?»,
 * «из жизни Ерлана», «Звёзды об Айгерим». The AI art direction declines the name (art.hero); without it
 * a conservative rule declines only a single-word Russian or Kazakh name whose declension is certain, and
 * keeps anything else as written: an undeclined name reads as a style, a wrongly declined one as a mistake.
 */
export interface HeroName {
  nom: string;
  gen: string;
  dat: string;
  acc: string;
  /** Prepositional, without the preposition: «о Ерлане», «об Айгерим». */
  prep: string;
  kind: HeroKind | '';
  /** «об» before a vowel sound (а, и, о, у, ы, э and the Kazakh ә, ө, ұ, ү, і), «о» otherwise. */
  aboutPrefix: 'о' | 'об';
}

type Cases = Pick<HeroName, 'gen' | 'dat' | 'acc' | 'prep'>;

const KINDS: ReadonlySet<string> = new Set(['she', 'he', 'pair', 'group']);
/** One word of Cyrillic letters, Kazakh ones included. */
const WORD = /^[А-ЯЁа-яёӘәҒғҚқҢңӨөҰұҮүҺһІі]+$/;
const ABOUT_VOWEL = /^[аиоуыэәөұүі]/i;
/** Stems with a fleeting vowel or a dropped ё: Павел → Павла, Лев → Льва, Пётр → Петра. */
const STEMS: Record<string, string> = { павел: 'Павл', лев: 'Льв', пётр: 'Петр' };

/**
 * @param nominative the name as on the cover
 * @param kind the questionnaire's «Кто герой номера» (wins over the AI's guess)
 * @param ai the AI's declension (art.hero): every non-empty case that looks like the same name is used as is
 */
export function heroName(nominative: string, kind?: string, ai?: Partial<DraftHero>): HeroName {
  const nom = nominative.trim();
  const resolved = (KINDS.has(kind ?? '') ? kind : KINDS.has(ai?.kind ?? '') ? ai?.kind : '') as HeroKind | '';
  const own = decline(nom, resolved);
  const pick = (key: keyof Cases, value: string | undefined) => {
    const v = value?.trim();
    // A case from the model must at least start like the name (not some other word or an empty placeholder).
    return v && nom && v.charAt(0).toLowerCase() === nom.charAt(0).toLowerCase() ? v : own[key];
  };
  const prep = pick('prep', ai?.prepositional);
  return {
    nom,
    gen: pick('gen', ai?.genitive),
    dat: pick('dat', ai?.dative),
    acc: pick('acc', ai?.accusative),
    prep,
    kind: resolved,
    aboutPrefix: ABOUT_VOWEL.test(prep) ? 'об' : 'о',
  };
}

/** A couple or a company: the verbs of the phrases go to the plural («Где живут…»). */
export function isMany(name: Pick<HeroName, 'kind'>): boolean {
  return name.kind === 'pair' || name.kind === 'group';
}

/** «о Ерлане», «об Айгерим»; `capital` for the start of a sentence. */
export function about(name: HeroName, capital = false): string {
  const prefix = capital ? name.aboutPrefix.charAt(0).toUpperCase() + name.aboutPrefix.slice(1) : name.aboutPrefix;
  return `${prefix} ${name.prep}`;
}

function decline(nom: string, kind: HeroKind | ''): Cases {
  const same: Cases = { gen: nom, dat: nom, acc: nom, prep: nom };
  if (!WORD.test(nom) || nom.length < 2 || kind === 'pair' || kind === 'group') return same;
  const upper = nom === nom.toLocaleUpperCase('ru-RU') && nom.length > 1;
  const lower = nom.toLocaleLowerCase('ru-RU');
  const make = (stem: string, [gen, dat, acc, prep]: [string, string, string, string]): Cases => {
    const end = (x: string) => stem + (upper ? x.toLocaleUpperCase('ru-RU') : x);
    return { gen: end(gen), dat: end(dat), acc: end(acc), prep: end(prep) };
  };
  const last = lower.at(-1)!;
  const stem = nom.slice(0, -1);

  // Мария, Сафия: -ии, -ии, -ию, -ии.
  if (lower.endsWith('ия')) return make(stem, ['и', 'и', 'ю', 'и']);
  // Таня, Илья: -и, -е, -ю, -е.
  if (last === 'я') return make(stem, ['и', 'е', 'ю', 'е']);
  // Дана, Никита: -ы, -е, -у, -е; after г, к, х and the hushing letters -и (Ольга → Ольги, Даша → Даши).
  if (last === 'а') return make(stem, [/[гкхжшчщ]$/i.test(stem) ? 'и' : 'ы', 'е', 'у', 'е']);
  // Only men's names decline on a consonant: a woman's (Айгерим, Жанар, Асель) never does.
  if (kind !== 'he') return same;
  // Василий: -ия, -ию, -ия, -ии; Сергей: -я, -ю, -я, -е.
  if (lower.endsWith('ий')) return make(stem, ['я', 'ю', 'я', 'и']);
  if (last === 'й') return make(stem, ['я', 'ю', 'я', 'е']);
  // Игорь: -я, -ю, -я, -е.
  if (last === 'ь') return make(stem, ['я', 'ю', 'я', 'е']);
  if (/[бвгджзклмнпрстфхцчшщ]/.test(last)) {
    const fixed = STEMS[lower];
    const base = fixed ? (upper ? fixed.toLocaleUpperCase('ru-RU') : fixed) : nom;
    // Ерлан: -а, -у, -а, -е (after ж, ш, ч, щ, ц the same: Тимурлан, Ильяс, Марат).
    return make(base, ['а', 'у', 'а', 'е']);
  }
  return same;
}
