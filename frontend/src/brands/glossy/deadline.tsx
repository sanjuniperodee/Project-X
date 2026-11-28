'use client';

import { useId, useState } from 'react';
import { formatTenge } from '@px/contracts';

const DAY = 86_400_000;
const format = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });

/** Local calendar date as yyyy-mm-dd, for the date input. */
function iso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * «Успеем к празднику?»: the customer picks the date of the party and sees the last day to send
 * the materials. The layout is ready the day after the materials; printing and delivery take
 * `productionDays` after the layout is approved, `expressDays` with the express option.
 */
export function Deadline({ productionDays, expressDays, expressPrice }: { productionDays: number; expressDays?: number; expressPrice?: number }) {
  const id = useId();
  const [value, setValue] = useState('');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const party = value ? new Date(`${value}T00:00:00`) : null;
  const days = party ? Math.round((party.getTime() - today.getTime()) / DAY) : null;
  // One day for the layout, then production.
  const standard = productionDays + 1;
  const express = expressDays ? expressDays + 1 : null;
  const before = (n: number) => format.format(new Date(party!.getTime() - n * DAY));

  let tone: 'ok' | 'express' | 'late' | 'idle' = 'idle';
  let title = 'Выберите дату праздника';
  let text = `Макет — на следующий день после материалов, печать и доставка — ${productionDays} дней после согласования.`;
  if (days !== null && days < 0) {
    title = 'Эта дата уже прошла';
    text = 'Выберите день праздника — посчитаем, когда отправить материалы.';
  } else if (days !== null && days >= standard) {
    tone = 'ok';
    const spare = days - standard;
    title = `Успеваем. Отправьте материалы до ${before(standard)}`;
    text =
      spare >= 3
        ? `В запасе ${spare} дн. — хватит, чтобы друзья спокойно написали свои истории. Анкету можно начать сегодня и заполнять частями.`
        : 'Времени в обрез: начните анкету сегодня, а друзьям дайте день-два на истории.';
  } else if (days !== null && express !== null && days >= express) {
    tone = 'express';
    title = `Успеем со срочным производством. Материалы — до ${before(express)}`;
    text = `Срочная печать и доставка занимают ${expressDays} дня после согласования макета${expressPrice ? `, это +${formatTenge(expressPrice)}` : ''}.`;
  } else if (days !== null) {
    tone = 'late';
    title = 'Напечатать к этой дате не успеем';
    text = 'Но макет будет готов на следующий день: номер можно листать онлайн и показать на празднике с экрана, а журнал вручить позже.';
  }

  // Compact: one line with the date field, one short answer. The field shows its own hint while empty (iOS draws an
  // empty box there) and never grows wider than the card (iOS date inputs have an intrinsic width).
  return (
    <div className="border-2 border-black bg-white p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label htmlFor={id} className="text-sm font-semibold tracking-[0.12em] uppercase">
          Успеем к празднику?
        </label>
        <span className="relative block w-full min-w-0 sm:w-56">
          <input
            id={id}
            type="date"
            value={value}
            min={iso(today)}
            onChange={(e) => setValue(e.target.value)}
            className={`block h-12 w-full max-w-full min-w-0 appearance-none border-2 border-black bg-white px-3 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glossy-fuchsia [&::-webkit-date-and-time-value]:text-left ${value ? '' : 'text-transparent'}`}
          />
          {!value && (
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted">
              Дата праздника
            </span>
          )}
        </span>
      </div>
      <div aria-live="polite" className="mt-3">
        {tone !== 'idle' || days !== null ? (
          <p className={`text-lg leading-snug font-bold ${tone === 'late' ? '' : tone === 'idle' ? 'text-muted' : 'text-glossy-fuchsia'}`}>{title}</p>
        ) : null}
        <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
      </div>
    </div>
  );
}
