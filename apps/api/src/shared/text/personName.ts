// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Mirrors @adatechnology/document-intake 0.2.0 (same names and signatures); replace by the package import once it is published.
export const PERSON_NAME_PARTICLES: ReadonlySet<string> = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

const LOCALE = 'pt-BR';
const WORD_SEPARATORS = /(['’-])/u;

function capitalize(word: string): string {
  const [first = '', ...rest] = [...word.toLocaleLowerCase(LOCALE)];
  return first.toLocaleUpperCase(LOCALE) + rest.join('');
}

function capitalizeWord(word: string): string {
  return word.split(WORD_SEPARATORS).map((part) => (WORD_SEPARATORS.test(part) ? part : capitalize(part))).join('');
}

// `JOSÉ  DA SILVA` -> `José da Silva`; particles stay lower-case except as the first word.
export function normalizePersonName(value: string): string {
  return value.trim().split(/\s+/u).filter(Boolean).map((word, index) => {
    const lower = word.toLocaleLowerCase(LOCALE);
    return index > 0 && PERSON_NAME_PARTICLES.has(lower) ? lower : capitalizeWord(word);
  }).join(' ');
}
