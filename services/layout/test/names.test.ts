import { describe, expect, it } from 'vitest';
import { about, heroName, isMany } from '../src/domain/names';

const cases = (n: ReturnType<typeof heroName>) => [n.gen, n.dat, n.acc, n.prep];

describe('heroName', () => {
  it('declines a man’s name on a consonant only when the hero is known to be a man', () => {
    expect(cases(heroName('Ерлан', 'he'))).toEqual(['Ерлана', 'Ерлану', 'Ерлана', 'Ерлане']);
    expect(cases(heroName('Ерлан', ''))).toEqual(['Ерлан', 'Ерлан', 'Ерлан', 'Ерлан']);
    expect(cases(heroName('Сергей', 'he'))).toEqual(['Сергея', 'Сергею', 'Сергея', 'Сергее']);
    expect(cases(heroName('Василий', 'he'))).toEqual(['Василия', 'Василию', 'Василия', 'Василии']);
    expect(cases(heroName('Игорь', 'he'))).toEqual(['Игоря', 'Игорю', 'Игоря', 'Игоре']);
    expect(cases(heroName('Павел', 'he'))).toEqual(['Павла', 'Павлу', 'Павла', 'Павле']);
  });

  it('keeps a woman’s name on a consonant (Kazakh names included) as written', () => {
    expect(cases(heroName('Айгерим', 'she'))).toEqual(['Айгерим', 'Айгерим', 'Айгерим', 'Айгерим']);
    expect(cases(heroName('Асель', 'she'))).toEqual(['Асель', 'Асель', 'Асель', 'Асель']);
  });

  it('declines names on -а, -я and -ия whatever the kind', () => {
    expect(cases(heroName('Дана', ''))).toEqual(['Даны', 'Дане', 'Дану', 'Дане']);
    expect(cases(heroName('Ольга', 'she'))).toEqual(['Ольги', 'Ольге', 'Ольгу', 'Ольге']);
    expect(cases(heroName('Даша', 'she'))).toEqual(['Даши', 'Даше', 'Дашу', 'Даше']);
    expect(cases(heroName('Никита', 'he'))).toEqual(['Никиты', 'Никите', 'Никиту', 'Никите']);
    expect(cases(heroName('Таня', ''))).toEqual(['Тани', 'Тане', 'Таню', 'Тане']);
    expect(cases(heroName('Илья', 'he'))).toEqual(['Ильи', 'Илье', 'Илью', 'Илье']);
    expect(cases(heroName('Мария', 'she'))).toEqual(['Марии', 'Марии', 'Марию', 'Марии']);
  });

  it('keeps several words, latin and indeclinable endings as written', () => {
    for (const name of ['Айгерим и Ерлан', 'Семья Ахметовых', 'Anna', 'Нурсулу', 'Мэри-Энн', 'Тимо']) {
      const n = heroName(name, 'he');
      expect(cases(n)).toEqual([name, name, name, name]);
    }
    expect(cases(heroName('Ерлан', 'pair'))).toEqual(['Ерлан', 'Ерлан', 'Ерлан', 'Ерлан']);
  });

  it('keeps capitals when the name is written in capitals', () => {
    expect(heroName('ЕРЛАН', 'he').gen).toBe('ЕРЛАНА');
  });

  it('prefers the AI’s declension, case by case, and the questionnaire’s kind', () => {
    const ai = { kind: 'pair' as const, genitive: 'Айгерим и Ерлана', dative: 'Айгерим и Ерлану', accusative: 'Айгерим и Ерлана', prepositional: 'Айгерим и Ерлане' };
    const n = heroName('Айгерим и Ерлан', '', ai);
    expect(cases(n)).toEqual(['Айгерим и Ерлана', 'Айгерим и Ерлану', 'Айгерим и Ерлана', 'Айгерим и Ерлане']);
    expect(n.kind).toBe('pair');
    expect(isMany(n)).toBe(true);
    // The customer's answer wins over the model's guess; an empty case falls back to the rule.
    const he = heroName('Ерлан', 'he', { kind: 'she', genitive: '', dative: 'Ерлану', accusative: '', prepositional: '' });
    expect(he.kind).toBe('he');
    expect(cases(he)).toEqual(['Ерлана', 'Ерлану', 'Ерлана', 'Ерлане']);
    // A "case" that is not the same name is ignored.
    expect(heroName('Ерлан', 'he', { genitive: 'героя' }).gen).toBe('Ерлана');
  });

  it('picks «об» only before a vowel sound', () => {
    expect(about(heroName('Айгерим', 'she'), true)).toBe('Об Айгерим');
    expect(about(heroName('Ерлан', 'he'))).toBe('о Ерлане');
    expect(about(heroName('Ерлан', ''))).toBe('о Ерлан');
    expect(about(heroName('Юлия', 'she'))).toBe('о Юлии');
    expect(about(heroName('Ольга', 'she'))).toBe('об Ольге');
    expect(about(heroName('Әсем', 'she'))).toBe('об Әсем');
  });
});
