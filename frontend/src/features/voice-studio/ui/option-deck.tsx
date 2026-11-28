'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { interviewFields, type InterviewField, type Product } from '@px/contracts';
import { cn } from '@/shared/lib/cn';
import type { VoiceOptionArt } from './extras';

type ChoiceField = InterviewField & {
  field: {
    type: 'select' | 'choice';
    options: Array<{ value: string; label: string; description?: string }>;
  };
};

/** The variants the editor is offering right now: one choice field and where each option is said. */
export interface OfferedChoice {
  path: string;
  /** The line that offered them and when it arrived, to follow the voice through it. */
  line: string;
  at: number;
  /** Character offset of each mentioned option in the line, in order of mention. */
  mentions: Array<{ value: string; offset: number }>;
}

const isChoice = (f: InterviewField): f is ChoiceField => f.field.type === 'select' || f.field.type === 'choice';
const normalize = (text: string) => text.toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');

/** Word stems of an option label, so «Глянец» also matches «глянцевый», «Нежность» — «нежностью». */
function stems(label: string): string[] {
  const words = normalize(label)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4);
  if (words.length === 0) return [normalize(label).trim()].filter(Boolean);
  return words.map((w) => (w.length >= 6 ? w.slice(0, -2) : w.length === 5 ? w.slice(0, -1) : w));
}

function offsetOf(text: string, label: string): number {
  let first = -1;
  for (const stem of stems(label)) {
    const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, 'u').exec(text);
    if (!match) return -1;
    first = first < 0 ? match.index : Math.min(first, match.index);
  }
  return first;
}

/**
 * Finds a choice the editor is offering in a line: the choice field with at least two of its
 * variants named. Works the same for the live agent and the scripted interviewer, which reads the
 * options out («Стиль номера? Варианты: Глянец, Таблоид…»).
 */
export function offeredChoice(product: Product, line: string, at: number): OfferedChoice | null {
  const text = normalize(line);
  let best: OfferedChoice | null = null;
  for (const field of interviewFields(product).filter(isChoice)) {
    const mentions = field.field.options
      .map((o) => ({ value: o.value, offset: offsetOf(text, o.label) }))
      .filter((m) => m.offset >= 0)
      .sort((a, b) => a.offset - b.offset);
    if (mentions.length >= 2 && (!best || mentions.length > best.mentions.length)) best = { path: field.path, line, at, mentions };
  }
  return best;
}

export function choiceField(product: Product, path: string): ChoiceField | undefined {
  return interviewFields(product)
    .filter(isChoice)
    .find((f) => f.path === path);
}

/** About how fast the editor speaks, for following the voice through the variants. */
const MS_PER_CHAR = 66;

/**
 * The variants as cards that fly out of the orb. The one the editor is naming right now lifts and
 * glows, with a beam from the orb; once the line is said, all of them wait for a choice. A tap
 * picks a variant, as does saying it; the chosen card flares and the rest step back.
 */
export function OptionDeck({
  field,
  offer,
  speaking,
  chosen,
  current,
  Art,
  onPick,
}: {
  field: ChoiceField;
  offer: OfferedChoice;
  speaking: boolean;
  /** The variant just picked (the deck plays its exit). */
  chosen: string | null;
  /** The value already in the answers, if any. */
  current: string | null;
  Art?: VoiceOptionArt;
  onPick: (value: string) => void;
}) {
  const [voiced, setVoiced] = useState<string | null>(null);

  // Follow the voice: the variant named last before "now" is the one in the spotlight.
  useEffect(() => {
    const tick = () => {
      // Speech runs at about 15 characters a second; a line only shown on screen reads faster.
      const said = (Date.now() - offer.at) / (speaking ? MS_PER_CHAR : MS_PER_CHAR * 0.7);
      const done = said > offer.line.length + 18;
      const named = done ? null : ([...offer.mentions].reverse().find((m) => m.offset <= said)?.value ?? null);
      setVoiced(named);
    };
    const timer = setInterval(tick, 90);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [offer, speaking]);

  const options = field.field.options;
  const spotlight = chosen ?? voiced;
  const listRef = useRef<HTMLUListElement>(null);

  // On a phone the row scrolls: bring the variant in the spotlight to the middle.
  useEffect(() => {
    const list = listRef.current;
    const card = spotlight ? list?.querySelector<HTMLElement>(`[data-option="${CSS.escape(spotlight)}"]`)?.parentElement : null;
    if (!list || !card || list.scrollWidth <= list.clientWidth) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2, behavior: reduce ? 'auto' : 'smooth' });
  }, [spotlight]);
  return (
    <section aria-label={`Варианты: ${field.field.label}`} className="w-full" style={{ perspective: '1400px', ['--n' as string]: options.length }}>
      <p className="voice-scene mb-3 text-center text-xs tracking-[0.28em] text-muted uppercase max-sm:hidden">{field.field.label}</p>
      <ul ref={listRef} className="mx-auto flex max-w-full snap-x gap-3 overflow-x-auto px-4 pt-7 pb-2 sm:pt-6 sm:pb-3 [scrollbar-width:none] sm:justify-center sm:gap-4 sm:overflow-visible">
        {options.map((option, i) => {
          const lit = spotlight === option.value;
          const faded = chosen !== null && !lit;
          const mentioned = offer.mentions.some((m) => m.value === option.value);
          return (
            <li key={`${offer.at}-${option.value}`} className="voice-card-in relative shrink-0 snap-center" style={{ animationDelay: `${120 + i * 110}ms` } as CSSProperties}>
              {/* The beam from the orb above. */}
              {lit && !chosen && (
                <span
                  aria-hidden
                  className="voice-beam pointer-events-none absolute bottom-full left-1/2 h-[34vh] w-[2px] -translate-x-1/2 origin-bottom"
                  style={{
                    background: 'linear-gradient(to top, var(--c-accent), color-mix(in srgb, var(--c-accent) 35%, transparent) 45%, transparent)',
                  }}
                />
              )}
              <button
                type="button"
                data-option={option.value}
                aria-pressed={current === option.value || chosen === option.value}
                onClick={() => onPick(option.value)}
                className={cn(
                  // Between the live issue and the cover on large screens, however many variants there are.
                  'group relative flex w-[104px] flex-col sm:w-[clamp(118px,15vw,176px)] overflow-hidden rounded-[16px] border text-left backdrop-blur-md lg:w-[clamp(92px,calc((100vw-36rem)/var(--n)-1rem),176px)]',
                  'transition-[transform,opacity,filter,box-shadow,border-color] duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)]',
                  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white',
                  lit ? 'border-white/80 bg-white/12' : 'border-line bg-surface hover:-translate-y-1 hover:border-white/50',
                  !mentioned && !lit && chosen === null && 'opacity-75',
                  faded && 'scale-90 opacity-20 blur-[2px]',
                )}
                style={{
                  transform: lit ? (chosen ? 'translateY(-18px) scale(1.1)' : 'translateY(-14px) scale(1.05) rotateX(6deg)') : undefined,
                  boxShadow: lit ? '0 0 0 1px var(--c-accent), 0 18px 60px -12px var(--c-accent), 0 0 90px -20px var(--c-accent)' : undefined,
                }}
              >
                {Art ? (
                  <span className="block aspect-[210/297] w-full overflow-hidden bg-black/30">
                    <Art path={field.path} value={option.value} label={option.label} active={lit} />
                  </span>
                ) : (
                  <span className="grid aspect-[4/3] w-full place-items-center bg-[radial-gradient(circle_at_30%_20%,color-mix(in_srgb,var(--c-accent)_45%,transparent),transparent_70%)] px-2 text-center font-display text-lg leading-none italic sm:px-3 sm:text-2xl">
                    {option.label}
                  </span>
                )}
                <span className="flex flex-col gap-1 px-2.5 py-2 sm:px-3 sm:py-2.5">
                  <span className="text-[13px] leading-tight font-semibold sm:text-[15px]">{option.label}</span>
                  {option.description && <span className="line-clamp-2 text-[11px] leading-snug text-muted max-sm:hidden">{option.description}</span>}
                </span>
                {lit && chosen && <span aria-hidden className="voice-shine pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
