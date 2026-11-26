// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDays, parseIso, toIso, today } from './dateHelpers';

const SATURDAY = 6;
const SUNDAY = 0;
const MAX_BRIDGE_GAP_DAYS = 2;

// National holidays, same list as the prototype's data.js (national only: nothing city-specific).
const HOLIDAYS: readonly (readonly [string, string])[] = [
  ['2026-11-02', 'Finados'], ['2026-11-15', 'Proclamação da República'], ['2026-11-20', 'Consciência Negra'],
  ['2026-12-25', 'Natal'], ['2026-12-31', 'Réveillon'], ['2027-01-01', 'Ano-Novo'],
  ['2027-02-08', 'Carnaval'], ['2027-02-09', 'Carnaval'], ['2027-03-26', 'Sexta-feira Santa'],
  ['2027-04-21', 'Tiradentes'], ['2027-05-01', 'Dia do Trabalho'], ['2027-05-27', 'Corpus Christi'],
  ['2027-09-07', 'Independência'], ['2027-10-12', 'Nossa Senhora Aparecida'], ['2027-11-02', 'Finados'],
  ['2027-11-15', 'Proclamação da República'], ['2027-11-20', 'Consciência Negra'], ['2027-12-25', 'Natal'],
];

const holidayByIso = new Map<string, string>(HOLIDAYS);

export type MonthHoliday = { readonly date: Date; readonly name: string };
export type HolidayStay = { readonly checkIn: Date; readonly checkOut: Date; readonly holidayName: string };
type Block = { readonly start: Date; readonly end: Date };

export function findHoliday(date: Date): string | undefined {
  return holidayByIso.get(toIso(date));
}

export function listHolidaysInMonth(monthStart: Date): readonly MonthHoliday[] {
  return HOLIDAYS.flatMap(([iso, name]) => {
    const date = parseIso(iso);
    if (date === undefined || date.getFullYear() !== monthStart.getFullYear() || date.getMonth() !== monthStart.getMonth()) return [];
    return [{ date, name }];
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

function joinNames(names: readonly string[]): string {
  const last = names[names.length - 1] ?? '';
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${last}` : last;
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
    stays.push({ checkIn, checkOut: block.end, holidayName: joinNames(namesInBlock(block)) });
  });
  return stays.slice(0, limit);
}
