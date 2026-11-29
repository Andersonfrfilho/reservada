// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Gender } from './welcomeOptions';

// One person the logged guest brought before. No document, phone or free notes: only what the quick fill needs.
export type CompanionHistoryEntry = {
  readonly name: string;
  readonly ageGroup: 'adult' | 'child';
  readonly birthDate?: string;
  readonly gender?: Gender;
  readonly dietaryRestriction?: string;
};

export const MAXIMUM_COMPANION_HISTORY = 30;

// "  JOÃO  da Silva " and "joao da silva" are the same person.
export function normalizeHistoryName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Newest first in, newest kept out: a person who came on several stays shows once, with the latest details.
export function dedupeCompanionHistory(params: { readonly entries: readonly CompanionHistoryEntry[]; readonly limit?: number }): CompanionHistoryEntry[] {
  const seen = new Set<string>();
  const unique: CompanionHistoryEntry[] = [];
  for (const entry of params.entries) {
    const key = normalizeHistoryName(entry.name);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
    if (unique.length >= (params.limit ?? MAXIMUM_COMPANION_HISTORY)) break;
  }
  return unique;
}
