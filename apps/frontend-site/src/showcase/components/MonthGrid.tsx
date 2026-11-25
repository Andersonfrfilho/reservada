// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { MONTH_NAMES, diffInDays, formatFullDate, today } from '../stayDates';

const WEEKDAY_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const SUNDAY = 0;
const SATURDAY = 6;

type MonthGridProps = {
  readonly monthStart: Date;
  readonly checkIn: Date | undefined;
  readonly checkOut: Date | undefined;
  readonly onPick: (date: Date) => void;
};

function bandOf(date: Date, checkIn: Date | undefined, checkOut: Date | undefined): string | undefined {
  if (checkIn === undefined || checkOut === undefined) return undefined;
  if (diffInDays(checkIn, date) === 0) return 'start';
  if (diffInDays(checkOut, date) === 0) return 'end';
  if (date < checkIn || date > checkOut) return undefined;
  if (date.getDay() === SUNDAY) return 'mid cap-left';
  return date.getDay() === SATURDAY ? 'mid cap-right' : 'mid';
}

function dayClass(date: Date, checkIn: Date | undefined, checkOut: Date | undefined): string {
  const classes = ['day'];
  if (diffInDays(today(), date) === 0) classes.push('is-today');
  if (checkIn !== undefined && diffInDays(checkIn, date) === 0) classes.push('is-start');
  if (checkOut !== undefined && diffInDays(checkOut, date) === 0) classes.push('is-end');
  return classes.join(' ');
}

// docs/preview/assets/date-range-markup.js buildMonth, without the Pacote B price markers.
export function MonthGrid({ monthStart, checkIn, checkOut, onPick }: MonthGridProps): ReactNode {
  const total = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: total }, (_, index) => new Date(monthStart.getFullYear(), monthStart.getMonth(), index + 1));
  const title = `${MONTH_NAMES[monthStart.getMonth()]} ${monthStart.getFullYear()}`;
  const firstDay = today();
  return (
    <section className="month" aria-label={title}>
      <h3>{title}</h3>
      <div className="month-grid">
        {WEEKDAY_HEADERS.map((letter, index) => <span key={index} className="day-header" aria-hidden="true">{letter}</span>)}
        {Array.from({ length: monthStart.getDay() }, (_, index) => <span key={`blank-${index}`} className="day-blank" />)}
        {days.map((date) => {
          const isSelected = (checkIn !== undefined && diffInDays(checkIn, date) === 0) || (checkOut !== undefined && diffInDays(checkOut, date) === 0);
          return (
            <button key={date.getDate()} type="button" className={dayClass(date, checkIn, checkOut)} data-band={bandOf(date, checkIn, checkOut)}
              aria-label={formatFullDate(date)} aria-pressed={isSelected} disabled={date < firstDay} onClick={() => onPick(date)}>
              <i className="day-band" aria-hidden="true" />
              <span>{date.getDate()}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
