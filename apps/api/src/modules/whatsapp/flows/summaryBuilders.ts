// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import { describePriceLines, describeSchedule, type PriceEstimate } from '@/shared/booking/packageBookingRules';
import { formatMoney } from '@/shared/text/formatters';
import { formatIsoDateBr } from '@/shared/time/dates';
import { daysBetweenIso, type DateOccasion } from '@/shared/time/holidays';

import { orderTotalCents, splitSideLines } from '@/shared/booking/menuSides';
import { describeParty } from '@/shared/booking/party';
import { botBookingTranslate, summaryText } from '@/modules/bot/shared/botSummaryText';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedPhrase, weekdayName } from '@/shared/i18n/botWords';

import { CONTEXT_KEY, PARTY_CONTEXT, type PartyContext } from './botFlows.constant';
import { readNumber, readText } from './flowContext';

// "2 adultos · 1 criança (6 anos)" from what the party questions collected; a context without them (older conversation) falls back to the total.
export function describePartyContext(params: { readonly context: FlowContext; readonly keys: PartyContext }): string {
  const { context, keys } = params;
  const total = readNumber(context, keys.total) ?? 0;
  const adults = readNumber(context, keys.adults) ?? total;
  const children = readNumber(context, keys.children) ?? 0;
  const ages = Array.isArray(context[keys.ages]) ? (context[keys.ages] as unknown[]).filter((age): age is number => typeof age === 'number') : [];
  const months = Array.isArray(context[keys.months]) ? (context[keys.months] as unknown[]).map((value) => (typeof value === 'number' ? value : null)) : [];
  return describeParty({ adults, children, childrenAges: ages, childrenMonths: months, cribsNeeded: readNumber(context, keys.cribs) ?? 0, translate: botBookingTranslate() });
}

type FlowContext = Readonly<Record<string, unknown>>;
export type Occasions = Readonly<Record<string, DateOccasion>>;

const PER_NIGHT_NOTE = /noite|diária/i;
const INCLUDES_PREVIEW_LENGTH = 140;
const WEEKDAY_PATTERN = 'segunda|terça|terca|quarta|quinta|sexta|sábado|sabado|domingo';
const WINDOW_PATTERN = new RegExp(`(?:de\\s+)?(${WEEKDAY_PATTERN})(?:-feira)?\\s+(?:a|até|ate)\\s+(${WEEKDAY_PATTERN})`, 'i');
const WEEKDAY_BY_NAME: Readonly<Record<string, number>> = {
  domingo: 0, segunda: 1, terça: 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, sábado: 6, sabado: 6,
};

export function weekdayLabel(isoDate: string): string {
  return weekdayName({ isoDate, locale: currentBotLocale() });
}

export function describeSummaryDate(params: { readonly isoDate: string; readonly occasions: Occasions }): string {
  const occasion = params.occasions[params.isoDate];
  const marks = [occasion?.holiday ? summaryText('holiday', { name: occasion.holiday }) : undefined, occasion?.commemorative].filter(Boolean);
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

// The quote's discounts, line by line: the automatic offer, the coupon, and the figure after both.
export type SummaryDiscount = {
  readonly offer?: { readonly name: string; readonly cents: number } | undefined;
  readonly coupon?: { readonly percent: number; readonly cents: number } | undefined;
  readonly totalCents: number;
};

function describeDiscount(params: { readonly estimate?: PriceEstimate; readonly discount?: SummaryDiscount }): string[] {
  const { discount } = params;
  if (!params.estimate || !discount) return [];
  return [
    ...(discount.offer ? [`${summaryText('offer', { name: discount.offer.name })}: -${formatMoney(discount.offer.cents)}`] : []),
    ...(discount.coupon ? [`${summaryText('discount', { percent: discount.coupon.percent })}: -${formatMoney(discount.coupon.cents)}`] : []),
    `*${summaryText('withDiscount')}: ${formatMoney(discount.totalCents)}*`,
  ];
}

function describePrice(item: PackageView | undefined, estimate: PriceEstimate | undefined): string[] {
  const finalNote = `_${summaryText('finalValue')}_`;
  if (estimate?.lines && estimate.lines.length > 0) return [describePriceLines({ quote: { totalCents: estimate.totalCents, lines: estimate.lines }, formatMoney, translate: botBookingTranslate(), markTotal: (total) => `*${total}*` }), finalNote];
  if (estimate) return [`${estimate.optionLabel ? `${estimate.optionLabel}: ` : `${summaryText('estimate')}: `}*${formatMoney(estimate.totalCents)}*`, finalNote];
  if (!item || item.priceCents === null) return [summaryText('priceOnRequest')];
  const label = PER_NIGHT_NOTE.test(item.priceNote) ? summaryText('nightlyFrom') : summaryText('priceFrom');
  return [`${label} *${formatMoney(item.priceCents)}*`, finalNote];
}

function describeCapacity(capacity: string): string | undefined {
  const trimmed = capacity.trim();
  if (!trimmed) return undefined;
  return /^\d+/.test(trimmed) ? summaryText('upTo', { capacity: trimmed }) : `👥 ${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
}

function packageBlock(item: PackageView | undefined, fallbackName: string | undefined): string[] {
  if (!item) return [`*${summaryText('package')}*`, fallbackName ?? summaryText('toBeArranged')];
  const includes = item.includes.length > INCLUDES_PREVIEW_LENGTH ? `${item.includes.slice(0, INCLUDES_PREVIEW_LENGTH - 1)}…` : item.includes;
  const notes = item.notes.split('\n').map((line) => line.trim()).filter(Boolean).join(' · ');
  return [`*${summaryText('package')}*`, item.name, ...(includes ? [includes] : []), ...(describeCapacity(item.capacity) ? [describeCapacity(item.capacity) as string] : []), ...(notes ? [`_${notes}_`] : [])];
}

const block = (lines: readonly string[]): string => lines.join('\n');

// The address the confirmation and the guest area invitation will go to; nothing when the contact skipped it.
const emailLine = (context: FlowContext): string[] => {
  const email = readText(context, CONTEXT_KEY.GUEST_EMAIL);
  return email ? [`${summaryText('email')}: ${email}`] : [];
};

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
  // The automatic offer and the validated coupon, from the quote the site and the hold use.
  readonly discount?: SummaryDiscount;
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
      `*${summaryText('date')}*`, ...(checkIn ? [describeSummaryDate({ isoDate: checkIn, occasions })] : []),
      ...(params.eventEnd ? [`${summaryText('until')}: ${describeSummaryDate({ isoDate: params.eventEnd, occasions })}`] : []), ...(schedule ? [`🕒 ${schedule}`] : []),
    ]
    : [
      `*${summaryText('stay')}*`,
      ...(checkIn ? [`${summaryText('checkIn')}: ${describeSummaryDate({ isoDate: checkIn, occasions })}`] : []),
      ...(checkOut ? [`${summaryText('checkOut')}: ${describeSummaryDate({ isoDate: checkOut, occasions })}`] : []),
      ...(nights > 0 ? [countedPhrase({ locale: currentBotLocale(), noun: 'night', count: nights })] : []),
      ...(schedule ? [`🕒 ${schedule}`] : []),
      ...(params.windowNote ? [params.windowNote] : []),
    ];
  const who = [
    `*${summaryText(kind === 'event' ? 'invitees' : 'guests')}*`,
    describePartyContext({ context, keys: PARTY_CONTEXT.RESERVATION }),
    ...(readText(context, CONTEXT_KEY.GUEST_NAME) ? [`${summaryText('name')}: ${readText(context, CONTEXT_KEY.GUEST_NAME)}`] : []),
    ...emailLine(context),
    ...(notes ? [`${summaryText('notes')}: ${notes}`] : []),
    ...(readText(context, CONTEXT_KEY.ADDON_LABEL) ? [summaryText('addon', { label: readText(context, CONTEXT_KEY.ADDON_LABEL) })] : []),
  ];
  const blocks = [
    packageBlock(params.item, readText(context, CONTEXT_KEY.PACKAGE_NAME)), when, who, [`*${summaryText('value')}*`, ...describePrice(params.item, params.estimate), ...describeDiscount(params)],
    ...(params.address ? [[`*${summaryText('place')}*`, params.address]] : []),
  ];
  return [`*${summaryText('summary.reservation')}*`, ...blocks.map(block)].join('\n\n');
}

export type OrderSummaryLine = { readonly name: string; readonly priceCents: number; readonly quantity: number; readonly includedSides?: number; readonly isSoldWithDish?: boolean };

// Sides the dishes include cost nothing; extras keep their price (same rule the order is stored with).
function orderSummaryRows(lines: readonly OrderSummaryLine[]): { readonly rows: string[]; readonly totalCents: number } {
  const parts = splitSideLines(lines.map((line) => ({ ...line, unitPriceCents: line.priceCents, includedSides: line.includedSides ?? 0, isSoldWithDish: line.isSoldWithDish ?? false })));
  const rows = parts.flatMap(({ line, includedQuantity, extraQuantity }) => [
    ...(includedQuantity > 0 ? [`${includedQuantity}x ${line.name}: ${summaryText('includedSide')}`] : []),
    ...(extraQuantity > 0 ? [`${extraQuantity}x ${line.name}: ${formatMoney(line.priceCents * extraQuantity)}`] : []),
  ]);
  return { rows, totalCents: orderTotalCents(parts.map(({ line }) => line)) };
}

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
  const { rows, totalCents } = orderSummaryRows(params.lines);
  const blocks = [
    [`*${summaryText('order')}*`, ...rows, `${summaryText('total')}: *${formatMoney(totalCents)}*`, `_${summaryText('paidOnSite')}_`],
    [`*${summaryText('when')}*`, ...(date ? [describeSummaryDate({ isoDate: date, occasions: params.occasions })] : []), `${summaryText('time')}: ${readText(context, CONTEXT_KEY.ORDER_TIME) ?? ''}`, countedPhrase({ locale: currentBotLocale(), noun: 'person', count: people })],
    [`*${summaryText('onBehalfOf')}*`, ...(name ? [name] : []), ...emailLine(context), ...(notes ? [`${summaryText('notes')}: ${notes}`] : [])],
    ...(params.address ? [[`*${summaryText('place')}*`, params.address]] : []),
  ];
  return [`*${summaryText('summary.order')}*`, ...blocks.map(block)].join('\n\n');
}

export function buildTableSummaryText(params: { readonly context: FlowContext; readonly occasions: Occasions; readonly address: string }): string {
  const { context } = params;
  const date = readText(context, CONTEXT_KEY.TABLE_DATE);
  const name = readText(context, CONTEXT_KEY.GUEST_NAME);
  const blocks = [
    [`*${summaryText('tableAtRestaurant')}*`, ...(date ? [describeSummaryDate({ isoDate: date, occasions: params.occasions })] : []), `${summaryText('time')}: ${readText(context, CONTEXT_KEY.TABLE_TIME) ?? ''}`],
    [`*${summaryText('reservationTitle')}*`, describePartyContext({ context, keys: PARTY_CONTEXT.TABLE }), ...(name ? [`${summaryText('name')}: ${name}`] : []), ...emailLine(context)],
    ...(params.address ? [[`*${summaryText('place')}*`, params.address]] : []),
  ];
  return [`*${summaryText('summary.table')}*`, ...blocks.map(block)].join('\n\n');
}
