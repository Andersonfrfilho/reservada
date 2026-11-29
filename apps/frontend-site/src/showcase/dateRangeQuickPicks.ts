// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { listHolidayStays } from './holidays';
import { addDays, today } from './stayDates';

const FRIDAY = 5;
const HOLIDAY_PICK_COUNT = 3;
const WEEKEND_NIGHTS = 2;

export type QuickPick = { readonly checkIn: Date; readonly checkOut: Date; readonly label: string; readonly icon: string };

function nextWeekendStay(): QuickPick {
  let friday = addDays(today(), 1);
  while (friday.getDay() !== FRIDAY) friday = addDays(friday, 1);
  return { checkIn: friday, checkOut: addDays(friday, WEEKEND_NIGHTS), label: t('stay.quickPicks.nextWeekend'), icon: 'sun' };
}

// The prototype's quick picks, without the free-unit badge: Pacote A has no live availability.
export function listQuickPicks(): readonly QuickPick[] {
  const holidayStays = listHolidayStays(HOLIDAY_PICK_COUNT).map((stay) => ({
    checkIn: stay.checkIn, checkOut: stay.checkOut, label: t('stay.quickPicks.holiday', { name: stay.holidayName }), icon: 'party',
  }));
  return [nextWeekendStay(), ...holidayStays];
}
