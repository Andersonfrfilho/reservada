// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// What one day of the year grid shows: the season band, a closed or special date, the staff day off, the holiday and the
// confirmed reservations on it. Pure, from the same calendar the API resolves (holidays come from the company's calendar on the API).
import { BLOCKED_DATE_MODE, DAY_OFF_BLOCK, type StayCalendar } from '../../../../api/src/shared/booking/stayRules.types';

import type { CalendarReservation } from '@/api/stayRulesApi';

export const SEASON_TONES = 4;
const WEEKDAY_PLURAL = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados'] as const;

export type YearDay = {
  readonly isoDate: string;
  readonly seasonTone: number | undefined;
  readonly isClosed: boolean;
  readonly isSpecial: boolean;
  readonly isDayOff: boolean;
  readonly holiday: string | undefined;
  readonly reservationCount: number;
  readonly tip: string;
};

function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

// A reservation holds its nights (and the event's last day); the departure day of a stay is not counted.
function holdsDay(reservation: CalendarReservation, isoDate: string): boolean {
  const last = reservation.checkOut ?? reservation.checkIn;
  return reservation.kind === 'lodging' && reservation.checkOut !== null ? isoDate >= reservation.checkIn && isoDate < last : isoDate >= reservation.checkIn && isoDate <= last;
}

function describeDayOff(calendar: StayCalendar, weekday: number): string {
  const dayOff = calendar.daysOff.find((entry) => entry.weekdays.includes(weekday));
  if (!dayOff) return '';
  const what = dayOff.blocks === DAY_OFF_BLOCK.BOTH ? 'Sem entradas e saídas' : dayOff.blocks === DAY_OFF_BLOCK.ARRIVAL ? 'Sem entradas' : 'Sem saídas';
  return `${what} às ${WEEKDAY_PLURAL[weekday]}${dayOff.label ? ` (${dayOff.label})` : ''}`;
}

export function describeYearDay(params: { readonly isoDate: string; readonly calendar: StayCalendar; readonly reservations: readonly CalendarReservation[]; readonly holidays: ReadonlyMap<string, string> }): YearDay {
  const { isoDate, calendar } = params;
  const seasonIndex = calendar.seasons.findIndex((season) => season.isActive && isoDate >= season.startsOn && isoDate <= season.endsOn);
  const season = seasonIndex >= 0 ? calendar.seasons[seasonIndex] : undefined;
  const blocked = calendar.blockedDates.filter((entry) => isoDate >= entry.startsOn && isoDate <= entry.endsOn);
  const closed = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.CLOSED);
  const special = blocked.find((entry) => entry.mode === BLOCKED_DATE_MODE.SPECIAL);
  const dayOffText = describeDayOff(calendar, weekdayOf(isoDate));
  const holiday = params.holidays.get(isoDate);
  const held = params.reservations.filter((reservation) => holdsDay(reservation, isoDate));
  const tip = [
    season ? season.name : '', closed ? `Fechado: ${closed.label}` : '', special ? `Regra especial: ${special.label}` : '', dayOffText,
    holiday ? `Feriado: ${holiday}` : '', held.length > 0 ? `${held.length} ${held.length === 1 ? 'reserva confirmada' : 'reservas confirmadas'}` : '',
  ].filter(Boolean).join(' · ');
  return {
    isoDate, seasonTone: seasonIndex >= 0 ? seasonIndex % SEASON_TONES : undefined, isClosed: closed !== undefined, isSpecial: special !== undefined,
    isDayOff: dayOffText !== '', holiday, reservationCount: held.length, tip,
  };
}
