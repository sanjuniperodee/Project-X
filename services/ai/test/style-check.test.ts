import type { DraftContent } from '@px/contracts';
import { describe, expect, it } from 'vitest';
import { checkStyle } from '../src/domain/style-check';

const materials = `Герой: Айгерим
Фраза, которую все от неё слышат: Ну давайте уже!
Привычки: Пьёт флэт уайт только на овсяном, опаздывает везде, кроме плова.
Самая яркая история: на третьем курсе открыла кофейню «Дәм» в подвале общежития.`;

const draft = (patch: Partial<DraftContent>): DraftContent => ({
  title: 'Айгерим, которая не опаздывает на плов',
  lead: 'Этот номер собирали втайне три недели.',
  sections: [],
  cards: [],
  art: { rubrics: [], tagline: '', horoscope: '', facts: [], quiz: [], hero: { kind: '', genitive: '', dative: '', accusative: '', prepositional: '' }, highlights: [] },
  ...patch,
});

const problems = (d: DraftContent, loudTitles = false) => checkStyle(d, materials, { loudTitles }).map((x) => x.problem);

describe('Cover Me style check', () => {
  it('passes a plain, factual draft', () => {
    const d = draft({
      sections: [
        {
          heading: 'Большое интервью',
          body: 'На третьем курсе Айгерим открыла кофейню в подвале общежития.\n\nОпаздывает она везде, кроме плова. Друзья говорят, что её главная фраза — «Ну давайте уже!»',
        },
      ],
    });
    expect(problems(d)).toEqual([]);
  });

  it('finds stock phrases and machine constructions', () => {
    const d = draft({
      lead: 'Айгерим — яркая личность и настоящая находка для друзей.',
      sections: [{ heading: 'Большое интервью', body: 'Кофе для неё не просто напиток, а способ жить. Она смелая, весёлая и упрямая.' }],
    });
    const found = problems(d);
    expect(found).toContain('штамп «яркая личность»');
    expect(found).toContain('штамп «настоящая находка»');
    expect(found).toContain('конструкция «не просто…, а…» / «это не…, это…»');
    expect(found).toContain('три прилагательных подряд');
  });

  it('flags quotes that are not in the materials, keeps the verbatim ones', () => {
    const d = draft({
      sections: [
        {
          heading: 'Глазами друзей',
          body: 'Она часто повторяет: «Ну давайте уже». А однажды сказала: «Кофе спасает мир, если варить его с любовью».',
        },
      ],
    });
    const quotes = checkStyle(d, materials).filter((x) => x.problem.startsWith('цитата'));
    expect(quotes).toHaveLength(1);
    expect(quotes[0]!.excerpt).toContain('Кофе спасает мир');
  });

  it('allows exclamations in tabloid titles but not in prose', () => {
    const d = draft({ title: 'Шок! Она пришла вовремя', lead: 'Мы не верили!' });
    expect(problems(d, true)).toEqual(['восклицательный знак']);
    expect(problems(d, false)).toHaveLength(2);
  });

  it('flags emoji, dash overload and paragraphs opening the same way', () => {
    const d = draft({
      lead: 'Она — сова — и это — её право ☕',
      sections: [{ heading: 'Большое интервью', body: 'Она любит кофе.\nОна любит горы.\nОна любит плов.' }],
    });
    const found = problems(d);
    expect(found).toContain('эмодзи');
    expect(found).toContain('3 тире в одном абзаце');
    expect(found).toContain('3 абзаца начинаются со слова «она»');
  });

  it('leaves words to the customer when they used them first', () => {
    const own = `${materials}\nОписание: уникальный человек`;
    const d = draft({ lead: 'Друзья называют её уникальной.' });
    expect(checkStyle(d, own).map((x) => x.problem)).toEqual([]);
  });
});
