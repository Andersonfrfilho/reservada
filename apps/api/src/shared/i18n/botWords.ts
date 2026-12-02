// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { weekdayOf, WEEKDAY_NAMES } from '@/shared/time/dates';

import { DEFAULT_SITE_LOCALE, type SiteLocale } from './siteLocales';

export type CountedNoun = 'night' | 'person' | 'adult' | 'child' | 'day' | 'change' | 'option';

// [one, many] per language; Chinese has no plural, so both are the same measure word.
const COUNTED_WORDS: Readonly<Record<SiteLocale, Readonly<Record<CountedNoun, readonly [string, string]>>>> = {
  'pt-BR': {
    night: ['noite', 'noites'], person: ['pessoa', 'pessoas'], adult: ['adulto', 'adultos'], child: ['criança', 'crianças'],
    day: ['dia', 'dias'], change: ['troca', 'trocas'], option: ['opção', 'opções'],
  },
  en: {
    night: ['night', 'nights'], person: ['person', 'people'], adult: ['adult', 'adults'], child: ['child', 'children'],
    day: ['day', 'days'], change: ['change', 'changes'], option: ['option', 'options'],
  },
  es: {
    night: ['noche', 'noches'], person: ['persona', 'personas'], adult: ['adulto', 'adultos'], child: ['niño', 'niños'],
    day: ['día', 'días'], change: ['cambio', 'cambios'], option: ['opción', 'opciones'],
  },
  'zh-CN': {
    night: ['晚', '晚'], person: ['位', '位'], adult: ['位成人', '位成人'], child: ['位儿童', '位儿童'],
    day: ['天', '天'], change: ['次', '次'], option: ['个选项', '个选项'],
  },
};

export function countedWord(params: { readonly locale: SiteLocale; readonly noun: CountedNoun; readonly count: number }): string {
  const [one, many] = COUNTED_WORDS[params.locale][params.noun];
  return params.count === 1 ? one : many;
}

// "2 nights", "1 pessoa", "3位".
export function countedPhrase(params: { readonly locale: SiteLocale; readonly noun: CountedNoun; readonly count: number }): string {
  const word = countedWord(params);
  return params.locale === 'zh-CN' ? `${params.count}${word}` : `${params.count} ${word}`;
}

export const MORE_THAN_PREFIX: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'Mais de', en: 'More than', es: 'Más de', 'zh-CN': '超过' };
export const RANGE_WORD: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'a', en: 'to', es: 'a', 'zh-CN': '至' };

// "sexta-feira" in Portuguese (the source), the language's own name for the day otherwise.
export function weekdayName(params: { readonly isoDate: string; readonly locale: SiteLocale; readonly style?: 'long' | 'short' }): string {
  const day = weekdayOf(params.isoDate);
  if (params.locale === DEFAULT_SITE_LOCALE) {
    const name = WEEKDAY_NAMES[day] ?? '';
    return params.style === 'short' || day === 6 || day === 0 ? name : `${name}-feira`;
  }
  const date = new Date(`${params.isoDate}T12:00:00Z`);
  return new Intl.DateTimeFormat(params.locale, { weekday: params.style ?? 'long', timeZone: 'UTC' }).format(date);
}

// "o bebê" / "os 2 bebês": the babies the crib question is about.
export function describeBabies(params: { readonly locale: SiteLocale; readonly count: number }): string {
  const { count } = params;
  const single: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'o bebê', en: 'the baby', es: 'el bebé', 'zh-CN': '宝宝' };
  const plural: Readonly<Record<SiteLocale, string>> = { 'pt-BR': `os ${count} bebês`, en: `the ${count} babies`, es: `los ${count} bebés`, 'zh-CN': `${count}位宝宝` };
  return count === 1 ? single[params.locale] : plural[params.locale];
}
