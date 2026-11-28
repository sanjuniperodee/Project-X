'use client';

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { PROJECT_STATUS_LABELS, type ProjectView } from '@px/contracts';
import { STYLE_ART } from '@/brands/style-art';
import { browserApi } from '@/shared/api/browser';
import { ApiError } from '@/shared/api/core';
import { cn } from '@/shared/lib/cn';
import { forgetOrder, ordersSnapshot, subscribeOrders, type RememberedOrder } from '@/shared/lib/my-orders';
import { Button, buttonClass } from '@/shared/ui/button';
import { Notice } from '@/shared/ui/notice';

type Fresh = ProjectView | 'missing' | undefined;

/** "My orders": every order this browser opened, with its live status, and the way back to where the customer stopped. */
export function MyOrders({ createHref }: { createHref: string }) {
  const raw = useSyncExternalStore(subscribeOrders, ordersSnapshot, () => '[]');
  const orders = useMemo(() => {
    try {
      return JSON.parse(raw) as RememberedOrder[];
    } catch {
      return [];
    }
  }, [raw]);
  const [fresh, setFresh] = useState<Record<string, Fresh>>({});

  // Live status (it moves on without the customer: payments, the layout, the studio).
  useEffect(() => {
    let alive = true;
    for (const o of orders) {
      browserApi
        .project(o.editKey)
        .then((view) => alive && setFresh((f) => ({ ...f, [o.editKey]: view })))
        .catch((e) => alive && e instanceof ApiError && e.isNotFound && setFresh((f) => ({ ...f, [o.editKey]: 'missing' })));
    }
    return () => {
      alive = false;
    };
  }, [orders]);

  return (
    <div className="flex flex-col gap-10">
      {orders.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {orders.map((o) => (
            <li key={o.editKey}>
              <OrderCard order={o} fresh={fresh[o.editKey]} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-card border border-dashed border-line bg-surface p-6">
          <h2 className="font-display text-xl font-semibold">Пока пусто</h2>
          <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">
            Здесь появятся заказы, которые вы открывали на этом устройстве: демо, анкеты, макеты — и с какого места продолжить.
          </p>
          <a href={createHref} className="mt-4 inline-block font-semibold underline decoration-2 underline-offset-4">
            Оформить новый заказ
          </a>
        </div>
      )}
      <LinksByPhone hasOrders={orders.length > 0} />
    </div>
  );
}

function OrderCard({ order: o, fresh }: { order: RememberedOrder; fresh: Fresh }) {
  const view = fresh && fresh !== 'missing' ? fresh : null;
  const status = view?.status ?? o.status;
  const approvedUnpaid = view?.status === 'awaiting_approval' && view.layout?.status === 'approved' && view.paidAmount < view.quote.total;
  const label = approvedUnpaid ? 'Макет согласован — осталось оплатить остаток' : PROJECT_STATUS_LABELS[status];
  const filling = status === 'draft' || status === 'deposit_paid';
  const cover = view?.layout?.pages[0]?.previewUrl ?? null;
  const Art = STYLE_ART[o.productId];
  const action =
    status === 'draft'
      ? o.done > 0 || o.style
        ? 'Продолжить'
        : 'Открыть'
      : status === 'deposit_paid'
        ? 'Продолжить анкету'
        : status === 'awaiting_approval'
          ? approvedUnpaid
            ? 'Оплатить остаток'
            : 'Посмотреть макет'
          : 'Открыть заказ';

  if (fresh === 'missing') {
    return (
      <article className="flex items-center justify-between gap-4 rounded-card border border-line p-5 text-muted">
        <span>
          {o.productName} «{o.subject}» — заказ не найден
        </span>
        <Button variant="ghost" onClick={() => forgetOrder(o.editKey)}>
          Убрать
        </Button>
      </article>
    );
  }

  return (
    <article className="flex h-full gap-4 rounded-card border border-line bg-surface p-4 sm:gap-5 sm:p-5">
      <a href={o.url} tabIndex={-1} aria-hidden className="relative block aspect-[210/297] w-24 shrink-0 overflow-hidden rounded-[6px] bg-ink/5 sm:w-28">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- layout previews are SVGs served by the media service
          <img src={cover} alt="" className="size-full object-cover" />
        ) : Art && o.style ? (
          <Art value={o.style} label={o.subject} active={false} heroName={o.heroName ?? o.subject} />
        ) : (
          <span className="flex size-full items-center justify-center font-display text-3xl font-semibold text-muted">{o.subject.slice(0, 1)}</span>
        )}
      </a>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-sm text-muted">{o.productName}</p>
        <h3 className="mt-0.5 truncate font-display text-xl font-semibold">{o.subject}</h3>
        <p className={cn('mt-1 text-[15px] leading-snug', status === 'cancelled' ? 'text-danger' : 'font-medium')}>{label}</p>
        {filling && o.total > 0 && (
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={o.done} aria-valuemin={0} aria-valuemax={o.total} aria-label="Анкета">
              <div className="h-full rounded-full bg-ink" style={{ width: `${Math.round((o.done / o.total) * 100)}%` }} />
            </div>
            <p className="mt-1.5 text-sm text-muted">
              Анкета: {o.done} из {o.total}
              {o.resumeTitle && o.done < o.total ? ` · остановились на «${o.resumeTitle}»` : ''}
            </p>
          </div>
        )}
        <p className="mt-2 text-xs text-muted">Открывали {new Date(o.visitedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-4">
          <a href={o.url} className={buttonClass('primary', 'md')}>
            {action} →
          </a>
          <button type="button" className="min-h-11 text-sm text-muted underline underline-offset-4" onClick={() => forgetOrder(o.editKey)}>
            Убрать из списка
          </button>
        </div>
      </div>
    </article>
  );
}

function LinksByPhone({ hasOrders }: { hasOrders: boolean }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await browserApi.requestOrderLinks(phone);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? (Object.values(e.fields)[0] ?? e.message) : 'Не получилось отправить. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="by-phone" className="rounded-card border-2 border-ink p-5 sm:p-6">
      <h2 id="by-phone" className="font-display text-xl font-semibold sm:text-2xl">
        {hasOrders ? 'Нет нужного заказа?' : 'Оформляли заказ на другом устройстве?'}
      </h2>
      <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">
        Укажите номер, который оставляли в заказе, — пришлём ссылки на все ваши заказы в WhatsApp. Каждая откроется там, где вы остановились.
      </p>
      {done ? (
        <div className="mt-4">
          <Notice tone="success" title="Готово">
            Если на этот номер есть заказы, ссылки уже в WhatsApp. Повторно можно запросить через 10 минут.
          </Notice>
        </div>
      ) : (
        <form onSubmit={send} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="sr-only" htmlFor="links-phone">
            Номер телефона
          </label>
          <input
            id="links-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+7 701 234 56 78"
            className="h-12 min-w-0 flex-1 rounded-control border-2 border-line bg-field px-4 text-[16px] outline-none focus-visible:border-ink"
          />
          <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
            Прислать ссылки
          </Button>
        </form>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </section>
  );
}
