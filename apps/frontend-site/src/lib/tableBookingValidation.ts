// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isValidCpf } from './cpf';
import { todayIso } from './format';
import { isCompletePhone } from './phoneMask';

export type TableBookingValues = {
  readonly date: string;
  readonly time: string;
  readonly people: number;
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
  if (values.date === '') errors.date = 'Escolha o dia.';
  else if (values.date < todayIso()) errors.date = 'A data não pode estar no passado.';
  if (values.time === '') errors.time = 'Escolha o horário.';
  if (values.people < 1 || values.people > MAXIMUM_TABLE_PEOPLE) errors.people = 'Informe quantas pessoas.';
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe seu nome.';
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = 'Informe um e-mail válido.';
  if (params.isCpfRequired && !isValidCpf(values.guestCpf)) errors.guestCpf = 'Informe um CPF válido.';
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = 'É preciso aceitar para enviar o pedido.';
  return errors;
}
