// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ValidationError } from '@/shared/errors/AppError';

import { birthDateProblem } from './birthday';
import { GENDERS, MAXIMUM_LOVES_NOTE, MAXIMUM_OCCASION_NOTE, OCCASION_KIND, OCCASION_KINDS, OCCASION_LABEL, type Gender, type OccasionKind } from './welcomeOptions';

export { GENDER, GENDERS, OCCASION_KIND, OCCASION_KINDS, OCCASION_LABEL, MAXIMUM_OCCASION_NOTE, MAXIMUM_LOVES_NOTE, type Gender, type OccasionKind } from './welcomeOptions';

export type WelcomeInput = {
  readonly occasionKind?: string | null | undefined;
  readonly occasionNote?: string | null | undefined;
  readonly occasionDate?: string | null | undefined;
  readonly lovesNote?: string | null | undefined;
};

export type Welcome = {
  readonly occasionKind: OccasionKind | null;
  readonly occasionNote: string | null;
  readonly occasionDate: string | null;
  readonly lovesNote: string | null;
};

export const NO_WELCOME: Welcome = { occasionKind: null, occasionNote: null, occasionDate: null, lovesNote: null };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

// Full birth date ('YYYY-MM-DD'); empty = not informed. Refused: not a real date, in the future, older than 120 years.
export function resolveBirthDate(params: { readonly value: string | null | undefined; readonly field?: string; readonly today?: string }): string | null {
  const trimmed = clean(params.value);
  if (trimmed === null) return null;
  const problem = birthDateProblem({ birthDate: trimmed, today: params.today ?? new Date().toISOString().slice(0, 10) });
  if (problem) throw new ValidationError(problem, { field: params.field ?? 'bookerBirthDate' });
  return trimmed;
}

export function isOccasionKind(value: unknown): value is OccasionKind {
  return OCCASION_KINDS.includes(value as OccasionKind);
}

export function isGender(value: unknown): value is Gender {
  return GENDERS.includes(value as Gender);
}

// Everything is optional; a note or date without an occasion is refused, "other" needs the text.
export function resolveWelcome(input: WelcomeInput): Welcome {
  const kind = clean(input.occasionKind);
  const note = clean(input.occasionNote);
  const date = clean(input.occasionDate);
  const lovesNote = clean(input.lovesNote);
  if (lovesNote !== null && lovesNote.length > MAXIMUM_LOVES_NOTE) throw new ValidationError(`O que você ama: até ${MAXIMUM_LOVES_NOTE} caracteres`, { field: 'lovesNote' });
  if (kind === null) {
    if (note !== null || date !== null) throw new ValidationError('Escolha a ocasião', { field: 'occasionKind' });
    return { ...NO_WELCOME, lovesNote };
  }
  if (!isOccasionKind(kind)) throw new ValidationError('Ocasião inválida', { field: 'occasionKind' });
  if (note !== null && note.length > MAXIMUM_OCCASION_NOTE) throw new ValidationError(`Ocasião: até ${MAXIMUM_OCCASION_NOTE} caracteres`, { field: 'occasionNote' });
  if (kind === OCCASION_KIND.OTHER && note === null) throw new ValidationError('Conte qual é a ocasião', { field: 'occasionNote' });
  if (date !== null && !ISO_DATE.test(date)) throw new ValidationError('Data da ocasião inválida', { field: 'occasionDate' });
  return { occasionKind: kind, occasionNote: note, occasionDate: date, lovesNote };
}

// "Aniversário (Ana) · 12/12", "Lua de mel / casamento", "Outro: bodas de prata"
export function describeOccasion(welcome: Pick<Welcome, 'occasionKind' | 'occasionNote' | 'occasionDate'>): string | null {
  if (welcome.occasionKind === null) return null;
  const label = OCCASION_LABEL[welcome.occasionKind];
  if (welcome.occasionKind === OCCASION_KIND.OTHER) return `${label}: ${welcome.occasionNote ?? ''}`;
  const whose = welcome.occasionNote ? ` (${welcome.occasionNote})` : '';
  const [year, month, day] = (welcome.occasionDate ?? '').split('-');
  const date = year && month && day ? ` · ${day}/${month}` : '';
  return `${label}${whose}${date}`;
}
