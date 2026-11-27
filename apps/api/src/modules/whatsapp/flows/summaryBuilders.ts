// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { describeSchedule, type PriceEstimate } from '@/shared/booking/packageBookingRules';
import { formatMoney } from '@/shared/text/formatters';
import { WEEKDAY_NAMES, formatIsoDateBr, weekdayOf } from '@/shared/time/dates';
import { daysBetweenIso, type DateOccasion } from '@/shared/time/holidays';

import { describeParty } from '@/shared/booking/party';

import { CONTEXT_KEY, PARTY_CONTEXT, type PartyContext } from './botFlows.constant';
import { pluralize, readNumber, readText } from './flowContext';

// "2 adultos · 1 criança (6 anos)" from what the party questions collected; a context without them (older conversation) falls back to the total.
export function describePartyContext(params: { readonly context: FlowContext; readonly keys: PartyContext }): string {
  const { context, keys } = params;
  const total = readNumber(context, keys.total) ?? 0;
  const adults = readNumber(context, keys.adults) ?? total;
  const children = readNumber(context, keys.children) ?? 0;
  const ages = Array.isArray(context[keys.ages]) ? (context[keys.ages] as unknown[]).filter((age): age is number => typeof age === 'number') : [];
  const months = Array.isArray(context[keys.months]) ? (context[keys.months] as unknown[]).map((value) => (typeof value === 'number' ? value : null)) : [];
  return describeParty({ adults, children, childrenAges: ages, childrenMonths: months, cribsNeeded: readNumber(context, keys.cribs) ?? 0 });
}

type FlowContext = Readonly<Record<string, unknown>>;
export type Occasions = Readonly<Record<string, DateOccasion>>;

const PRICE_ON_REQUEST = 'Valor sob consulta';
const PER_NIGHT_NOTE = /noite|diária/i;
const FINAL_VALUE_NOTE = 'valor final confirmado pela equipe';
const INCLUDES_PREVIEW_LENGTH = 140;
const WEEKDAY_PATTERN = 'segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo';
const WINDOW_PATTERN = new RegExp(`(?:de\\s+)?(${WEEKDAY_PATTERN})(?:-feira)?\\s+(?:a|até|ate)\\s+(${WEEKDAY_PATTERN})`, 'i');
const WEEKDAY_BY_NAME: Readonly<Record<string, number>> = {
  domingo: 0, segunda: 1, terça: 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, sábado: 6, sabado: 6,
};

export function weekdayLabel(isoDate: string): string {
  const day = weekdayOf(isoDate);
  const name = WEEKDAY_NAMES[day] ?? '';
  return day === 6 || day === 0 ? name : `${name}-feira`;
}

export function describeSummaryDate(params: { readonly isoDate: string; readonly occasions: Occasions }): string {
  const occasion = params.occasions[params.isoDate];
  const marks = [occasion?.holiday ? `feriado de ${occasion.holiday}` : undefined, occasion?.commemorative].filter(Boolean);
  return [`${weekdayLabel(params.isoDate)}, ${formatIsoDateBr(params.isoDate)}`, ...marks].join(' · ');
}

// The package text may say "sexta a domingo": that is the window a longer stay goes past.
export function findPackageWindow(item: PackageView | undefined): { readonly from: number; readonly to: number; readonly fromName: string; readonly toName: string } | undefined {
  const match = item ? WINDOW_PATTERN.exec([item.priceNote, item.notes, item.includes, item.capacity].join('\n')) : undefined;
  const from = WEEKDAY_BY_NAME[(match?.[1] ?? '').toLowerCase()];
  const to = WEEKDAY_BY_NAME[(match?.[2] ?? '').toLowerCase()];
  if (!match || from === undefined || to === undefined) return undefined;
  return { from, to, fromName: (match[1] ?? '').toLowerCase(), toName: (match[2] ?? '').toLowerCase() };
}

export function exceedsPackageWindow(params: { readonly window: ReturnType<typeof findPackageWindow>; readonly nights: number }): boolean {
  if (!params.window) return false;
  const allowedNights = (params.window.to - params.window.from + 7) % 7;
  return params.nights > allowedNights;
}

function describePrice(item: PackageView | undefined, estimate: PriceEstimate | undefined): string[] {
  const finalNote = `_${FINAL_VALUE_NOTE[0]?.toUpperCase()}${FINAL_VALUE_NOTE.slice(1)}_`;
  if (estimate) return [`${estimate.optionLabel ? `${estimate.optionLabel}: ` : 'Estimativa: '}*${formatMoney(estimate.totalCents)}*`, finalNote];
  if (!item || item.priceCents === null) return [PRICE_ON_REQUEST];
  const label = PER_NIGHT_NOTE.test(item.priceNote) ? 'Diária a partir de' : 'A partir de';
  return [`${label} *${formatMoney(item.priceCents)}*`, `_${FINAL_VALUE_NOTE[0]?.toUpperCase()}${FINAL_VALUE_NOTE.slice(1)}_`];
}

function describeCapacity(capacity: string): string | undefined {
  const trimmed = capacity.trim();
  if (!trimmed) return undefined;
  return /^\d+/.test(trimmed) ? `👥 Até ${trimmed}` : `👥 ${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

function packageBlock(item: PackageView | undefined, fallbackName: string | undefined): string[] {
  if (!item) return ['*📦 Pacote*', fallbackName ?? 'A combinar'];
  const includes = item.includes.length > INCLUDES_PREVIEW_LENGTH ? `${item.includes.slice(0, INCLUDES_PREVIEW_LENGTH - 1)}…` : item.includes;
  const notes = item.notes.split('\n').map((line) => line.trim()).filter(Boolean).join(' · ');
  return ['*📦 Pacote*', item.name, ...(includes ? [includes] : []), ...(describeCapacity(item.capacity) ? [describeCapacity(item.capacity) as string] : []), ...(notes ? [`_${notes}_`] : [])];
}

const block = (lines: readonly string[]): string => lines.join('\n');

// Complete summary in blocks, sent before the confirm / fix / cancel buttons.
export function buildReservationSummaryText(params: {
  readonly context: FlowContext;
  readonly item: PackageView | undefined;
  readonly kind: PackageCategory;
  readonly occasions: Occasions;
  readonly address: string;
  readonly windowNote?: string;
  // Spec 006: the estimate from the package price rules, and the last day of an event of fixed length.
  readonly estimate?: PriceEstimate;
  readonly eventEnd?: string;
}): string {
  const { context, kind, occasions } = params;
  const checkIn = readText(context, CONTEXT_KEY.CHECK_IN);
  const checkOut = readText(context, CONTEXT_KEY.CHECK_OUT);
  const notes = readText(context, CONTEXT_KEY.NOTES);
  const nights = checkIn && checkOut ? daysBetweenIso({ from: checkIn, to: checkOut }) : 0;
  const schedule = params.item ? describeSchedule({ rules: params.item.details.booking, kind }) : '';
  const when = kind === 'event'
    ? [
      '*📅 Data*', ...(checkIn ? [describeSummaryDate({ isoDate: checkIn, occasions })] : []),
      ...(params.eventEnd ? [`Até: ${describeSummaryDate({ isoDate: params.eventEnd, occasions })}`] : []), ...(schedule ? [`🕒 ${schedule}`] : []),
    ]
    : [
      '*📅 Estadia*',
      ...(checkIn ? [`Entrada: ${describeSummaryDate({ isoDate: checkIn, occasions })}`] : []),
      ...(checkOut ? [`Saída: ${describeSummaryDate({ isoDate: checkOut, occasions })}`] : []),
      ...(nights > 0 ? [`${nights} ${pluralize({ count: nights, one: 'noite', many: 'noites' })}`] : []),
      ...(schedule ? [`🕒 ${schedule}`] : []),
      ...(params.windowNote ? [params.windowNote] : []),
    ];
  const who = [
    kind === 'event' ? '*🙋 Convidados*' : '*🙋 Hóspedes*',
    describePartyContext({ context, keys: PARTY_CONTEXT.RESERVATION }),
    ...(readText(context, CONTEXT_KEY.GUEST_NAME) ? [`Nome: ${readText(context, CONTEXT_KEY.GUEST_NAME)}`] : []),
    ...(notes ? [`Observação: ${notes}`] : []),
    ...(readText(context, CONTEXT_KEY.ADDON_LABEL) ? [`🎉 Opcional: ${readText(context, CONTEXT_KEY.ADDON_LABEL)} (a equipe confirma o valor)`] : []),
  ];
  const blocks = [
    packageBlock(params.item, readText(context, CONTEXT_KEY.PACKAGE_NAME)), when, who, ['*💰 Valor*', ...describePrice(params.item, params.estimate)],
    ...(params.address ? [['*📍 Local*', params.address]] : []),
  ];
  return ['*Resumo da reserva*', ...blocks.map(block)].join('\n\n');
}

export type OrderSummaryLine = { readonly name: string; readonly priceCents: number; readonly quantity: number };

export function buildOrderSummaryText(params: {
  readonly context: FlowContext;
  readonly lines: readonly OrderSummaryLine[];
  readonly occasions: Occasions;
  readonly address: string;
}): string {
  const { context } = params;
  const date = readText(context, CONTEXT_KEY.ORDER_DATE);
  const people = readNumber(context, CONTEXT_KEY.PEOPLE) ?? 0;
  const notes = readText(context, CONTEXT_KEY.NOTES);
  const name = readText(context, CONTEXT_KEY.ORDER_CUSTOMER_NAME);
  const total = params.lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const blocks = [
    ['*🍽️ Pedido*', ...params.lines.map((line) => `${line.quantity}x ${line.name}: ${formatMoney(line.priceCents * line.quantity)}`), `Total: *${formatMoney(total)}*`, '_Pago no local_'],
    ['*📅 Quando*', ...(date ? [describeSummaryDate({ isoDate: date, occasions: params.occasions })] : []), `Horário: ${readText(context, CONTEXT_KEY.ORDER_TIME) ?? ''}`, `${people} ${pluralize({ count: people, one: 'pessoa', many: 'pessoas' })}`],
    ['*🙋 Em nome de*', ...(name ? [name] : []), ...(notes ? [`Observação: ${notes}`] : [])],
    ...(params.address ? [['*📍 Local*', params.address]] : []),
  ];
  return ['*Resumo do pedido*', ...blocks.map(block)].join('\n\n');
}

export function buildTableSummaryText(params: { readonly context: FlowContext; readonly occasions: Occasions; readonly address: string }): string {
  const { context } = params;
  const date = readText(context, CONTEXT_KEY.TABLE_DATE);
  const name = readText(context, CONTEXT_KEY.GUEST_NAME);
  const blocks = [
    ['*🍽️ Mesa no restaurante*', ...(date ? [describeSummaryDate({ isoDate: date, occasions: params.occasions })] : []), `Horário: ${readText(context, CONTEXT_KEY.TABLE_TIME) ?? ''}`],
    ['*🙋 Reserva*', describePartyContext({ context, keys: PARTY_CONTEXT.TABLE }), ...(name ? [`Nome: ${name}`] : [])],
    ...(params.address ? [['*📍 Local*', params.address]] : []),
  ];
  return ['*Resumo da mesa*', ...blocks.map(block)].join('\n\n');
}
