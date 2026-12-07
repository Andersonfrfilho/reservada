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
  // A day the package rules refuse stays tappable: the tap explains why and offers the closest valid day.
  readonly onRefused?: (date: Date) => void;
  // Company calendar: a closed date (struck through, with its reason) and what to say about a day (season, day off).
  readonly isClosed?: (date: Date) => boolean;
  readonly describeDay?: (date: Date) => string | undefined;
  // Fixed-length packages: the end a start implies, so hovering a start day previews the whole stay (Friday to Sunday).
  readonly previewEnd?: (date: Date) => Date | undefined;
  // Days a valid arrival covers (the nights after an entry day and the departure): shown as part of the package, not greyed out.
  readonly isPackageDay?: (date: Date) => boolean;
  // Nights of the logged guest's own open reservations: a different highlight from booked and from free.
  readonly isOwnStay?: (date: Date) => boolean;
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

function buildClassName(date: Date, selection: DateRangeSelection, end: Date | undefined, isHoverPreview: boolean): string {
  const { checkIn, checkOut, hover } = selection;
  const classes = ['day'];
  if (findHoliday(date) !== undefined) classes.push('is-holiday');
  if (isSameDay(date, today())) classes.push('is-today');
  if (isSameDay(date, checkIn)) classes.push('is-start');
  if (isSameDay(date, checkOut)) classes.push('is-end');
  if (checkOut === undefined && end !== undefined && (checkIn !== undefined || isHoverPreview)) classes.push('is-preview');
  // Short stays (a weekend): every night is marked as a circle, not only the two ends, so the three days read at a glance.
  const first = checkIn ?? (isHoverPreview ? hover : undefined);
  if (first !== undefined && end !== undefined && date > first && date < end && diffInDays(first, end) <= 4) classes.push('is-in-stay');
  const isPreviewEnd = checkOut === undefined && checkIn !== undefined && hover !== undefined && isSameDay(date, hover) && date > checkIn;
  if (isPreviewEnd) classes.push('is-preview-end');
  return classes.join(' ');
}

function buildTip(date: Date, isHeld: boolean, note: string | undefined, isOwn = false): string | undefined {
  const holiday = findHoliday(date);
  const parts = [date < today() ? t('booking.dates.past') : '', isHeld ? t('booking.dates.held') : '', isOwn ? t('booking.dates.ownStay') : '', isSameDay(date, today()) ? t('booking.dates.today') : '', holiday === undefined ? '' : t('booking.dates.holiday', { name: holiday }), note ?? ''].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function DayButton({ date, selection, onPick, onRefused, onHover, isHeld, isBlocked, isClosed, describeDay, previewEnd, isPackageDay, isOwnStay }: { readonly date: Date } & Omit<DateRangeMonthProps, 'monthStart'>): ReactNode {
  const { checkIn, checkOut, hover, focusDate } = selection;
  const hoverEnd = checkIn === undefined && hover !== undefined && previewEnd !== undefined && hover >= today() && !(isHeld?.(hover) ?? false) && !(isClosed?.(hover) ?? false) && !(isBlocked?.(hover) ?? false) ? previewEnd(hover) : undefined;
  const bandStart = checkIn ?? (hoverEnd === undefined ? undefined : hover);
  const end = checkOut ?? (hoverEnd ?? (hover !== undefined && checkIn !== undefined && hover > checkIn ? hover : undefined));
  const holiday = findHoliday(date);
  const isPreviewEnd = checkOut === undefined && checkIn !== undefined && hover !== undefined && isSameDay(date, hover) && date > checkIn;
  const band = bandOf(date, bandStart, end);
  const held = isHeld?.(date) ?? false;
  const closed = isClosed?.(date) ?? false;
  const note = describeDay?.(date);
  const isHard = date < today() || held || closed;
  const isRefused = !isHard && (isBlocked?.(date) ?? false);
  const isStartable = !isHard && !isRefused && isBlocked !== undefined;
  const isOwn = !isHard && (isOwnStay?.(date) ?? false);
  const isInPackage = isRefused && (isPackageDay?.(date) ?? false);
  return (
    <button type="button" className={`${buildClassName(date, selection, end, hoverEnd !== undefined)}${isStartable ? ' is-startable' : ''}${held ? ' is-held' : ''}${closed ? ' is-closed' : ''}${isRefused ? ' is-refused' : ''}${isInPackage ? ' is-package-day' : ''}${isOwn ? ' is-own-stay' : ''}`} data-iso={toIso(date)} data-band={band === '' ? undefined : band}
      data-label-kind={isSameDay(date, checkIn) ? 'in' : isSameDay(date, checkOut) ? 'out' : undefined}
      data-start-label={isSameDay(date, checkIn) ? t('booking.dates.startLabel') : isSameDay(date, checkOut) ? t('booking.dates.endLabel') : undefined}
      data-nights={isPreviewEnd && checkIn !== undefined ? t('booking.dates.nights', { count: diffInDays(checkIn, date) }) : undefined}
      data-tip={buildTip(date, held, note, isOwn)} aria-label={`${formatFullDate(date)}${holiday === undefined ? '' : t('booking.dates.dayLabelHoliday', { name: holiday })}${held ? t('booking.dates.dayLabelHeld') : ''}${isOwn ? `, ${t('booking.dates.ownStay')}` : ''}${note === undefined ? '' : `, ${note}`}`}
      aria-pressed={isSameDay(date, checkIn) || isSameDay(date, checkOut)} tabIndex={isSameDay(date, focusDate) ? 0 : -1}
      disabled={isHard} aria-disabled={isRefused ? true : undefined} onClick={() => (isRefused ? onRefused?.(date) : onPick(date))} onMouseOver={() => onHover(date)}>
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
export function DateRangeMonth({ monthStart, selection, onPick, onRefused, onHover, isHeld, isBlocked, isClosed, describeDay, previewEnd, isPackageDay, isOwnStay }: DateRangeMonthProps): ReactNode {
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
          <DayButton key={index} date={new Date(monthStart.getFullYear(), monthStart.getMonth(), index + 1)} selection={selection} onPick={onPick} {...(onRefused ? { onRefused } : {})} onHover={onHover} {...(isHeld ? { isHeld } : {})} {...(isBlocked ? { isBlocked } : {})}
            {...(isClosed ? { isClosed } : {})} {...(describeDay ? { describeDay } : {})} {...(previewEnd ? { previewEnd } : {})} {...(isPackageDay ? { isPackageDay } : {})} {...(isOwnStay ? { isOwnStay } : {})} />
        ))}
      </div>
      <HolidayNotes monthStart={monthStart} />
    </section>
  );
}
