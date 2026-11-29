// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { VisitOccasion } from '../api/types';
import { t } from '../i18n/messages';
import { isCompletePhone } from './phoneMask';

// `label` is read when the menu draws, never at import time, so it already speaks the visitor's language.
export const VISIT_OCCASION_OPTIONS: readonly { readonly id: VisitOccasion; readonly label: string }[] = [
  { id: 'wedding', get label() { return t('forms.occasion.wedding'); } },
  { id: 'birthday', get label() { return t('forms.occasion.birthday'); } },
  { id: 'party', get label() { return t('forms.occasion.party'); } },
  { id: 'corporate', get label() { return t('forms.occasion.corporate'); } },
  { id: 'other', get label() { return t('forms.occasion.other'); } },
];

export type VisitFormValues = {
  readonly guestName: string;
  readonly guestPhone: string;
  readonly eventDate: string;
  readonly guests: string;
  readonly occasionKind: VisitOccasion;
  readonly occasionNote: string;
  readonly visitDate: string;
  readonly visitTime: string;
  readonly message: string;
  readonly acceptsPrivacy: boolean;
};

export type VisitFieldErrors = { readonly [Key in keyof VisitFormValues]?: string };

export function validateVisitRequest(params: { readonly values: VisitFormValues; readonly today: string; readonly blockedDays: ReadonlySet<string> }): VisitFieldErrors {
  const { values, today } = params;
  const errors: { -readonly [Key in keyof VisitFormValues]?: string } = {};
  if (values.guestName.trim().length < 2) errors.guestName = t('common.validation.name');
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = t('common.validation.phone');
  if (values.eventDate === '') errors.eventDate = t('forms.visit.eventDate');
  else if (values.eventDate < today) errors.eventDate = t('forms.validation.pastDate');
  else if (params.blockedDays.has(values.eventDate)) errors.eventDate = t('forms.visit.dateTaken');
  if (!(Number(values.guests) >= 1)) errors.guests = t('forms.visit.guests');
  if (values.occasionKind === 'other' && values.occasionNote.trim() === '') errors.occasionNote = t('forms.visit.occasionNote');
  if (values.visitDate !== '' && values.visitDate < today) errors.visitDate = t('forms.visit.visitDate');
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = t('forms.validation.acceptDataUse');
  return errors;
}
