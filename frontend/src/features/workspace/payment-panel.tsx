'use client';

import { useState } from 'react';
import { formatTenge, PROJECT_STATUSES_PAID, type PaymentKind, type ProjectView } from '@px/contracts';
import { browserApi } from '@/shared/api/browser';
import { ApiError } from '@/shared/api/core';
import { SITE } from '@/shared/config/site';
import { Button } from '@/shared/ui/button';
import { Notice } from '@/shared/ui/notice';
import type { BalanceUpsellState } from './balance-upsell';

/** Leaves for the payment page; `pending` is the payment on its way, `error` what went wrong. */
export function useCheckout(editKey: string) {
  const [pending, setPending] = useState<PaymentKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** `extras` (balance only): the extras picked next to the button go into the order before the invoice. */
  async function pay(kind: PaymentKind, extras?: Record<string, number>) {
    setError(null);
    setPending(kind);
    try {
      const { redirectUrl } = await browserApi.checkout(editKey, kind, extras && Object.keys(extras).length > 0 ? extras : undefined);
      window.location.assign(redirectUrl);
    } catch (e) {
      setPending(null);
      setError(e instanceof ApiError ? e.message : 'Не удалось перейти к оплате. Попробуйте ещё раз.');
    }
  }
  return { pending, error, pay };
}

export function PaymentPanel({
  editKey,
  project,
  confirming,
  upsell,
}: {
  editKey: string;
  project: ProjectView;
  confirming: boolean;
  /** The extras picked next to the balance: the sums below and the invoice include them. */
  upsell?: BalanceUpsellState;
}) {
  const { pending, error, pay } = useCheckout(editKey);
  const { status } = project;
  const quote = upsell?.quote ?? project.quote;
  const payBalance = () => void pay('balance', upsell?.extras);

  return (
    <section id="payment" className="scroll-mt-6 rounded-card border border-line bg-surface p-5" aria-labelledby="payment-title">
      <h2 id="payment-title" className="font-display text-xl font-semibold">
        Оплата
      </h2>
      <dl className="mt-4 space-y-1.5 text-[15px]">
        <Row label="Стоимость" value={formatTenge(quote.total)} />
        <Row label="Оплачено" value={formatTenge(project.paidAmount)} />
        {project.paidAmount < quote.total && <Row label="Осталось" value={formatTenge(quote.total - project.paidAmount)} />}
      </dl>

      <div className="mt-5">
        {confirming ? (
          <Notice title="Подтверждаем оплату…">Обычно это занимает несколько секунд. Страница обновится сама.</Notice>
        ) : status === 'draft' ? (
          <>
            <Button id="pay-deposit" size="lg" className="w-full" loading={pending === 'deposit'} onClick={() => void pay('deposit')}>
              Оплатить предоплату {formatTenge(quote.deposit)}
            </Button>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">
              Анкету можно заполнять уже сейчас. Остаток {formatTenge(quote.balance)} — после согласования макета.
            </p>
          </>
        ) : status === 'awaiting_approval' && project.layout?.status === 'pending' ? (
          <p className="text-[15px] leading-relaxed text-muted">
            Оплата остатка {formatTenge(quote.total - project.paidAmount)} откроется, как только вы согласуете{' '}
            <a href="#layout" className="underline underline-offset-4">
              макет
            </a>
            .
          </p>
        ) : status === 'awaiting_approval' && project.layout?.status === 'approved' ? (
          <>
            <Button id="pay-balance" size="lg" className="w-full" loading={pending === 'balance'} onClick={payBalance}>
              Оплатить остаток {formatTenge(quote.total - project.paidAmount)}
            </Button>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">Макет согласован. После оплаты отправим заказ в печать.</p>
          </>
        ) : status === 'awaiting_approval' ? (
          <>
            <Button size="lg" className="w-full" loading={pending === 'balance'} onClick={payBalance}>
              Согласовать и оплатить {formatTenge(quote.total - project.paidAmount)}
            </Button>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">Если нужны правки, напишите менеджеру — оплату можно внести после.</p>
          </>
        ) : project.paidAmount >= quote.total ? (
          <>
            <p className="text-[15px] text-success">Заказ оплачен полностью.</p>
            {/* The order is closed for extras now: more copies go through the studio. */}
            {PROJECT_STATUSES_PAID.includes(status) && status !== 'delivered' && (
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Нужны ещё экземпляры для гостей?{' '}
                <a
                  href={`https://wa.me/${SITE.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`Здравствуйте! Хочу дозаказать экземпляры: «${project.subject}».`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4"
                >
                  Напишите в WhatsApp
                </a>
              </p>
            )}
          </>
        ) : (
          <p className="text-[15px] text-muted">Предоплата внесена. Остаток понадобится, когда покажем макет.</p>
        )}
        {error && (
          <div className="mt-3">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
