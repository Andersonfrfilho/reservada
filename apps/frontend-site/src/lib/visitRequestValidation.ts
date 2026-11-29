// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { VisitOccasion } from '../api/types';
import { isCompletePhone } from './phoneMask';

export const VISIT_OCCASION_OPTIONS: readonly { readonly id: VisitOccasion; readonly label: string }[] = [
  { id: 'wedding', label: 'Casamento' },
  { id: 'birthday', label: 'Aniversário' },
  { id: 'party', label: 'Festa' },
  { id: 'corporate', label: 'Confraternização' },
  { id: 'other', label: 'Outro' },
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
  if (values.guestName.trim().length < 2) errors.guestName = 'Informe seu nome.';
  if (!isCompletePhone(values.guestPhone)) errors.guestPhone = 'Informe o telefone com DDD.';
  if (values.eventDate === '') errors.eventDate = 'Escolha a data que você imagina.';
  else if (values.eventDate < today) errors.eventDate = 'A data não pode estar no passado.';
  else if (params.blockedDays.has(values.eventDate)) errors.eventDate = 'Essa data já está ocupada. Escolha outra.';
  if (!(Number(values.guests) >= 1)) errors.guests = 'Informe quantas pessoas.';
  if (values.occasionKind === 'other' && values.occasionNote.trim() === '') errors.occasionNote = 'Conte qual é a ocasião.';
  if (values.visitDate !== '' && values.visitDate < today) errors.visitDate = 'A visita precisa ser de hoje em diante.';
  if (!values.acceptsPrivacy) errors.acceptsPrivacy = 'É preciso aceitar o uso dos dados para enviar o pedido.';
  return errors;
}
