// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.

const DAY_ONLY = /^\s*(?:dia|day|el dia|el día|日)?\s*(\d{1,2})\s*(?:日|号)?\s*$/i;
const LAST_MONTH = 12;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// A departure typed as just the day ("27", "dia 27"): it is that day of the arrival's month, or of the next month when the day is not after the arrival.
// Returns `dd/mm/yyyy` (the form the date question already parses) or undefined when the text is not a bare day or the day does not exist there.
export function completeDayOnlyDeparture(params: { readonly text: string; readonly checkIn: string }): string | undefined {
  const day = Number(DAY_ONLY.exec(params.text)?.[1]);
  if (!Number.isInteger(day) || day < 1) return undefined;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.checkIn);
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(params.checkIn);
  const [year, month, arrivalDay] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : local ? [Number(local[3]), Number(local[2]), Number(local[1])] : [NaN, NaN, NaN];
  if (Number.isNaN(year)) return undefined;
  const wrapsMonth = day <= arrivalDay;
  const targetMonth = wrapsMonth ? (month === LAST_MONTH ? 1 : month + 1) : month;
  const targetYear = wrapsMonth && month === LAST_MONTH ? year + 1 : year;
  if (day > daysInMonth(targetYear, targetMonth)) return undefined;
  return `${String(day).padStart(2, '0')}/${String(targetMonth).padStart(2, '0')}/${targetYear}`;
}
