// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import { formatDateValue, weekdayNames } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { findHoliday, listHolidaysInMonth } from '../holidays';
import { addDays, diffInDays, formatFullDate, toIso, today } from '../stayDates';

const SUNDAY = 0;
const SATURDAY = 6;

export type DateRangeSelection = {
  readonly checkIn: Date | undefined;
  readonly checkOut: Date | undefined;
  readonly hover: Date | undefined;
  readonly focusDate: Date;
};

type DateRangeMonthProps = {
  readonly monthStart: Date;
  readonly selection: DateRangeSelection;
  readonly onPick: (date: Date) => void;
  readonly onHover: (date: Date) => void;
  // Days a confirmed reservation holds (shown struck through, like past days) and days that cannot be chosen right now.
  readonly isHeld?: (date: Date) => boolean;
  readonly isBlocked?: (date: Date) => boolean;
  // Company calendar: a closed date (struck through, with its reason) and what to say about a day (season, day off).
  readonly isClosed?: (date: Date) => boolean;
  readonly describeDay?: (date: Date) => string | undefined;
  // While choosing the arrival: days that can be an arrival (green circle) and days that belong to a stay some arrival
  // starts (the nights and the departure: dashed outline, so they do not read as unavailable).
  readonly isStartable?: (date: Date) => boolean;
  readonly isPackageDay?: (date: Date) => boolean;
};

function isSameDay(first: Date | undefined, second: Date | undefined): boolean {
  return first !== undefined && second !== undefined && diffInDays(first, second) === 0;
}

function bandOf(date: Date, checkIn: Date | undefined, end: Date | undefined): string {
  if (checkIn === undefined || end === undefined) return '';
  const startsRow = date.getDay() === SUNDAY || date.getDate() === 1;
  const endsRow = date.getDay() === SATURDAY || addDays(date, 1).getDate() === 1;
  if (date > checkIn && date < end) return `mid${startsRow ? ' cap-left' : ''}${endsRow ? ' cap-right' : ''}`;
  if (isSameDay(date, checkIn) && !endsRow) return 'start';
  if (isSameDay(date, end) && !startsRow) return 'end';
  return '';
}

function buildClassName(date: Date, selection: DateRangeSelection, end: Date | undefined): string {
  const { checkIn, checkOut, hover } = selection;
  const classes = ['day'];
  if (findHoliday(date) !== undefined) classes.push('is-holiday');
  if (isSameDay(date, today())) classes.push('is-today');
  if (isSameDay(date, checkIn)) classes.push('is-start');
  if (isSameDay(date, checkOut)) classes.push('is-end');
  if (checkOut === undefined && end !== undefined) classes.push('is-preview');
  const isPreviewEnd = checkOut === undefined && checkIn !== undefined && hover !== undefined && isSameDay(date, hover) && date > checkIn;
  if (isPreviewEnd) classes.push('is-preview-end');
  return classes.join(' ');
}

function buildTip(date: Date, isHeld: boolean, note: string | undefined): string | undefined {
  const holiday = findHoliday(date);
  const parts = [date < today() ? t('booking.dates.past') : '', isHeld ? t('booking.dates.held') : '', isSameDay(date, today()) ? t('booking.dates.today') : '', holiday === undefined ? '' : t('booking.dates.holiday', { name: holiday }), note ?? ''].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function DayButton({ date, selection, onPick, onHover, isHeld, isBlocked, isClosed, describeDay, isStartable, isPackageDay }: { readonly date: Date } & Omit<DateRangeMonthProps, 'monthStart'>): ReactNode {
  const { checkIn, checkOut, hover, focusDate } = selection;
  const end = checkOut ?? (hover !== undefined && checkIn !== undefined && hover > checkIn ? hover : undefined);
  const holiday = findHoliday(date);
  const isPreviewEnd = checkOut === undefined && checkIn !== undefined && hover !== undefined && isSameDay(date, hover) && date > checkIn;
  const band = bandOf(date, checkIn, end);
  const held = isHeld?.(date) ?? false;
  const closed = isClosed?.(date) ?? false;
  const note = describeDay?.(date);
  const isDisabled = date < today() || held || closed || (isBlocked?.(date) ?? false);
  const startable = !isDisabled && (isStartable?.(date) ?? false);
  const inPackage = isDisabled && !held && !closed && date >= today() && (isPackageDay?.(date) ?? false);
  // Not an arrival day and outside any package stay (e.g. Monday): plain, not struck through; the tip says why.
  const refused = isDisabled && !held && !closed && date >= today() && isStartable !== undefined && !inPackage;
  const edgeLabel = isSameDay(date, checkIn) ? t('booking.dates.startLabel') : isSameDay(date, checkOut) ? t('booking.dates.endLabel') : undefined;
  return (
    <button type="button" className={`${buildClassName(date, selection, end)}${held ? ' is-held' : ''}${closed ? ' is-closed' : ''}${startable ? ' is-startable' : ''}${inPackage ? ' is-package-day' : ''}${refused ? ' is-refused' : ''}`} data-start-label={edgeLabel} data-iso={toIso(date)} data-band={band === '' ? undefined : band}
      data-nights={isPreviewEnd && checkIn !== undefined ? t('booking.dates.nights', { count: diffInDays(checkIn, date) }) : undefined}
      data-tip={buildTip(date, held, note)} aria-label={`${formatFullDate(date)}${holiday === undefined ? '' : t('booking.dates.dayLabelHoliday', { name: holiday })}${held ? t('booking.dates.dayLabelHeld') : ''}${note === undefined ? '' : `, ${note}`}`}
      aria-pressed={isSameDay(date, checkIn) || isSameDay(date, checkOut)} tabIndex={isSameDay(date, focusDate) ? 0 : -1}
      disabled={isDisabled} onClick={() => onPick(date)} onMouseOver={() => onHover(date)}>
      <i className="day-band" aria-hidden="true" />
      <span>{date.getDate()}</span>
    </button>
  );
}

function HolidayNotes({ monthStart }: { readonly monthStart: Date }): ReactNode {
  const holidays = listHolidaysInMonth(monthStart);
  if (holidays.length === 0) return null;
  return (
    <ul className="holiday-notes" aria-label={t('booking.dates.holidaysOfMonth')}>
      {holidays.map(({ date, name }) => <li key={name + date.getDate()}><span className="holiday-day">{weekdayNames('short')[date.getDay()]} {date.getDate()}</span>{name}</li>)}
    </ul>
  );
}

// The prototype's buildMonth: day grid with range band, holiday ring and the month's holiday notes.
export function DateRangeMonth({ monthStart, selection, onPick, onHover, isHeld, isBlocked, isClosed, describeDay, isStartable, isPackageDay }: DateRangeMonthProps): ReactNode {
  const total = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const title = formatDateValue(monthStart, { month: 'long', year: 'numeric' });
  const weekdayHeaders = weekdayNames('narrow');
  return (
    <section className="month" aria-label={title}>
      <h3>{title}</h3>
      <div className="month-grid">
        {weekdayHeaders.map((letter, index) => <span key={index} className="day-header" aria-hidden="true">{letter}</span>)}
        {Array.from({ length: monthStart.getDay() }, (_, index) => <span key={`blank-${index}`} className="day-blank" />)}
        {Array.from({ length: total }, (_, index) => (
          <DayButton key={index} date={new Date(monthStart.getFullYear(), monthStart.getMonth(), index + 1)} selection={selection} onPick={onPick} onHover={onHover} {...(isHeld ? { isHeld } : {})} {...(isBlocked ? { isBlocked } : {})}
            {...(isClosed ? { isClosed } : {})} {...(describeDay ? { describeDay } : {})} {...(isStartable ? { isStartable } : {})} {...(isPackageDay ? { isPackageDay } : {})} />
        ))}
      </div>
      <HolidayNotes monthStart={monthStart} />
    </section>
  );
}
