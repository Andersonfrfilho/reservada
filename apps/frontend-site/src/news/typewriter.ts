// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
const BLOCK_DURATION_MILLISECONDS = 2200;
const MINIMUM_WORD_DELAY_MILLISECONDS = 18;
const MAXIMUM_WORD_DELAY_MILLISECONDS = 60;
// A reader who scrolls ahead leaves blocks waiting; the one typing hurries so the text keeps up with the eyes.
const CATCH_UP_FACTOR = 4;

type WordDelayParams = { readonly wordCount: number; readonly isCatchingUp: boolean };

// Short paragraphs type at a natural pace; long ones finish in about two seconds.
export function computeWordDelay(params: WordDelayParams): number {
  const evenDelay = BLOCK_DURATION_MILLISECONDS / Math.max(1, params.wordCount);
  const delay = Math.min(MAXIMUM_WORD_DELAY_MILLISECONDS, Math.max(MINIMUM_WORD_DELAY_MILLISECONDS, evenDelay));
  return params.isCatchingUp ? delay / CATCH_UP_FACTOR : delay;
}

// Words and the whitespace between them, in order; joining the parts gives the text back unchanged.
export function splitIntoWordParts(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? [];
}

export function isWhitespace(part: string): boolean {
  return /^\s+$/.test(part);
}
