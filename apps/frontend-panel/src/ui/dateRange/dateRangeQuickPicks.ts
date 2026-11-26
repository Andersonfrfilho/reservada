// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { listHolidayStays } from './holidays';
import { addDays, today } from './dateHelpers';

const FRIDAY = 5;
const HOLIDAY_PICK_COUNT = 3;
const WEEKEND_NIGHTS = 2;

export type QuickPick = { readonly checkIn: Date; readonly checkOut: Date; readonly label: string; readonly icon: 'sun' | 'party' };

function nextWeekendStay(): QuickPick {
  let friday = addDays(today(), 1);
  while (friday.getDay() !== FRIDAY) friday = addDays(friday, 1);
  return { checkIn: friday, checkOut: addDays(friday, WEEKEND_NIGHTS), label: 'Próximo fim de semana', icon: 'sun' as const };
}

// The prototype's quick picks, without the free-unit badge: Pacote A has no live availability.
export function listQuickPicks(): readonly QuickPick[] {
  const holidayStays = listHolidayStays(HOLIDAY_PICK_COUNT).map((stay) => ({
    checkIn: stay.checkIn, checkOut: stay.checkOut, label: `Feriado: ${stay.holidayName}`, icon: 'party' as const,
  }));
  return [nextWeekendStay(), ...holidayStays];
}
