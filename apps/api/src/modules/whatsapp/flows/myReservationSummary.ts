// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { daysBetweenIso } from '@/shared/time/holidays';

import { RESERVATION_KIND_LABEL, STATUS_WORD, describeReservationPackage } from './myReservationData';
import { describeSummaryDate, type Occasions } from './summaryBuilders';
import { pluralize } from './flowContext';

type SlotRow = Pick<ReservationRow, 'kind' | 'checkIn' | 'checkOut' | 'reservedTime'>;

const block = (lines: readonly string[]): string => lines.join('\n');
const peopleLabel = (count: number): string => `${count} ${pluralize({ count, one: 'pessoa', many: 'pessoas' })}`;

function whenLines(params: { readonly row: SlotRow; readonly occasions: Occasions }): string[] {
  const { row, occasions } = params;
  if (row.kind === 'restaurant') return [describeSummaryDate({ isoDate: row.checkIn, occasions }), `Horário: ${row.reservedTime ?? ''}`];
  if (row.kind === 'event' || !row.checkOut) return [describeSummaryDate({ isoDate: row.checkIn, occasions })];
  const nights = daysBetweenIso({ from: row.checkIn, to: row.checkOut });
  return [
    `Entrada: ${describeSummaryDate({ isoDate: row.checkIn, occasions })}`,
    `Saída: ${describeSummaryDate({ isoDate: row.checkOut, occasions })}`,
    `${nights} ${pluralize({ count: nights, one: 'noite', many: 'noites' })}`,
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
  const hasCompanions = row.kind !== 'restaurant';
  const blocks = [
    [`*${RESERVATION_KIND_LABEL[row.kind] ?? row.kind}*`, describeReservationPackage(row)],
    [row.kind === 'lodging' ? '*📅 Estadia*' : '*📅 Quando*', ...whenLines({ row, occasions: params.occasions })],
    ['*🙋 Pessoas*', peopleLabel(row.guests), ...(hasCompanions ? [`Acompanhantes informados: ${params.companionsCount}`] : [])],
    ...(row.billingKind === 'company' && row.billingTradeName ? [['*🏢 Empresa*', row.billingTradeName]] : []),
    ['*📌 Situação*', `${(STATUS_WORD[row.status] ?? row.status).replace(/^./, (letter) => letter.toUpperCase())}`],
    ...(params.address ? [['*📍 Local*', params.address]] : []),
  ];
  return ['*Sua reserva*', ...blocks.map(block)].join('\n\n');
}

export function buildRescheduleSummaryText(params: { readonly row: ReservationRow; readonly next: SlotRow; readonly occasions: Occasions }): string {
  return [
    '*Troca de data*',
    block(['*📅 Hoje*', ...whenLines({ row: params.row, occasions: params.occasions })]),
    block(['*📅 Depois da troca*', ...whenLines({ row: params.next, occasions: params.occasions })]),
  ].join('\n\n');
}
