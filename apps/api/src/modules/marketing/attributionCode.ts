// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ATTRIBUTION_CODE_ALPHABET, ATTRIBUTION_CODE_LENGTH } from './marketing.constant';

const ALPHABET_SIZE = ATTRIBUTION_CODE_ALPHABET.length;
// Bytes at or above this would make the first letters likelier; they are dropped.
const UNBIASED_LIMIT = 256 - (256 % ALPHABET_SIZE);
const CODE_IN_TEXT = /[(（]\s*(?:c[oó]d\.?|code|代码)\s*([A-Za-z0-9]{6})\s*[)）]/iu;

export function generateAttributionCode(randomBytes: (length: number) => Uint8Array = (length) => crypto.getRandomValues(new Uint8Array(length))): string {
  let code = '';
  while (code.length < ATTRIBUTION_CODE_LENGTH) {
    for (const byte of randomBytes(ATTRIBUTION_CODE_LENGTH * 2)) {
      if (byte >= UNBIASED_LIMIT || code.length === ATTRIBUTION_CODE_LENGTH) continue;
      code += ATTRIBUTION_CODE_ALPHABET.charAt(byte % ALPHABET_SIZE);
    }
  }
  return code;
}

export function normalizeAttributionCode(raw: string): string | undefined {
  const code = raw.trim().toUpperCase();
  if (code.length !== ATTRIBUTION_CODE_LENGTH) return undefined;
  return [...code].every((letter) => ATTRIBUTION_CODE_ALPHABET.includes(letter)) ? code : undefined;
}

// The greeting the site prefilled ends with "(cód. AB12CD)" in the visitor's language; the customer may have edited the rest of the text.
export function extractAttributionCode(text: string): string | undefined {
  const match = CODE_IN_TEXT.exec(text);
  return match?.[1] === undefined ? undefined : normalizeAttributionCode(match[1]);
}
