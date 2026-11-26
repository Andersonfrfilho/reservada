// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ConversationContextEntry, ConversationSummary } from '@adatechnology/conversations-ui';

import { formatCents, formatIsoDate } from '@/lib/format';

type Context = Readonly<Record<string, unknown>>;
export type OrderLine = { readonly name: string; readonly priceCents: number; readonly quantity: number };
type Field = readonly [key: string, label: string, value: string | undefined];

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const KIND_LABEL: Readonly<Record<string, string>> = { lodging: 'Hospedagem', event: 'Evento' };

const text = (context: Context, key: string): string | undefined => {
  const value = context[key];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
};

function weekdayDate(isoDate: string | undefined): string | undefined {
  if (!isoDate) return undefined;
  const weekday = WEEKDAYS[new Date(`${isoDate.slice(0, 10)}T12:00:00`).getDay()];
  return `${weekday} ${formatIsoDate(isoDate)}`;
}

export function orderLines(context: Context): OrderLine[] {
  const value = context['orderItems'];
  return Array.isArray(value) ? (value as OrderLine[]) : [];
}

function reservationFields(context: Context): Field[] {
  const isEvent = context['reservationKind'] === 'event';
  const code = ['reservationCode', 'Código', text(context, 'reservationCode')] as const;
  if (isEvent) {
    return [
      ['reservationKind', 'Tipo', KIND_LABEL['event']], ['checkIn', 'Data', weekdayDate(text(context, 'checkIn'))],
      ['guests', 'Convidados', text(context, 'guests')], ['packageName', 'Pacote', text(context, 'packageName')], code,
    ];
  }
  return [
    ['reservationKind', 'Tipo', KIND_LABEL['lodging']], ['packageName', 'Pacote', text(context, 'packageName')],
    ['checkIn', 'Entrada', weekdayDate(text(context, 'checkIn'))], ['checkOut', 'Saída', weekdayDate(text(context, 'checkOut'))],
    ['guests', 'Pessoas', text(context, 'guests')], ['guestName', 'Nome', text(context, 'guestName')],
    ['notes', 'Observação', text(context, 'notes')], code,
  ];
}

function orderFields(context: Context): Field[] {
  const lines = orderLines(context);
  const total = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  return [
    ['orderDate', 'Dia', weekdayDate(text(context, 'orderDate'))], ['orderTime', 'Horário', text(context, 'orderTime')],
    ['people', 'Pessoas', text(context, 'people')],
    ['orderItems', 'Itens', lines.length > 0 ? lines.map((line) => `${line.quantity}x ${line.name}`).join(', ') : undefined],
    ['orderTotal', 'Total', lines.length > 0 ? formatCents(total) : undefined], ['orderCode', 'Código', text(context, 'orderCode')],
  ];
}

function pathFields(context: Context): Field[] {
  if (text(context, 'reservationKind') || text(context, 'checkIn') || text(context, 'reservationCode')) return reservationFields(context);
  if (text(context, 'orderDate') || orderLines(context).length > 0 || text(context, 'orderCode')) return orderFields(context);
  return [];
}

function handoffReason(params: { readonly conversation: ConversationSummary; readonly context: Context }): string | undefined {
  const withinHours = params.context['handoffWithinBusinessHours'];
  if (!params.conversation.waitingHuman && withinHours === undefined) return undefined;
  if (withinHours === false) return 'Pediu a equipe fora do horário';
  return 'Pediu para falar com a equipe';
}

// Every field of the current path is listed, so what the bot still has to ask shows as not collected.
export type SummaryField = { readonly key: string; readonly label: string; readonly value: string };

export function toSummaryEntries(params: {
  readonly conversation: ConversationSummary;
  readonly context: Context | undefined;
  readonly onSelect?: (field: SummaryField) => void;
}): ConversationContextEntry[] {
  const context = params.context ?? {};
  const fields = pathFields(context);
  const reason = handoffReason({ conversation: params.conversation, context });
  const all: Field[] = reason ? [...fields, ['handoffReason', 'Motivo do atendimento', reason]] : fields;
  const { onSelect } = params;
  return all.map(([key, label, value]) => ({
    key, label, value, status: value ? 'completed' : 'pending',
    ...(value && onSelect ? { onSelect: () => onSelect({ key, label, value }) } : {}),
  }));
}
