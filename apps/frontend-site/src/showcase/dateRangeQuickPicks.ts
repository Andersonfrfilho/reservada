// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { t } from '../i18n/messages';
import { listHolidayStays } from './holidays';
import { addDays, today } from './stayDates';

const FRIDAY = 5;
export const HOLIDAY_PICK_COUNT = 3;
// Candidates are listed wide so the picker can skip the ones the package or the company calendar refuses and still offer the first that works.
const HOLIDAY_CANDIDATES = 12;
const WEEKEND_CANDIDATES = 26;
const WEEKEND_NIGHTS = 2;

export type QuickPick = { readonly checkIn: Date; readonly checkOut: Date; readonly label: string; readonly icon: string; readonly kind: 'weekend' | 'holiday' };

function weekendCandidates(): readonly QuickPick[] {
  let friday = addDays(today(), 1);
  while (friday.getDay() !== FRIDAY) friday = addDays(friday, 1);
  return Array.from({ length: WEEKEND_CANDIDATES }, (_, index) => {
    const checkIn = addDays(friday, index * 7);
    return { checkIn, checkOut: addDays(checkIn, WEEKEND_NIGHTS), label: t('stay.quickPicks.nextWeekend'), icon: 'sun', kind: 'weekend' as const };
  });
}

// The prototype's quick picks, without the free-unit badge: Pacote A has no live availability. Every candidate is returned; `chooseQuickPicks` keeps what is sold.
export function listQuickPicks(): readonly QuickPick[] {
  const holidayStays = listHolidayStays(HOLIDAY_CANDIDATES).map((stay): QuickPick => ({
    checkIn: stay.checkIn, checkOut: stay.checkOut, label: t('stay.quickPicks.holiday', { name: stay.holidayName }), icon: 'party', kind: 'holiday',
  }));
  return [...weekendCandidates(), ...holidayStays];
}

// The first weekend that can really be booked and the next holidays that can: a shortcut into a closed or sold-out period is never offered.
export function chooseQuickPicks(candidates: readonly QuickPick[], isBookable: (pick: QuickPick) => boolean): readonly QuickPick[] {
  const weekend = candidates.find((pick) => pick.kind === 'weekend' && isBookable(pick));
  const holidays = candidates.filter((pick) => pick.kind === 'holiday' && isBookable(pick)).slice(0, HOLIDAY_PICK_COUNT);
  return weekend === undefined ? holidays : [weekend, ...holidays];
}
