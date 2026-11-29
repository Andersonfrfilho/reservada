// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { parseIsoDate } from './birthday';
import { translateBookingPortuguese, type BookingTranslate } from './bookingText';
import { GENDERS, MAXIMUM_LOVES_NOTE, MAXIMUM_OCCASION_NOTE, OCCASION_KIND, OCCASION_KINDS, OCCASION_KINDS_WITHOUT_NOTE, type Gender, type OccasionKind } from './welcomeOptions';

// The optional welcome-surprise answers of a form; '' = not informed.
export type WelcomeDraft = {
  readonly bookerGender: Gender | '';
  // 'YYYY-MM-DD'; '' = not informed.
  readonly bookerBirthDate: string;
  readonly occasionKind: OccasionKind | '';
  readonly occasionNote: string;
  readonly occasionDate: string;
  readonly lovesNote: string;
  // Ids of the optional extras ("Opcionais") picked; the server checks that each one applies.
  readonly addonIds: readonly string[];
};

export type WelcomeErrors = { readonly bookerBirthDate?: string; readonly occasionNote?: string; readonly occasionDate?: string; readonly lovesNote?: string };

export const EMPTY_WELCOME: WelcomeDraft = { bookerGender: '', bookerBirthDate: '', occasionKind: '', occasionNote: '', occasionDate: '', lovesNote: '', addonIds: [] };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isGenderValue(value: string): value is Gender {
  return GENDERS.includes(value as Gender);
}

export function isOccasionValue(value: string): value is OccasionKind {
  return OCCASION_KINDS.includes(value as OccasionKind);
}

export function validateWelcome(welcome: WelcomeDraft, translate: BookingTranslate = translateBookingPortuguese): WelcomeErrors {
  const errors: { -readonly [Key in keyof WelcomeErrors]: string } = {};
  if (welcome.bookerBirthDate !== '' && parseIsoDate(welcome.bookerBirthDate) === undefined) errors.bookerBirthDate = translate('stay.form.welcomeBirthDateInvalid');
  if (welcome.occasionKind === OCCASION_KIND.OTHER && welcome.occasionNote.trim() === '') errors.occasionNote = translate('stay.form.welcomeOccasionRequired');
  if (welcome.occasionNote.trim().length > MAXIMUM_OCCASION_NOTE) errors.occasionNote = translate('stay.form.welcomeNoteTooLong', { maximum: MAXIMUM_OCCASION_NOTE });
  if (welcome.occasionDate !== '' && !ISO_DATE.test(welcome.occasionDate)) errors.occasionDate = translate('stay.form.welcomeDateInvalid');
  if (welcome.lovesNote.trim().length > MAXIMUM_LOVES_NOTE) errors.lovesNote = translate('stay.form.welcomeNoteTooLong', { maximum: MAXIMUM_LOVES_NOTE });
  return errors;
}

export type WelcomeBody = {
  readonly bookerGender: Gender | null;
  readonly bookerBirthDate: string | null;
  readonly occasionKind: OccasionKind | null;
  readonly occasionNote: string | null;
  readonly occasionDate: string | null;
  readonly lovesNote: string | null;
  // Ids of the optional extras ("Opcionais") picked; the server checks that each one applies.
  readonly addonIds: readonly string[];
};

// Empty = null (not informed); note and date of nothing are dropped.
export function toWelcomeBody(welcome: WelcomeDraft): WelcomeBody {
  const kind = welcome.occasionKind === '' ? null : welcome.occasionKind;
  return {
    bookerGender: welcome.bookerGender === '' ? null : welcome.bookerGender,
    bookerBirthDate: welcome.bookerBirthDate === '' ? null : welcome.bookerBirthDate,
    occasionKind: kind,
    occasionNote: kind === null || OCCASION_KINDS_WITHOUT_NOTE.includes(kind) || welcome.occasionNote.trim() === '' ? null : welcome.occasionNote.trim(),
    occasionDate: kind === null || welcome.occasionDate === '' ? null : welcome.occasionDate,
    lovesNote: welcome.lovesNote.trim() === '' ? null : welcome.lovesNote.trim(),
    addonIds: welcome.addonIds,
  };
}

export function welcomeFromBody(body: Partial<WelcomeBody> | undefined): WelcomeDraft {
  return {
    bookerGender: body?.bookerGender ?? '', bookerBirthDate: body?.bookerBirthDate ?? '', occasionKind: body?.occasionKind ?? '', occasionNote: body?.occasionNote ?? '',
    occasionDate: body?.occasionDate ?? '', lovesNote: body?.lovesNote ?? '', addonIds: body?.addonIds ?? [],
  };
}
