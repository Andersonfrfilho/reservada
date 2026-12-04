// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { listNationalHolidays, type HolidayCalendar } from '@adatechnology/holidays';

import { addDaysToIso, weekdayOf } from '@/shared/time/dates';
import { occasionOf } from '@/shared/time/holidays';

import { TIMELINE_MARKER_KIND, type TimelineMarkerKind, type TimelineMarkerView } from './reservationTimeline.types';

// Share of the open units taken on a day from which the day counts as high demand.
export const HIGH_DEMAND_SHARE = 0.7;
// A holiday this far outside the window can still make a long weekend inside it.
const LONG_WEEKEND_REACH_DAYS = 3;
const OPTIONAL_KIND = 'optional';
const LOCAL_KINDS: ReadonlySet<string> = new Set(['municipal', 'state', 'custom']);
const ASH_WEDNESDAY_PREFIX = 'Quarta-feira de Cinzas';

// The colour of a day comes from its first marker: holidays first, then the signs of demand.
const MARKER_PRIORITY: Readonly<Record<TimelineMarkerKind, number>> = {
  [TIMELINE_MARKER_KIND.HOLIDAY]: 0, [TIMELINE_MARKER_KIND.LOCAL_HOLIDAY]: 1, [TIMELINE_MARKER_KIND.FULL]: 2,
  [TIMELINE_MARKER_KIND.HIGH_DEMAND]: 3, [TIMELINE_MARKER_KIND.LONG_WEEKEND]: 4, [TIMELINE_MARKER_KIND.SEASON]: 5,
  [TIMELINE_MARKER_KIND.OPTIONAL_HOLIDAY]: 6,
};

// Bridge days a holiday joins to the weekend, by its weekday (0 = Sunday).
const LONG_WEEKEND_OFFSETS: Readonly<Record<number, readonly number[]>> = { 1: [-2, -1], 2: [-3, -2, -1], 4: [1, 2, 3], 5: [1, 2] };

export type DayOccupancy = { readonly taken: number; readonly open: number };
export type SeasonRange = { readonly name: string; readonly startsOn: string; readonly endsOn: string };

export type BuildMarkersParams = {
  readonly from: string;
  readonly to: string;
  readonly calendar: Pick<HolidayCalendar, 'holidayOn'>;
  readonly seasons?: readonly SeasonRange[];
  readonly occupancyByDay?: ReadonlyMap<string, DayOccupancy>;
};

type Calendar = Pick<HolidayCalendar, 'holidayOn'>;

export function eachDay(params: { readonly from: string; readonly to: string }): string[] {
  const days: string[] = [];
  for (let day = params.from; day < params.to; day = addDaysToIso({ isoDate: day, days: 1 })) days.push(day);
  return days;
}

function holidayMarker(params: { readonly day: string; readonly calendar: Calendar }): TimelineMarkerView | undefined {
  const { holiday } = occasionOf({ isoDate: params.day, calendar: params.calendar });
  if (!holiday) return undefined;
  const kind = params.calendar.holidayOn({ date: params.day })?.kind ?? '';
  return { date: params.day, kind: LOCAL_KINDS.has(kind) ? TIMELINE_MARKER_KIND.LOCAL_HOLIDAY : TIMELINE_MARKER_KIND.HOLIDAY, label: holiday };
}

// Carnaval and Corpus Christi the company does not count as holidays still deserve a note: many guests are off on them.
function optionalMarkers(params: { readonly days: readonly string[]; readonly calendar: Calendar }): TimelineMarkerView[] {
  const years = [...new Set(params.days.map((day) => Number(day.slice(0, 4))))];
  const inWindow = new Set(params.days);
  return years.flatMap((year) => listNationalHolidays({ year }))
    .filter((holiday) => holiday.kind === OPTIONAL_KIND && inWindow.has(holiday.date) && !holiday.name.startsWith(ASH_WEDNESDAY_PREFIX))
    .filter((holiday) => !params.calendar.holidayOn({ date: holiday.date }))
    .map((holiday) => ({ date: holiday.date, kind: TIMELINE_MARKER_KIND.OPTIONAL_HOLIDAY, label: `Ponto facultativo: ${holiday.name}` }));
}

function longWeekendMarkers(params: { readonly from: string; readonly to: string; readonly calendar: Calendar }): TimelineMarkerView[] {
  const reach = eachDay({
    from: addDaysToIso({ isoDate: params.from, days: -LONG_WEEKEND_REACH_DAYS }), to: addDaysToIso({ isoDate: params.to, days: LONG_WEEKEND_REACH_DAYS }),
  });
  return reach.flatMap((day) => {
    const marker = holidayMarker({ day, calendar: params.calendar });
    if (!marker) return [];
    return (LONG_WEEKEND_OFFSETS[weekdayOf(day)] ?? [])
      .map((days) => addDaysToIso({ isoDate: day, days }))
      .filter((bridge) => bridge >= params.from && bridge < params.to && !holidayMarker({ day: bridge, calendar: params.calendar }))
      .map((bridge) => ({ date: bridge, kind: TIMELINE_MARKER_KIND.LONG_WEEKEND, label: `Feriadão: ${marker.label}` }));
  });
}

function demandMarker(params: { readonly day: string; readonly occupancy: DayOccupancy | undefined }): TimelineMarkerView | undefined {
  const { occupancy } = params;
  if (!occupancy || occupancy.open === 0 || occupancy.taken === 0) return undefined;
  if (occupancy.taken >= occupancy.open) return { date: params.day, kind: TIMELINE_MARKER_KIND.FULL, label: 'Tudo ocupado' };
  if (occupancy.open < 2 || occupancy.taken / occupancy.open < HIGH_DEMAND_SHARE) return undefined;
  return { date: params.day, kind: TIMELINE_MARKER_KIND.HIGH_DEMAND, label: `Procura alta: ${occupancy.taken} de ${occupancy.open} unidades ocupadas` };
}

function markersOfDay(params: { readonly day: string } & BuildMarkersParams): TimelineMarkerView[] {
  const { day } = params;
  const { commemorative } = occasionOf({ isoDate: day, calendar: params.calendar });
  const seasons = (params.seasons ?? []).filter((season) => day >= season.startsOn && day <= season.endsOn)
    .map((season) => ({ date: day, kind: TIMELINE_MARKER_KIND.SEASON, label: `Temporada: ${season.name}` }));
  const candidates = [
    holidayMarker({ day, calendar: params.calendar }),
    commemorative ? { date: day, kind: TIMELINE_MARKER_KIND.HIGH_DEMAND, label: commemorative } : undefined,
    demandMarker({ day, occupancy: params.occupancyByDay?.get(day) }),
    ...seasons,
  ];
  return candidates.filter((marker): marker is TimelineMarkerView => marker !== undefined);
}

/**
 * Pure: what makes each day of the window special, sorted so the strongest comes first (the grid paints the day with it).
 * Holidays (national; the company's own), feriadão bridge days, Réveillon-like dates, the company's seasons, optional points it
 * does not count, and the days its own bookings fill (high demand / full).
 */
export function buildDayMarkers(params: BuildMarkersParams): TimelineMarkerView[] {
  const days = eachDay(params);
  const all = [
    ...days.flatMap((day) => markersOfDay({ ...params, day })),
    ...optionalMarkers({ days, calendar: params.calendar }),
    ...longWeekendMarkers(params),
  ];
  const unique = new Map(all.map((marker) => [`${marker.date}|${marker.kind}|${marker.label}`, marker]));
  return [...unique.values()].sort((left, right) => left.date.localeCompare(right.date) || MARKER_PRIORITY[left.kind] - MARKER_PRIORITY[right.kind]);
}
