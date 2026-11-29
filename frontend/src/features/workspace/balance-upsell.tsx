'use client';

import { useMemo, useState } from 'react';
import {
  balanceOffer,
  extraUnitPrice,
  formatDayMonth,
  formatTenge,
  withExtras,
  type BalanceOffer,
  type Product,
  type ProductExtra,
  type ProjectView,
  type Quote,
} from '@px/contracts';
import { Stepper } from '@/shared/ui/stepper';

export interface BalanceUpsellState {
  /** Null when there is nothing to offer (or the balance cannot be paid now). */
  offer: BalanceOffer | null;
  /** What goes with the balance checkout: offered extra id → quantity. Empty without an offer. */
  extras: Record<string, number>;
  /** The order with these extras: the same function the server applies, so the shown sum is the invoice. */
  quote: Quote;
  set: (extraId: string, quantity: number) => void;
}

/**
 * The offer next to the balance payment (approved layout, balance not paid): a copy for every friend who wrote,
 * starting at their number; the gift box and express production unticked. Lives in the workspace so the card on top
 * and the payment panel show and pay the same selection.
 */
export function useBalanceUpsell(product: Product, project: ProjectView): BalanceUpsellState {
  const payable = project.status === 'awaiting_approval' && project.layout?.status !== 'pending';
  const offer = useMemo(() => (payable ? balanceOffer(product, project) : null), [payable, product, project]);
  const [picked, setPicked] = useState<Record<string, number>>({});

  const extras = useMemo(() => {
    const out: Record<string, number> = {};
    if (!offer) return out;
    if (offer.copies) out[offer.copies.extra.id] = picked[offer.copies.extra.id] ?? offer.copies.suggested;
    for (const extra of offer.toggles) out[extra.id] = picked[extra.id] ?? 0;
    if (offer.express) out[offer.express.extra.id] = picked[offer.express.extra.id] ?? 0;
    return out;
  }, [offer, picked]);

  const quote = useMemo(() => {
    try {
      return withExtras(product, project.quote, extras);
    } catch {
      return project.quote;
    }
  }, [product, project.quote, extras]);

  return { offer, extras, quote, set: (id, quantity) => setPicked((current) => ({ ...current, [id]: quantity })) };
}

/** The block itself, inside the «Макет согласован» card right above the pay button. */
export function BalanceUpsell({ upsell, paidAmount }: { upsell: BalanceUpsellState; paidAmount: number }) {
  const { offer, extras, quote, set } = upsell;
  if (!offer) return null;
  const due = quote.total - paidAmount;

  return (
    <div className="mt-4 divide-y divide-line rounded-card border border-line" role="group" aria-label="Добавить к заказу">
      {offer.copies && <Copies offer={offer.copies} quantity={extras[offer.copies.extra.id] ?? 0} onChange={(q) => set(offer.copies!.extra.id, q)} />}
      {offer.toggles.map((extra) => (
        <Toggle
          key={extra.id}
          extra={extra}
          checked={(extras[extra.id] ?? 0) > 0}
          onChange={(on) => set(extra.id, on ? 1 : 0)}
          note={extra.description}
        />
      ))}
      {offer.express && (
        <Toggle
          extra={offer.express.extra}
          checked={(extras[offer.express.extra.id] ?? 0) > 0}
          onChange={(on) => set(offer.express!.extra.id, on ? 1 : 0)}
          note={`Без срочной печати не успеем к ${formatDayMonth(offer.express.eventDate)}. ${offer.express.extra.description}`}
          urgent
        />
      )}
      <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-[15px]">
        <span className="text-muted">К оплате сейчас</span>
        <span className="font-semibold tabular-nums" aria-live="polite">
          {formatTenge(due)}
        </span>
      </p>
    </div>
  );
}

function Copies({ offer, quantity, onChange }: { offer: NonNullable<BalanceOffer['copies']>; quantity: number; onChange: (q: number) => void }) {
  const { extra, contributors } = offer;
  const unit = extraUnitPrice(extra, quantity);
  const tier = [...(extra.priceTiers ?? [])].sort((a, b) => a.minQuantity - b.minQuantity)[0];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
      <div className="min-w-0 flex-1 basis-64">
        {/* Cover Me wording: only the glossy catalog offers a copy per friend. */}
        <p className="font-semibold">
          {contributors > 0
            ? `${contributors} ${friendsWrote(contributors)} в номер. Подарите каждому экземпляр?`
            : 'Экземпляр для гостей — такой же журнал, чтобы увезли домой'}
        </p>
        <p className="mt-0.5 text-sm leading-relaxed text-muted">
          {formatTenge(unit)} за штуку
          {tier && (quantity >= tier.minQuantity ? ` — цена от ${tier.minQuantity} шт.` : `, от ${tier.minQuantity} шт. — по ${formatTenge(tier.unitPrice)}`)}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <Stepper label={extra.name} value={quantity} max={extra.maxQuantity} onChange={onChange} />
        <span className="w-20 text-right font-medium tabular-nums">{quantity > 0 ? `+${formatTenge(unit * quantity)}` : ''}</span>
      </div>
    </div>
  );
}

function Toggle({
  extra,
  checked,
  onChange,
  note,
  urgent = false,
}: {
  extra: ProductExtra;
  checked: boolean;
  onChange: (on: boolean) => void;
  note: string;
  urgent?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 px-4 py-4">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--c-ink)]" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="font-semibold">{extra.name}</span>
          <span className="font-medium tabular-nums">+{formatTenge(extra.unitPrice)}</span>
        </span>
        <span className={urgent ? 'mt-0.5 block text-sm leading-relaxed font-medium text-ink' : 'mt-0.5 block text-sm leading-relaxed text-muted'}>
          {note}
        </span>
      </span>
    </label>
  );
}

/** «1 друг написал», «3 друга написали», «5 друзей написали». */
function friendsWrote(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'друг написал';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'друга написали';
  return 'друзей написали';
}
