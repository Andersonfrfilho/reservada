// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { formatList } from '../i18n/formatters';
import { t } from '../i18n/messages';
import { addDays, parseIso, toIso, today } from './stayDates';

const SATURDAY = 6;
const SUNDAY = 0;
const MAX_BRIDGE_GAP_DAYS = 2;

// National holidays, same list as the prototype's data.js (national only: nothing city-specific).
// The second value is the message key of the holiday's name (`stay.holidays.<key>`), translated when read.
const HOLIDAYS: readonly (readonly [string, string])[] = [
  ['2026-11-02', 'allSouls'], ['2026-11-15', 'republic'], ['2026-11-20', 'blackAwareness'],
  ['2026-12-25', 'christmas'], ['2026-12-31', 'newYearsEve'], ['2027-01-01', 'newYearsDay'],
  ['2027-02-08', 'carnival'], ['2027-02-09', 'carnival'], ['2027-03-26', 'goodFriday'],
  ['2027-04-21', 'tiradentes'], ['2027-05-01', 'labor'], ['2027-05-27', 'corpusChristi'],
  ['2027-09-07', 'independence'], ['2027-10-12', 'aparecida'], ['2027-11-02', 'allSouls'],
  ['2027-11-15', 'republic'], ['2027-11-20', 'blackAwareness'], ['2027-12-25', 'christmas'],
];

const holidayKeyByIso = new Map<string, string>(HOLIDAYS);

function nameOf(holidayKey: string): string {
  return t(`stay.holidays.${holidayKey}`);
}

export type MonthHoliday = { readonly date: Date; readonly name: string };
export type HolidayStay = { readonly checkIn: Date; readonly checkOut: Date; readonly holidayName: string };
type Block = { readonly start: Date; readonly end: Date };

export function findHoliday(date: Date): string | undefined {
  const holidayKey = holidayKeyByIso.get(toIso(date));
  return holidayKey === undefined ? undefined : nameOf(holidayKey);
}

export function listHolidaysInMonth(monthStart: Date): readonly MonthHoliday[] {
  return HOLIDAYS.flatMap(([iso, holidayKey]) => {
    const date = parseIso(iso);
    if (date === undefined || date.getFullYear() !== monthStart.getFullYear() || date.getMonth() !== monthStart.getMonth()) return [];
    return [{ date, name: nameOf(holidayKey) }];
  });
}

function isDayOff(date: Date): boolean {
  return date.getDay() === SUNDAY || date.getDay() === SATURDAY || findHoliday(date) !== undefined;
}

function expandBlock(block: Block): Block {
  let { start, end } = block;
  while (isDayOff(addDays(start, -1))) start = addDays(start, -1);
  while (isDayOff(addDays(end, 1))) end = addDays(end, 1);
  return { start, end };
}

function bridgeBlock(block: Block): Block {
  let { start, end } = block;
  if (isDayOff(addDays(start, -MAX_BRIDGE_GAP_DAYS)) && !isDayOff(addDays(start, -1))) start = addDays(start, -1);
  if (isDayOff(addDays(end, MAX_BRIDGE_GAP_DAYS)) && !isDayOff(addDays(end, 1))) end = addDays(end, 1);
  return expandBlock({ start, end });
}

function namesInBlock(block: Block): readonly string[] {
  const names: string[] = [];
  for (let date = block.start; date <= block.end; date = addDays(date, 1)) {
    const name = findHoliday(date);
    if (name !== undefined && !names.includes(name)) names.push(name);
  }
  return names;
}

export function listHolidayStays(limit: number): readonly HolidayStay[] {
  const stays: HolidayStay[] = [];
  const todayDate = today();
  HOLIDAYS.forEach(([iso]) => {
    const date = parseIso(iso);
    if (date === undefined || date <= todayDate || stays.some((stay) => date >= stay.checkIn && date <= stay.checkOut)) return;
    const block = bridgeBlock(expandBlock({ start: date, end: date }));
    const checkIn = addDays(block.start, -1);
    if (checkIn < todayDate) return;
    stays.push({ checkIn, checkOut: block.end, holidayName: formatList(namesInBlock(block)) });
  });
  return stays.slice(0, limit);
}
