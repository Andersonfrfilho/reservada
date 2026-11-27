// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BRAZILIAN_DOCUMENT_KIND, detectBrazilianDocumentKind, isValidBrazilianDocument } from './brazilianDocuments';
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
  readonly isCompany: boolean;
  readonly cnpj: string;
  readonly legalName: string;
  // Occupancy profile of a package priced by profile (spec 006); empty when the package has none.
  readonly priceOptionKey: string;
  // Coupon of the open campaign; empty when none.
  readonly couponCode: string;
};

export type FieldErrors = { readonly [Key in keyof ReservationFormValues]?: string | undefined };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// `isLegalNameRequired`: the CNPJ lookup is down, so the booker types the company's legal name.
export function validateReservation(params: { readonly values: ReservationFormValues; readonly isCpfRequired: boolean; readonly isLegalNameRequired: boolean }): FieldErrors {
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
  if (values.isCompany) {
    if (detectBrazilianDocumentKind(values.cnpj) !== BRAZILIAN_DOCUMENT_KIND.CNPJ || !isValidBrazilianDocument(values.cnpj)) errors.cnpj = 'Informe um CNPJ válido.';
    else if (params.isLegalNameRequired && values.legalName.trim().length < 2) errors.legalName = 'Informe a razão social da empresa.';
  }
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = 'É preciso aceitar para enviar o pedido.';
  return errors;
}
