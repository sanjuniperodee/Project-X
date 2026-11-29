'use client';

import { useState } from 'react';
import { contributorSteps, formatDeadline, isDeadlineClose, type Contribution, type Product } from '@px/contracts';
import { inviteMessage, lastDayMessage, secondWaveMessage, whatsappShare } from '@/brands/invite-messages';
import { formatDate, plural } from '@/shared/lib/plural';
import { Button } from '@/shared/ui/button';

const whatsappClass =
  'inline-flex h-11 items-center justify-center rounded-control bg-[#25d366] px-4 text-[15px] font-medium text-black hover:brightness-95';

/** «Кем вы приходитесь герою»: the contributor field with id `relation`, if the product asks it. */
function relationOf(product: Product, contribution: Contribution): string | null {
  for (const step of contributorSteps(product)) {
    const value = step.fields.some((f) => f.id === 'relation') ? contribution.answers[step.id]?.relation : undefined;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/**
 * The invite link and how the collection goes: until when friends write, who already did (owner's workspace only —
 * the invite page never shows names) and ready reminders for the group chat.
 */
export function InvitePanel({
  product,
  subject,
  heroKind,
  url,
  contributions,
  deadline,
  askEventDate,
  accepting,
}: {
  product: Product;
  subject: string;
  /** «Кто герой номера», so the messages decline the name. */
  heroKind?: string;
  url: string;
  contributions: Contribution[];
  /** Until when friends write; null without an event date or once it has passed. */
  deadline: Date | null;
  /** The event date is not filled in yet: say what it gives. */
  askEventDate: boolean;
  accepting: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const { inviteTitle, contributorNoun } = product.collaboration;
  const now = new Date();
  const input = { productId: product.id, subject, heroKind, link: url, count: contributions.length, deadline, now };
  const reminders = [
    ...(deadline && isDeadlineClose(deadline, now) ? [{ id: 'last', label: 'Последний день', text: lastDayMessage({ ...input, deadline }) }] : []),
    { id: 'wave', label: 'Вторая волна', text: secondWaveMessage(input) },
  ];
  const newestFirst = [...contributions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="rounded-card border border-line bg-surface p-5" aria-labelledby="invite-title">
      <h2 id="invite-title" className="font-display text-xl font-semibold">
        {inviteTitle}
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        Отправьте ссылку: {contributorNoun} добавят истории и фото, не видя ответов друг друга.
      </p>
      {accepting ? (
        <>
          {deadline ? (
            <p className="mt-3 text-[15px] font-semibold">
              {contributorNoun.charAt(0).toUpperCase() + contributorNoun.slice(1)} пишут {formatDeadline(deadline)}
            </p>
          ) : (
            askEventDate && <p className="mt-3 text-sm text-muted">Укажите в анкете дату праздника — посчитаем, до какого дня ждать ответов.</p>
          )}
          <label htmlFor="invite-url" className="sr-only">
            Ссылка-приглашение
          </label>
          <input
            id="invite-url"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            className="mt-4 h-11 w-full truncate rounded-control border border-line bg-field px-3 text-sm"
          />
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void copy()}>
              {copied ? 'Скопировано' : 'Скопировать'}
            </Button>
            <a href={whatsappShare(inviteMessage(input))} target="_blank" rel="noopener noreferrer" className={whatsappClass}>
              В WhatsApp
            </a>
          </div>
        </>
      ) : (
        <p className="mt-3 text-[15px]">Приём историй закрыт: материалы уже в вёрстке.</p>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">
          {newestFirst.length === 0 ? 'Пока никто не ответил' : `Уже написали: ${plural(newestFirst.length, ['человек', 'человека', 'человек'])}`}
        </h3>
        {newestFirst.length > 0 && (
          <ul className="mt-2 divide-y divide-line">
            {newestFirst.map((c) => {
              const relation = relationOf(product, c);
              return (
                <li key={c.id} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                  <span className="min-w-0">
                    <span className="font-medium">{c.authorName}</span>
                    {relation && <span className="block truncate text-sm text-muted">{relation}</span>}
                  </span>
                  <time dateTime={c.createdAt} className="shrink-0 text-sm text-muted">
                    {formatDate(c.createdAt)}
                  </time>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {accepting && (
        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">Напомнить в чате</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {reminders.map((r) => (
              <li key={r.id} className="rounded-control border border-line p-3">
                <p className="text-sm font-medium">{r.label}</p>
                <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted">{r.text}</p>
                <a href={whatsappShare(r.text)} target="_blank" rel="noopener noreferrer" className={`${whatsappClass} mt-3 w-full`}>
                  Отправить в WhatsApp
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
