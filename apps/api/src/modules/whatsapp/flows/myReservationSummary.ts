// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { describeParty } from '@/shared/booking/party';
import { daysBetweenIso } from '@/shared/time/holidays';
import { botBookingTranslate, summaryText } from '@/modules/bot/shared/botSummaryText';
import { currentBotLocale } from '@/modules/bot/shared/botLocale';
import { countedPhrase } from '@/shared/i18n/botWords';

import { describeReservationPackage, reservationKindLabel, statusWord } from './myReservationData';
import { describeSummaryDate, type Occasions } from './summaryBuilders';

type SlotRow = Pick<ReservationRow, 'kind' | 'checkIn' | 'checkOut' | 'reservedTime'>;

const block = (lines: readonly string[]): string => lines.join('\n');

function whenLines(params: { readonly row: SlotRow; readonly occasions: Occasions }): string[] {
  const { row, occasions } = params;
  if (row.kind === 'restaurant') return [describeSummaryDate({ isoDate: row.checkIn, occasions }), `${summaryText('time')}: ${row.reservedTime ?? ''}`];
  if (row.kind === 'event' || !row.checkOut) return [describeSummaryDate({ isoDate: row.checkIn, occasions })];
  const nights = daysBetweenIso({ from: row.checkIn, to: row.checkOut });
  return [
    `${summaryText('checkIn')}: ${describeSummaryDate({ isoDate: row.checkIn, occasions })}`,
    `${summaryText('checkOut')}: ${describeSummaryDate({ isoDate: row.checkOut, occasions })}`,
    countedPhrase({ locale: currentBotLocale(), noun: 'night', count: nights }),
  ];
}

// The code is not in the text: it goes alone in the next message, in monospace, like the other summaries.
export function buildMyReservationSummaryText(params: {
  readonly row: ReservationRow;
  readonly companionsCount: number;
  readonly occasions: Occasions;
  readonly address: string;
}): string {
  const { row } = params;
  const hasCompanions = row.kind !== 'restaurant' || params.companionsCount > 0;
  const blocks = [
    [`*${reservationKindLabel(row.kind)}*`, describeReservationPackage(row)],
    [`*${summaryText(row.kind === 'lodging' ? 'stay' : 'when')}*`, ...whenLines({ row, occasions: params.occasions })],
    [`*${summaryText('people')}*`, describeParty({ ...row, translate: botBookingTranslate() }), ...(hasCompanions ? [summaryText('companions', { count: params.companionsCount })] : [])],
    ...(row.billingKind === 'company' && row.billingTradeName ? [[`*${summaryText('company')}*`, row.billingTradeName]] : []),
    [`*${summaryText('status')}*`, statusWord(row.status).replace(/^./u, (letter) => letter.toUpperCase())],
    ...(params.address ? [[`*${summaryText('place')}*`, params.address]] : []),
  ];
  return [`*${summaryText('summary.yours')}*`, ...blocks.map(block)].join('\n\n');
}

export function buildRescheduleSummaryText(params: { readonly row: ReservationRow; readonly next: SlotRow; readonly occasions: Occasions }): string {
  return [
    `*${summaryText('summary.reschedule')}*`,
    block([`*${summaryText('today')}*`, ...whenLines({ row: params.row, occasions: params.occasions })]),
    block([`*${summaryText('afterChange')}*`, ...whenLines({ row: params.next, occasions: params.occasions })]),
  ].join('\n\n');
}
