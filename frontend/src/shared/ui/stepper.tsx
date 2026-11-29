/** − 3 + : a quantity from 0 to `max`. */
export function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const btn =
    'flex size-10 items-center justify-center rounded-control border-2 border-line text-lg leading-none hover:border-ink disabled:opacity-40';
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(Math.max(0, value - 1))} disabled={value === 0} aria-label="Убрать один">
        −
      </button>
      <output aria-live="polite" className="w-8 text-center font-semibold tabular-nums">
        {value}
      </output>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Добавить один">
        +
      </button>
    </div>
  );
}
