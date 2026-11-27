// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Mirrors @adatechnology/document-intake 0.2.0 (same names and signatures); replace by the package import once it is published.
export const BRAZILIAN_DOCUMENT_KIND = { CPF: 'cpf', CNPJ: 'cnpj' } as const;
export type BrazilianDocumentKind = (typeof BRAZILIAN_DOCUMENT_KIND)[keyof typeof BRAZILIAN_DOCUMENT_KIND];

const CPF_LENGTH = 11;
const CNPJ_LENGTH = 14;
const CNPJ_BASE_LENGTH = 12;
const MASK_CHARACTERS = /[.\-/\s]/gu;
const NOT_ALPHANUMERIC = /[^0-9A-Z]/gu;
const DIGITS_ONLY = /^[0-9]+$/u;
const LETTER = /[A-Z]/u;
const MASK_PLACEHOLDER = '•';
const DEFAULT_VISIBLE_CHARACTERS = 4;
const CPF_GROUPS = [3, 3, 3, 2] as const;
const CPF_SEPARATORS = ['.', '.', '-'] as const;
const CNPJ_GROUPS = [2, 3, 3, 4, 2] as const;
const CNPJ_SEPARATORS = ['.', '.', '/', '-'] as const;

function hasSingleRepeatedCharacter(value: string): boolean {
  return new Set(value).size === 1;
}

function computeModulus11(digits: readonly number[], weights: readonly number[]): number {
  const sum = digits.reduce((total, digit, index) => total + digit * (weights[index] ?? 0), 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

function hasValidCpfDigits(normalized: string): boolean {
  if (hasSingleRepeatedCharacter(normalized)) return false;
  const numbers = [...normalized].map(Number);
  const first = computeModulus11(numbers.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = computeModulus11(numbers.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return numbers[9] === first && numbers[10] === second;
}

// Alphanumeric CNPJ (IN RFB 2229/2024): a character is worth its ASCII code minus 48; the last two stay numeric.
function hasValidCnpjDigits(normalized: string): boolean {
  if (hasSingleRepeatedCharacter(normalized)) return false;
  const values = [...normalized].map((character) => character.charCodeAt(0) - 48);
  const first = computeModulus11(values.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = computeModulus11(values.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return values[12] === first && values[13] === second;
}

// Never `replace(/\D/g, '')`: the letter of an alphanumeric CNPJ would vanish. Only the mask goes.
export function normalizeBrazilianDocument(value: string): string {
  return value.replace(MASK_CHARACTERS, '').toUpperCase();
}

export function detectBrazilianDocumentKind(value: string): BrazilianDocumentKind | undefined {
  const normalized = normalizeBrazilianDocument(value);
  if (normalized.length === CPF_LENGTH && DIGITS_ONLY.test(normalized)) return BRAZILIAN_DOCUMENT_KIND.CPF;
  if (normalized.length === CNPJ_LENGTH && /^[0-9A-Z]{12}[0-9]{2}$/u.test(normalized)) return BRAZILIAN_DOCUMENT_KIND.CNPJ;
  return undefined;
}

export function isValidBrazilianDocument(value: string): boolean {
  const kind = detectBrazilianDocumentKind(value);
  const normalized = normalizeBrazilianDocument(value);
  if (kind === BRAZILIAN_DOCUMENT_KIND.CPF) return hasValidCpfDigits(normalized);
  if (kind === BRAZILIAN_DOCUMENT_KIND.CNPJ) return hasValidCnpjDigits(normalized);
  return false;
}

function applyGroups(params: { readonly characters: string; readonly groups: readonly number[]; readonly separators: readonly string[] }): string {
  const { characters, groups, separators } = params;
  let position = 0;
  let result = '';
  for (const [index, size] of groups.entries()) {
    if (position >= characters.length) break;
    if (index > 0) result += separators[index - 1] ?? '';
    result += characters.slice(position, position + size);
    position += size;
  }
  return result;
}

// Anything that is not a complete CPF or CNPJ comes out as it came.
export function formatBrazilianDocument(value: string): string {
  const kind = detectBrazilianDocumentKind(value);
  const characters = normalizeBrazilianDocument(value);
  if (kind === BRAZILIAN_DOCUMENT_KIND.CPF) return applyGroups({ characters, groups: CPF_GROUPS, separators: CPF_SEPARATORS });
  if (kind === BRAZILIAN_DOCUMENT_KIND.CNPJ) return applyGroups({ characters, groups: CNPJ_GROUPS, separators: CNPJ_SEPARATORS });
  return value;
}

// Positions 13 and 14 of a CNPJ are always digits: a letter typed there is dropped.
function keepAllowedCharacters(typed: string): string {
  let kept = '';
  for (const character of typed.replace(MASK_CHARACTERS, '').toUpperCase().replace(NOT_ALPHANUMERIC, '')) {
    if (kept.length >= CNPJ_LENGTH) break;
    if (kept.length >= CNPJ_BASE_LENGTH && !DIGITS_ONLY.test(character)) continue;
    kept += character;
  }
  return kept;
}

// One field for CPF or CNPJ: CPF mask up to 11 digits, CNPJ mask from the 12th character or any letter.
export function maskBrazilianDocumentInput(typed: string): string {
  const characters = keepAllowedCharacters(typed);
  const isCnpj = characters.length > CPF_LENGTH || LETTER.test(characters);
  return applyGroups({ characters, groups: isCnpj ? CNPJ_GROUPS : CPF_GROUPS, separators: isCnpj ? CNPJ_SEPARATORS : CPF_SEPARATORS });
}

function isSeparator(character: string): boolean {
  return character === '.' || character === '-' || character === '/' || /\s/u.test(character);
}

// `•••.•••.•47-25`: keeps the punctuation and only the last characters (4 by default).
export function maskBrazilianDocumentForDisplay(value: string, options: { readonly visibleCharacters?: number } = {}): string {
  const visible = Math.max(0, options.visibleCharacters ?? DEFAULT_VISIBLE_CHARACTERS);
  const formatted = formatBrazilianDocument(value);
  const total = [...formatted].filter((character) => !isSeparator(character)).length;
  let seen = 0;
  return [...formatted].map((character) => {
    if (isSeparator(character)) return character;
    seen += 1;
    return seen > total - visible ? character : MASK_PLACEHOLDER;
  }).join('');
}
