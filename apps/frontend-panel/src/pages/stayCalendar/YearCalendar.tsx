// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReactNode } from 'react';

import type { CalendarReservation, StayCalendar } from '@/api/stayRulesApi';
import { Icon } from '@/ui/Icon';

import { describeYearDay } from './yearDays';

const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const WEEKDAY_HEADERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

type YearCalendarProps = {
  readonly year: number;
  readonly calendar: StayCalendar;
  readonly reservations: readonly CalendarReservation[];
  readonly holidays: ReadonlyMap<string, string>;
  readonly onYearChange: (year: number) => void;
};

function isoOf(params: { readonly year: number; readonly month: number; readonly day: number }): string {
  return `${params.year}-${String(params.month + 1).padStart(2, '0')}-${String(params.day).padStart(2, '0')}`;
}

function MonthGrid({ year, month, calendar, reservations, holidays }: { readonly year: number; readonly month: number; readonly calendar: StayCalendar; readonly reservations: readonly CalendarReservation[]; readonly holidays: ReadonlyMap<string, string> }): ReactNode {
  const total = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return (
    <section className="year-month" aria-label={`${MONTH_NAMES[month]} ${year}`}>
      <h3>{MONTH_NAMES[month]}</h3>
      <div className="year-month-grid">
        {WEEKDAY_HEADERS.map((letter, index) => <span key={index} className="year-weekday" aria-hidden="true">{letter}</span>)}
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} />)}
        {Array.from({ length: total }, (_, index) => {
          const day = describeYearDay({ isoDate: isoOf({ year, month, day: index + 1 }), calendar, reservations, holidays });
          const classes = ['year-day', day.seasonTone === undefined ? '' : `season-tone-${day.seasonTone}`, day.isClosed ? 'is-closed' : '', day.isSpecial ? 'is-special' : '',
            day.isDayOff ? 'is-day-off' : '', day.holiday ? 'is-holiday' : '', day.reservationCount > 0 ? 'has-reservation' : ''].filter(Boolean).join(' ');
          return (
            <span key={day.isoDate} className={day.tip ? `${classes} tip` : classes} data-tip={day.tip || undefined} tabIndex={day.tip ? 0 : undefined}
              aria-label={`${index + 1} de ${MONTH_NAMES[month]}${day.tip ? `: ${day.tip}` : ''}`}>{index + 1}</span>
          );
        })}
      </div>
    </section>
  );
}

// "Calendário e temporadas": the year at a glance, with seasons as colored bands, closed and special dates, staff days off,
// national holidays and the confirmed reservations.
export function YearCalendar({ year, calendar, reservations, holidays, onYearChange }: YearCalendarProps): ReactNode {
  const activeSeasons = calendar.seasons.filter((season) => season.isActive);
  return (
    <section className="card year-calendar" aria-labelledby="year-calendar-title">
      <header className="year-calendar-head">
        <button type="button" className="btn btn-secondary btn-small" aria-label="Ano anterior" onClick={() => onYearChange(year - 1)}><Icon name="chevron-left" /></button>
        <h2 id="year-calendar-title">{year}</h2>
        <button type="button" className="btn btn-secondary btn-small" aria-label="Próximo ano" onClick={() => onYearChange(year + 1)}><Icon name="chevron-right" /></button>
      </header>
      <ul className="year-legend" aria-label="Legenda">
        {activeSeasons.map((season, index) => <li key={season.id}><i className={`legend-swatch season-tone-${index % 4}`} />{season.name}</li>)}
        <li><i className="legend-swatch is-closed" />Fechado</li>
        <li><i className="legend-swatch is-special" />Regra especial</li>
        <li><i className="legend-swatch is-day-off" />Folga da equipe</li>
        <li><i className="legend-swatch is-holiday" />Feriado</li>
        <li><i className="legend-swatch has-reservation" />Reserva confirmada</li>
      </ul>
      <div className="year-months">
        {Array.from({ length: 12 }, (_, month) => <MonthGrid key={month} year={year} month={month} calendar={calendar} reservations={reservations} holidays={holidays} />)}
      </div>
    </section>
  );
}
