'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatTenge, type ProjectView } from '@px/contracts';
import { Button } from '@/shared/ui/button';
import { Notice } from '@/shared/ui/notice';
import { BalanceUpsell, type BalanceUpsellState } from './balance-upsell';
import { useCheckout } from './payment-panel';

/**
 * The one thing to do now, right under the title: on a phone the rest of the workspace is a long scroll, so the
 * customer never has to hunt for the pay button or for the step where they stopped.
 */
export function NextAction({
  editKey,
  project,
  done,
  total,
  resumeTitle,
  styleMissing = false,
  confirming,
  justPaid,
  voiceHref,
  onContinue,
  demoQuestions = 0,
  demoStarted = false,
  onDemo,
  onReview,
  upsell,
}: {
  editKey: string;
  project: ProjectView;
  /** Questionnaire sections filled in, of `total`. */
  done: number;
  total: number;
  /** The section the customer continues with. */
  resumeTitle: string;
  /** The style is not chosen yet: it is the first thing to do in the questionnaire. */
  styleMissing?: boolean;
  confirming: boolean;
  justPaid: boolean;
  voiceHref: string;
  onContinue: () => void;
  /** How many questions the demo has (0: no demo for this product) and how to open it. */
  demoQuestions?: number;
  /** Some demo answers are in: the card invites back to the demo instead of to start it. */
  demoStarted?: boolean;
  onDemo?: () => void;
  onReview: () => void;
  /** The offer next to the balance (copies for friends, gift box, express) and the order with it. */
  upsell?: BalanceUpsellState;
}) {
  const { pending, error, pay } = useCheckout(editKey);
  const { status, layout } = project;
  const quote = upsell?.quote ?? project.quote;
  const due = quote.total - project.paidAmount;
  let extra: ReactNode = null;

  let eyebrow = 'Сейчас';
  let title: string;
  let text: string | null = null;
  let action: ReactNode = null;
  let secondary: ReactNode = null;
  let progress: number | null = null;

  if (confirming) {
    title = 'Подтверждаем оплату…';
    text = 'Обычно несколько секунд — страница обновится сама.';
  } else if (status === 'draft') {
    title = `Предоплата ${formatTenge(quote.deposit)}`;
    text =
      demoQuestions > 0 && onDemo
        ? demoStarted
          ? 'Ваш демо-номер ждёт: откройте, покрутите журнал — и внесите предоплату, чтобы собрать весь.'
          : `Оплатите сейчас — или сначала посмотрите демо: ${demoQuestions} ${questions(demoQuestions)}, и вы увидите обложку и первые страницы своего журнала.`
        : 'Оплатите сейчас — или сначала заполните анкету: ответы сохранятся, а оплатить можно в конце.';
    action = (
      <Button id="pay-deposit-top" size="lg" className="w-full sm:w-auto" loading={pending === 'deposit'} onClick={() => void pay('deposit')}>
        Оплатить предоплату {formatTenge(quote.deposit)}
      </Button>
    );
    secondary =
      demoQuestions > 0 && onDemo ? (
        <Button variant="secondary" size="lg" className="w-full whitespace-normal! sm:w-auto" onClick={onDemo}>
          {demoStarted ? 'Открыть демо' : 'Сначала посмотреть демо'}
        </Button>
      ) : (
        <Button variant="secondary" size="lg" className="w-full whitespace-normal! sm:w-auto" onClick={onContinue}>
          {done > 0 && !styleMissing ? `Продолжить анкету: «${resumeTitle}»` : 'Сначала заполнить анкету'}
        </Button>
      );
  } else if (status === 'deposit_paid') {
    if (justPaid) eyebrow = 'Предоплата получена ✓';
    progress = total ? done / total : 0;
    if (styleMissing) {
      title = 'Сначала — стиль номера';
      text = 'От него зависят шрифты, цвета и обложка. Выберите один из четырёх — потом вопросы.';
      action = (
        <Button size="lg" className="w-full justify-between! gap-4 sm:w-auto" onClick={onContinue}>
          Выбрать стиль
          <span aria-hidden className="text-2xl leading-none">
            →
          </span>
        </Button>
      );
    } else if (done < total) {
      title = `Анкета: заполнено ${done} из ${total}`;
      text = done > 0 ? `Продолжайте с раздела «${resumeTitle}» — ответы сохраняются сами.` : 'Ответы сохраняются сами — можно делать перерывы.';
      action = (
        <Button size="lg" className="w-full justify-between! gap-4 whitespace-normal! sm:w-auto" onClick={onContinue}>
          <span className="text-left">{done > 0 ? `Продолжить: ${resumeTitle}` : `Начать: ${resumeTitle}`}</span>
          <span aria-hidden className="text-2xl leading-none">
            →
          </span>
        </Button>
      );
    } else {
      title = 'Анкета заполнена';
      text = 'Пролистайте превью и отправьте материалы в работу.';
      action = (
        <Button size="lg" className="w-full justify-between! gap-4 sm:w-auto" onClick={onReview}>
          Проверить превью и отправить
          <span aria-hidden className="text-2xl leading-none">
            ↓
          </span>
        </Button>
      );
    }
    secondary = (
      <Link href={voiceHref} className="text-[15px] font-medium underline decoration-2 underline-offset-4 sm:hidden">
        Или расскажите голосом — редактор сам заполнит анкету
      </Link>
    );
  } else if (status === 'awaiting_approval' && layout?.status === 'pending') {
    title = 'Макет готов — посмотрите его';
    text = 'Согласуйте или попросите правки. После согласования — оплата остатка и печать.';
    action = (
      <Button size="lg" className="w-full sm:w-auto" onClick={() => document.getElementById('layout')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
        Посмотреть макет ↓
      </Button>
    );
  } else if (status === 'awaiting_approval' && layout?.status === 'approved' && due > 0) {
    title = 'Макет согласован';
    text = upsell?.offer
      ? 'Осталось оплатить — и отправляем в печать. Пока заказ открыт, можно добавить к нему:'
      : 'Осталось оплатить — и отправляем в печать.';
    if (upsell) extra = <BalanceUpsell upsell={upsell} paidAmount={project.paidAmount} />;
    action = (
      <Button id="pay-balance-top" size="lg" className="w-full sm:w-auto" loading={pending === 'balance'} onClick={() => void pay('balance', upsell?.extras)}>
        Оплатить остаток {formatTenge(due)}
      </Button>
    );
  } else {
    return null;
  }

  return (
    <section aria-label="Что дальше" className="rounded-card border-2 border-ink bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{eyebrow}</p>
      <h2 className="mt-1 font-display text-xl font-semibold sm:text-2xl">{title}</h2>
      {progress !== null && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total}>
          <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
      {text && <p className="mt-2 max-w-[62ch] leading-relaxed text-muted">{text}</p>}
      {extra}
      {(action || secondary) && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {action}
          {secondary}
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
    </section>
  );
}

function questions(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'вопрос';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'вопроса';
  return 'вопросов';
}
