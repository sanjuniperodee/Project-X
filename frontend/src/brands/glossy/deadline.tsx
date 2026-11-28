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
  let text = `Макет готов на следующий день после того, как вы отправите материалы. Печать и доставка — ${productionDays} дней после согласования.`;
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

  return (
    <div className="border-2 border-black bg-white p-6 sm:p-8">
      <label htmlFor={id} className="block text-sm font-semibold tracking-[0.12em] uppercase">
        Успеем к празднику?
      </label>
      <input
        id={id}
        type="date"
        value={value}
        min={iso(today)}
        onChange={(e) => setValue(e.target.value)}
        className="mt-4 h-14 w-full border-2 border-black bg-white px-4 text-lg font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glossy-fuchsia"
      />
      <div aria-live="polite" className="mt-5">
        <p className={`font-display text-2xl leading-tight font-black ${tone === 'late' ? '' : tone === 'idle' ? 'text-muted' : 'text-glossy-fuchsia'}`}>{title}</p>
        <p className="mt-2 leading-relaxed text-muted">{text}</p>
      </div>
    </div>
  );
}
