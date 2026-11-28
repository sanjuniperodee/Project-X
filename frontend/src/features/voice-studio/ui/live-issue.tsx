'use client';

import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { display, interviewFields, isAnswered, type Answers, type InterviewField, type MediaRef, type Product } from '@px/contracts';
import { cn } from '@/shared/lib/cn';
import type { VoiceIssueTheme } from './extras';

/** The questionnaire as rubrics of the issue: one page per step, in order. */
export interface Rubric {
  id: string;
  title: string;
  fields: InterviewField[];
  answered: number;
  total: number;
}

export function rubricsOf(product: Product, answers: Answers): Rubric[] {
  const out: Rubric[] = [];
  for (const f of interviewFields(product)) {
    let rubric = out.find((r) => r.id === f.step.id);
    if (!rubric) {
      rubric = {
        id: f.step.id,
        title: f.step.title,
        fields: [],
        answered: 0,
        total: 0,
      };
      out.push(rubric);
    }
    rubric.fields.push(f);
    rubric.total++;
    if (isAnswered(f.field, answers[f.step.id]?.[f.field.id])) rubric.answered++;
  }
  return out;
}

/** An answer as one line of the page. */
export function answerText(f: InterviewField, value: unknown): string {
  if (f.field.type === 'list') {
    const items = Array.isArray(value) ? value : [];
    const first = items
      .slice(-3)
      .map((item) =>
        Object.values((item ?? {}) as Record<string, unknown>)
          .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
          .join(' — '),
      )
      .filter(Boolean);
    return first.join(' · ');
  }
  return display(f.field, value);
}

const photosOf = (answers: Answers, f: InterviewField): MediaRef[] => {
  const value = answers[f.step.id]?.[f.field.id];
  return Array.isArray(value) ? (value as MediaRef[]).filter((p) => p && typeof p.url === 'string') : [];
};

const TILTS = [-7, 5, -3, 8, -5, 3];

/**
 * The page of the issue being written right now, beside the orb. Each answer flies in from the
 * conversation and settles into its slot (typed in, with a flash); empty slots shimmer, photos
 * drop on the page as prints; the page turns when the talk moves to another rubric.
 */
export function LiveIssue({
  product,
  answers,
  active,
  pending,
  landed,
  focus,
  theme,
}: {
  product: Product;
  answers: Answers;
  active: string;
  /** Answers still flying to their slot: the slot waits for them. */
  pending: ReadonlySet<string>;
  /** path → how many times something landed there (restarts the flash). */
  landed: Readonly<Record<string, number>>;
  /** The slot an answer is flying to: scrolled into view before it lands. */
  focus?: string;
  theme: VoiceIssueTheme;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // Before the flight measures its target (sibling layout effects run after this one).
  useLayoutEffect(() => {
    const list = listRef.current;
    const slot = focus ? list?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(focus)}"]`) : null;
    if (!list || !slot) return;
    const top = slot.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + slot.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 3);
  }, [focus, active]);
  const rubrics = useMemo(() => rubricsOf(product, answers), [product, answers]);
  const index = Math.max(
    0,
    rubrics.findIndex((r) => r.id === active),
  );
  const rubric = rubrics[index];
  if (!rubric) return null;
  const textFields = rubric.fields.filter((f) => f.field.type !== 'photos');
  const photoFields = rubric.fields.filter((f) => f.field.type === 'photos');
  const photos = photoFields.flatMap((f) => photosOf(answers, f).map((p) => ({ ...p, path: f.path })));

  const headline: CSSProperties = {
    fontFamily: theme.display,
    fontWeight: theme.displayWeight ?? 700,
    fontStyle: theme.displayItalic ? 'italic' : undefined,
    textTransform: theme.displayUpper ? 'uppercase' : undefined,
  };

  return (
    <div className="flex flex-col gap-4">
      <Constellation rubrics={rubrics} active={index} />
      <div className="relative" style={{ perspective: '1600px' }}>
        <div className="transition-transform duration-700 ease-out [transform:rotateY(13deg)_rotateX(3deg)] hover:[transform:none]" style={{ transformStyle: 'preserve-3d' }}>
          {/* Pages under this one: the issue already has a thickness. */}
          <span aria-hidden className="absolute inset-0 translate-x-2.5 translate-y-2 rotate-[2deg] rounded-[6px] opacity-50 transition-colors duration-700" style={{ background: theme.paper }} />
          <span aria-hidden className="absolute inset-0 translate-x-1 translate-y-1 rotate-[1deg] rounded-[6px] opacity-75 transition-colors duration-700" style={{ background: theme.paper }} />
          <article
            key={rubric.id}
            aria-label={`Страница номера: ${rubric.title}`}
            className="voice-turn relative flex aspect-[210/297] w-full flex-col overflow-hidden rounded-[6px] px-5 pt-4 pb-5 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.9)] transition-colors duration-700"
            style={{ background: theme.paper, color: theme.ink }}
          >
            <header className="flex items-center justify-between text-[9px] tracking-[0.24em] uppercase" style={{ color: theme.muted }}>
              <span
                style={{
                  fontFamily: theme.display,
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                }}
              >
                {theme.masthead}
              </span>
              <span>Стр. {String(index + 2).padStart(2, '0')}</span>
            </header>
            <span aria-hidden className="mt-2 h-px w-full" style={{ background: theme.ink, opacity: 0.85 }} />

            <p className="mt-4 text-[9px] font-semibold tracking-[0.3em] uppercase" style={{ color: theme.accent }}>
              Рубрика {String(index + 1).padStart(2, '0')}
            </p>
            <h3 className="mt-1 text-[26px] leading-[0.98] text-balance" style={headline}>
              {rubric.title}
            </h3>

            <ul ref={listRef} className="mt-4 flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
              {textFields.map((f) => {
                const value = answers[f.step.id]?.[f.field.id];
                const filled = isAnswered(f.field, value) && !pending.has(f.path);
                const flash = landed[f.path];
                return (
                  <li
                    key={f.path}
                    data-slot={f.path}
                    className="rounded-[4px] border-t pt-1.5"
                    style={{
                      borderColor: `color-mix(in srgb, ${theme.ink} 16%, transparent)`,
                    }}
                  >
                    <p className="text-[8px] tracking-[0.22em] uppercase" style={{ color: theme.muted }}>
                      {f.field.label}
                    </p>
                    {filled ? (
                      <p
                        key={flash ?? 0}
                        className={cn('line-clamp-3 rounded-[3px] text-[13px] leading-snug', flash ? 'voice-slot-glow' : '')}
                        style={{
                          fontFamily: theme.body,
                          ['--glow' as string]: theme.accent,
                        }}
                      >
                        <span className={flash ? 'voice-type inline-block' : undefined}>{answerText(f, value)}</span>
                      </p>
                    ) : (
                      <span aria-hidden className="mt-1 flex flex-col gap-1">
                        <span
                          className="voice-shimmer block h-2 w-4/5 rounded-full"
                          style={{
                            backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${theme.ink} 8%, transparent) 25%, color-mix(in srgb, ${theme.accent} 30%, transparent) 50%, color-mix(in srgb, ${theme.ink} 8%, transparent) 75%)`,
                          }}
                        />
                        <span
                          className="block h-2 w-1/2 rounded-full"
                          style={{
                            background: `color-mix(in srgb, ${theme.ink} 7%, transparent)`,
                          }}
                        />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            {photoFields.length > 0 && (
              <div data-slot={photoFields[0]!.path} className={cn('relative mt-2 shrink-0', textFields.length > 0 ? 'h-[34%]' : 'h-[70%]')}>
                {photos.length === 0 ? (
                  <p
                    className="grid h-full place-items-center rounded-[4px] border border-dashed text-center text-[10px] tracking-[0.2em] uppercase"
                    style={{
                      borderColor: `color-mix(in srgb, ${theme.ink} 30%, transparent)`,
                      color: theme.muted,
                    }}
                  >
                    Место для фото
                  </p>
                ) : (
                  photos.slice(-6).map((photo, i, list) => (
                    <figure
                      key={photo.id}
                      className="voice-polaroid absolute top-1/2 left-1/2 w-[42%] bg-white p-1 pb-3.5 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.55)]"
                      style={{
                        transform: `translate(calc(-50% + ${(i - (list.length - 1) / 2) * 26}px), -50%) rotate(${TILTS[i % TILTS.length]}deg)`,
                        zIndex: i,
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded by this person, served by our media service */}
                      <img src={photo.url} alt="" className="aspect-square w-full object-cover" loading="lazy" />
                    </figure>
                  ))
                )}
              </div>
            )}

            <footer className="mt-3 flex items-end justify-between text-[8px] tracking-[0.2em] uppercase" style={{ color: theme.muted }}>
              <span>
                {rubric.answered} из {rubric.total}
              </span>
              <span>№ 01</span>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
}

/**
 * The rubrics of the issue as a constellation: a star per rubric that fills as its answers
 * come in, the current one breathing, the lines between finished ones lit.
 */
export function Constellation({ rubrics, active }: { rubrics: Rubric[]; active: number }) {
  const W = 300;
  const H = 54;
  const points = rubrics.map((_, i) => ({
    x: 14 + (rubrics.length > 1 ? (i * (W - 28)) / (rubrics.length - 1) : (W - 28) / 2),
    y: H / 2 + Math.sin(i * 1.35 + 0.4) * 12,
  }));
  const done = (r: Rubric) => r.total > 0 && r.answered === r.total;
  const answered = rubrics.reduce((n, r) => n + r.answered, 0);
  const total = rubrics.reduce((n, r) => n + r.total, 0);
  return (
    <div>
      <p className="flex items-baseline justify-between text-sm text-muted">
        <span>Номер собирается</span>
        <span className="font-display text-2xl text-ink tabular-nums">
          {answered}
          <span className="text-sm text-muted"> / {total}</span>
        </span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full overflow-visible" role="img" aria-label={`Рубрики: ${rubrics.map((r) => `${r.title} ${r.answered} из ${r.total}`).join(', ')}`}>
        {points.slice(1).map((p, i) => {
          const lit = done(rubrics[i]!) && rubrics[i + 1]!.answered > 0;
          return (
            <line
              key={i}
              x1={points[i]!.x}
              y1={points[i]!.y}
              x2={p.x}
              y2={p.y}
              stroke={lit ? 'var(--c-accent)' : 'rgb(255 255 255 / 0.18)'}
              strokeWidth={lit ? 1.4 : 1}
              strokeDasharray={lit ? undefined : '2 4'}
              className="transition-[stroke] duration-700"
            />
          );
        })}
        {rubrics.map((r, i) => {
          const { x, y } = points[i]!;
          const share = r.total ? r.answered / r.total : 0;
          const C = 2 * Math.PI * 7;
          return (
            <g key={r.id}>
              {i === active && <circle cx={x} cy={y} r={9} fill="var(--c-accent)" className="voice-star" />}
              <circle cx={x} cy={y} r={7} fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth={1.5} />
              <circle
                cx={x}
                cy={y}
                r={7}
                fill="none"
                stroke="var(--c-accent)"
                strokeWidth={1.8}
                strokeDasharray={`${share * C} ${C}`}
                transform={`rotate(-90 ${x} ${y})`}
                className="transition-[stroke-dasharray] duration-700 ease-out"
              />
              <circle cx={x} cy={y} r={done(r) ? 3.4 : 2.2} fill={done(r) || i === active ? '#fff' : 'rgb(255 255 255 / 0.45)'} className="transition-all duration-500" />
            </g>
          );
        })}
      </svg>
      <p className="mt-1 truncate text-xs text-muted">
        Сейчас: <span className="text-ink">{rubrics[active]?.title}</span>
      </p>
    </div>
  );
}

/** Phones: the live issue as one line under the header, where answers land. */
export function IssueStrip({ rubrics, active, last, landedKey, theme }: { rubrics: Rubric[]; active: number; last: string | null; landedKey: number; theme: VoiceIssueTheme }) {
  const rubric = rubrics[active];
  return (
    <div
      data-slot-fallback
      className="mx-auto flex w-full max-w-md items-center gap-3 rounded-full py-1.5 pr-3 pl-1.5 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.8)] transition-colors duration-700"
      style={{ background: theme.paper, color: theme.ink }}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-bold" style={{ background: theme.ink, color: theme.paper }}>
        {String(active + 2).padStart(2, '0')}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[10px] tracking-[0.18em] uppercase" style={{ color: theme.muted }}>
          {rubric?.title}
        </span>
        <span key={landedKey} className={cn('block truncate text-[13px] leading-tight', landedKey > 0 && 'voice-type')} style={{ fontFamily: theme.body }}>
          {last ?? 'Ответы появятся здесь'}
        </span>
      </span>
      <span aria-hidden className="flex shrink-0 gap-1">
        {rubrics.map((r, i) => (
          <span
            key={r.id}
            className="size-1.5 rounded-full transition-colors duration-500"
            style={{
              background: r.answered === r.total ? theme.accent : i === active ? theme.ink : `color-mix(in srgb, ${theme.ink} 22%, transparent)`,
            }}
          />
        ))}
      </span>
    </div>
  );
}
