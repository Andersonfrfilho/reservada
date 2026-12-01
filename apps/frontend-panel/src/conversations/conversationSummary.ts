// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ConversationContextEntry, ConversationSummary } from '@adatechnology/conversations-ui';

import { formatCents } from '@/lib/format';

import { orderTotalCents } from '../../../api/src/shared/booking/menuSides';

type Context = Readonly<Record<string, unknown>>;
export type OrderLine = { readonly name: string; readonly priceCents: number; readonly quantity: number; readonly includedSides?: number; readonly isSoldWithDish?: boolean };

// Sides the dishes include cost nothing, extras keep their price (the rule the order is stored with).
export function orderLinesTotal(lines: readonly OrderLine[]): number {
  return orderTotalCents(lines.map((line) => ({ quantity: line.quantity, unitPriceCents: line.priceCents, includedSides: line.includedSides ?? 0, isSoldWithDish: line.isSoldWithDish ?? false })));
}
type Field = readonly [key: string, label: string, value: string | undefined];

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const KIND_LABEL: Readonly<Record<string, string>> = { lodging: 'Hospedagem', event: 'Evento' };
const OCCASION_LABEL: Readonly<Record<string, string>> = {
  birthday: 'Aniversário', proposal: 'Pedido de casamento', honeymoon: 'Lua de mel / casamento', celebration: 'Comemoração', other: 'Outro',
};
const PET_LABEL: Readonly<Record<string, string>> = { yes: 'Sim', no: 'Não' };

const text = (context: Context, key: string): string | undefined => {
  const value = context[key];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
};

const count = (context: Context, key: string): number | undefined => {
  const value = context[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
};

function weekdayDate(isoDate: string | undefined): string | undefined {
  if (!isoDate) return undefined;
  const [, month, day] = isoDate.slice(0, 10).split('-');
  const weekday = WEEKDAYS[new Date(`${isoDate.slice(0, 10)}T12:00:00`).getDay()];
  return `${weekday} ${day}/${month}`;
}

export function orderLines(context: Context): OrderLine[] {
  const value = context['orderItems'];
  return Array.isArray(value) ? (value as OrderLine[]) : [];
}

function plural(params: { readonly amount: number; readonly one: string; readonly many: string }): string {
  return `${params.amount} ${params.amount === 1 ? params.one : params.many}`;
}

function agesText(context: Context): string | undefined {
  const ages = Array.isArray(context['childrenAges']) ? (context['childrenAges'] as unknown[]).filter((age): age is number => typeof age === 'number') : [];
  if (ages.length === 0) return undefined;
  return `${ages.map((age) => (age === 0 ? '<1' : String(age))).join(', ')} ${ages.length === 1 && ages[0] === 1 ? 'ano' : 'anos'}`;
}

function childrenText(context: Context): string | undefined {
  const children = count(context, 'children');
  if (children === undefined) return undefined;
  if (children === 0) return 'Nenhuma';
  const ages = agesText(context);
  return ages ? `${plural({ amount: children, one: 'criança', many: 'crianças' })} (${ages})` : plural({ amount: children, one: 'criança', many: 'crianças' });
}

function partyFields(context: Context): Field[] {
  const adults = count(context, 'adults');
  const guests = count(context, 'guests');
  return [
    ['adults', 'Adultos', adults === undefined ? undefined : String(adults)], ['children', 'Crianças', childrenText(context)],
    ...(adults === undefined ? [['guests', 'Pessoas', guests === undefined ? undefined : String(guests)] as const] : []),
  ];
}

function occasionText(context: Context): string | undefined {
  const kind = text(context, 'occasionKind');
  if (!kind) return undefined;
  const note = text(context, 'occasionNote');
  const label = OCCASION_LABEL[kind] ?? 'Outro';
  return note ? `${label} (${note})` : label;
}

function reservationFields(context: Context): Field[] {
  const isEvent = context['reservationKind'] === 'event';
  const kind = text(context, 'reservationKind');
  const pet = text(context, 'hasPet');
  return [
    ['reservationKind', 'Tipo', kind ? KIND_LABEL[kind] : undefined], ['packageName', 'Pacote', text(context, 'packageName')],
    ...(isEvent ? [['checkIn', 'Data', weekdayDate(text(context, 'checkIn'))] as const]
      : [['checkIn', 'Entrada', weekdayDate(text(context, 'checkIn'))] as const, ['checkOut', 'Saída', weekdayDate(text(context, 'checkOut'))] as const]),
    ...partyFields(context),
    ['hasPet', 'Pet', pet ? PET_LABEL[pet] : undefined], ['couponCode', 'Cupom', text(context, 'couponCode')], ['occasion', 'Ocasião', occasionText(context)],
    ['guestName', 'Nome', text(context, 'guestName')], ['notes', 'Observação', text(context, 'notes')], ['reservationCode', 'Código', text(context, 'reservationCode')],
  ];
}

function orderFields(context: Context): Field[] {
  const lines = orderLines(context);
  const total = orderLinesTotal(lines);
  return [
    ['orderDate', 'Dia', weekdayDate(text(context, 'orderDate'))], ['orderTime', 'Horário', text(context, 'orderTime')],
    ['people', 'Pessoas', text(context, 'people')],
    ['orderItems', 'Itens', lines.length > 0 ? lines.map((line) => `${line.quantity}x ${line.name}`).join(', ') : undefined],
    ['orderTotal', 'Total', lines.length > 0 ? formatCents(total) : undefined], ['orderCode', 'Código', text(context, 'orderCode')],
  ];
}

function tableFields(context: Context): Field[] {
  return [
    ['tableKind', 'Tipo', 'Mesa no restaurante'], ['tableDate', 'Dia', weekdayDate(text(context, 'tableDate'))], ['tableTime', 'Horário', text(context, 'tableTime')],
    ['tablePeople', 'Pessoas', text(context, 'tablePeople')],
  ];
}

const RESERVATION_SIGNS = ['reservationKind', 'checkIn', 'checkOut', 'packageName', 'adults', 'reservationCode'] as const;

function pathFields(context: Context): Field[] {
  if (RESERVATION_SIGNS.some((key) => context[key] !== undefined && context[key] !== null)) return reservationFields(context);
  if (text(context, 'orderDate') || orderLines(context).length > 0 || text(context, 'orderCode')) return orderFields(context);
  if (text(context, 'tableDate') || text(context, 'tableTime')) return tableFields(context);
  return [];
}

function handoffReason(params: { readonly conversation: ConversationSummary; readonly context: Context }): string | undefined {
  const withinHours = params.context['handoffWithinBusinessHours'];
  if (!params.conversation.waitingHuman && withinHours === undefined) return undefined;
  if (withinHours === false) return 'Pediu a equipe fora do horário';
  return 'Pediu para falar com a equipe';
}

// Only what the robot already collected is listed, each item with its label; nothing internal and no bare number.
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
  return all.flatMap(([key, label, value]) => (value === undefined ? [] : [{
    key, label, value, status: 'completed' as const,
    ...(onSelect ? { onSelect: () => onSelect({ key, label, value }) } : {}),
  }]));
}
