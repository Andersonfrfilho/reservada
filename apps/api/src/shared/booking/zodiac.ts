// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Staff-only. The sign is computed from the birth date (tropical dates) and never leaves the panel.
import { birthdayOf } from './birthday';

export const ZODIAC_SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'] as const;
export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

export const ZODIAC_LABEL: Readonly<Record<ZodiacSign, string>> = {
  aries: 'Áries', taurus: 'Touro', gemini: 'Gêmeos', cancer: 'Câncer', leo: 'Leão', virgo: 'Virgem',
  libra: 'Libra', scorpio: 'Escorpião', sagittarius: 'Sagitário', capricorn: 'Capricórnio', aquarius: 'Aquário', pisces: 'Peixes',
};

// First day of each sign, in calendar order; before 01-20 the year is still in Capricorn.
const SIGN_STARTS: readonly (readonly [string, ZodiacSign])[] = [
  ['01-20', 'aquarius'], ['02-19', 'pisces'], ['03-21', 'aries'], ['04-20', 'taurus'], ['05-21', 'gemini'], ['06-21', 'cancer'],
  ['07-23', 'leo'], ['08-23', 'virgo'], ['09-23', 'libra'], ['10-23', 'scorpio'], ['11-22', 'sagittarius'], ['12-22', 'capricorn'],
];

export function zodiacSignOf(birthDate: string | null | undefined): ZodiacSign | undefined {
  const birthday = birthdayOf(birthDate);
  if (birthday === undefined) return undefined;
  let sign: ZodiacSign = 'capricorn';
  for (const [start, candidate] of SIGN_STARTS) {
    if (birthday >= start) sign = candidate;
  }
  return sign;
}

export const MAXIMUM_SUGGESTION_LENGTH = 200;

export type ZodiacSuggestions = Readonly<Record<ZodiacSign, string>>;

// Light and tasteful: a small gesture the team may adapt (editable per company).
export const DEFAULT_ZODIAC_SUGGESTIONS: ZodiacSuggestions = {
  aries: 'Um cartão escrito à mão com uma frase de coragem e uma fruta fresca no quarto.',
  taurus: 'Um chocolate fino ou uma taça de vinho acompanhando o jantar, sem pressa.',
  gemini: 'Um bilhete divertido e um jogo de cartas para a noite.',
  cancer: 'Uma lembrança caseira, como um bolinho feito na casa, servido com carinho.',
  leo: 'Um brinde de boas-vindas com direito a um parabéns da equipe e uma flor.',
  virgo: 'Um detalhe organizado e delicado: chá selecionado e um bilhete caprichado.',
  libra: 'Flores no quarto e uma sobremesa para dividir.',
  scorpio: 'Uma sobremesa de chocolate intenso e uma luz mais aconchegante na mesa.',
  sagittarius: 'Uma dica de passeio ou trilha da região junto com um cartão-postal.',
  capricorn: 'Um café da manhã especial com um bolinho e uma vela, sem alarde.',
  aquarius: 'Uma lembrança diferente e original, como uma planta pequena ou uma bebida artesanal da casa.',
  pisces: 'Um chá relaxante e uma vela perfumada no quarto, para uma noite tranquila.',
};
