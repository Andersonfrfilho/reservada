// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { isValidCpf } from './cpf';
import { isCompletePhone } from './phoneMask';
import { todayIso } from './format';

export type ReservationFormValues = {
  readonly kind: 'lodging' | 'event';
  readonly packageId: string;
  readonly guestName: string;
  readonly guestPhone: string;
  readonly guestEmail: string;
  readonly guestCpf: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly guests: string;
  readonly notes: string;
  readonly acceptsPrivacy: boolean;
};

export type FieldErrors = { readonly [Key in keyof ReservationFormValues]?: string | undefined };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateReservation(params: { readonly values: ReservationFormValues; readonly isCpfRequired: boolean }): FieldErrors {
  const { values } = params;
  const errors: { -readonly [Key in keyof ReservationFormValues]?: string } = {};
  const today = todayIso();
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe seu nome.';
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.guestEmail.trim() !== '' && !EMAIL_PATTERN.test(values.guestEmail.trim())) errors.guestEmail = 'Informe um e-mail válido.';
  if (params.isCpfRequired && !isValidCpf(values.guestCpf)) errors.guestCpf = 'Informe um CPF válido.';
  if (values.checkIn === '') errors.checkIn = 'Escolha a data.';
  else if (values.checkIn < today) errors.checkIn = 'A data não pode estar no passado.';
  if (values.checkOut !== '' && values.checkOut < values.checkIn) {
    errors.checkOut = 'A saída deve ser igual ou depois da entrada.';
  }
  if (values.kind === 'lodging' && values.checkOut === '') errors.checkOut = 'Escolha a data de saída.';
  const guestCount = Number(values.guests);
  if (!Number.isInteger(guestCount) || guestCount < 1) errors.guests = 'Informe ao menos 1 pessoa.';
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = 'É preciso aceitar para enviar o pedido.';
  return errors;
}
