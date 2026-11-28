'use client';

import type { FieldOption } from '@px/contracts';
import type { StyleArt } from '@/brands/style-art';
import { cn } from '@/shared/lib/cn';

/**
 * The style of the product as cards to tap: the first choice of every order, before any question. With `Art`
 * each card is the cover in that style with the hero's name.
 */
export function StylePicker({
  options,
  value,
  pending,
  onPick,
  Art,
  heroName,
  dark = false,
  compact = false,
  label = 'Стиль номера',
}: {
  options: FieldOption[];
  value?: string;
  /** The style being saved right now. */
  pending?: string | null;
  onPick: (value: string) => void;
  Art?: StyleArt;
  heroName?: string;
  /** On the dark voice studio. */
  dark?: boolean;
  /** Four small covers in a row with names only (descriptions from the desktop up): fits above the start button. */
  compact?: boolean;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid w-full gap-3 sm:gap-4', compact ? 'grid-cols-4 gap-2' : Art ? 'grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2')}>
      {options.map((option) => {
        const active = option.value === value;
        const saving = option.value === pending;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={Boolean(pending)}
            onClick={() => onPick(option.value)}
            className={cn(
              'group flex min-h-11 flex-col overflow-hidden rounded-card border-2 text-left transition-[border-color,box-shadow,opacity] duration-200 disabled:cursor-wait',
              dark ? 'border-white/15 bg-white/5 text-white hover:border-white/50' : 'border-line bg-surface hover:border-ink',
              active && (dark ? 'border-white ring-2 ring-white/40' : 'border-ink ring-2 ring-ink/20'),
              pending && !saving && 'opacity-50',
            )}
          >
            {Art && (
              <span className={cn('relative block aspect-[210/297] w-full overflow-hidden', dark ? 'bg-white/5' : 'bg-ink/5')}>
                <Art value={option.value} label={option.label} active={active || saving} heroName={heroName} />
                {saving && <span aria-hidden className="absolute inset-0 animate-pulse bg-white/30" />}
              </span>
            )}
            <span className={cn('flex flex-col gap-1', compact ? 'p-2 text-sm sm:p-3' : 'p-3 sm:p-4')}>
              <span className="font-semibold">
                {option.label}
                {saving && <span className="sr-only"> — сохраняем</span>}
              </span>
              {option.description && (
                <span className={cn('text-sm leading-snug', dark ? 'text-white/65' : 'text-muted', Art && 'line-clamp-3 sm:line-clamp-none', compact && 'hidden lg:block')}>
                  {option.description}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
