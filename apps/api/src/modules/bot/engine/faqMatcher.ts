// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { normalizeText } from '@/shared/text/normalizeText';

import type { BotFaqEntry } from './engine.types';

const MINIMUM_SCORE = 1;

export function findFaqAnswer(params: { readonly text: string; readonly entries: readonly BotFaqEntry[] }): BotFaqEntry | undefined {
  const normalized = ` ${normalizeText(params.text)} `;
  let best: { entry: BotFaqEntry; score: number } | undefined;
  for (const entry of params.entries) {
    const score = scoreEntry({ normalized, entry });
    if (score >= MINIMUM_SCORE && (!best || score > best.score)) best = { entry, score };
  }
  return best?.entry;
}

function scoreEntry(params: { readonly normalized: string; readonly entry: BotFaqEntry }): number {
  let score = 0;
  for (const keyword of params.entry.keywords) {
    const normalizedKeyword = normalizeText(keyword);
    if (!normalizedKeyword) continue;
    if (params.normalized.includes(` ${normalizedKeyword} `)) score += normalizedKeyword.split(' ').length;
  }
  return score;
}
