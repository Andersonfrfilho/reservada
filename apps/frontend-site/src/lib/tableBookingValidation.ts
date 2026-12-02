// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { isValidCpf } from './cpf';
import { todayIso } from './format';
import { isCompletePhone } from './phoneMask';

export type TableBookingValues = {
  readonly date: string;
  readonly time: string;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string;
  readonly guestCpf: string;
  readonly notes: string;
  readonly acceptsPrivacy: boolean;
};

export type TableBookingErrors = { readonly [Key in keyof TableBookingValues]?: string | undefined };

export const MAXIMUM_TABLE_PEOPLE = 50;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateTableBooking(params: { readonly values: TableBookingValues; readonly isCpfRequired: boolean }): TableBookingErrors {
  const { values } = params;
  const errors: { -readonly [Key in keyof TableBookingValues]?: string } = {};
  if (values.date === '') errors.date = t('forms.validation.chooseDay');
  else if (values.date < todayIso()) errors.date = t('forms.validation.pastDate');
  if (values.time === '') errors.time = t('forms.validation.chooseTime');
  if (values.guestName.trim().length < 2) errors.guestName = t('common.validation.name');
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = t('common.validation.phone');
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = t('common.validation.email');
  if (params.isCpfRequired && !isValidCpf(values.guestCpf)) errors.guestCpf = t('common.validation.cpf');
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = t('forms.validation.acceptToSend');
  return errors;
}
