// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { AgendaOverviewEntry, TimelineDayOccupancy, TimelineMarkerKind, TimelineMarkerRow } from '@/api/reservationTimelineApi';

const MILLISECONDS_PER_DAY = 86_400_000;
const MILLISECONDS_PER_MINUTE = 60_000;
const URGENT_HOURS = 6;
const WEEKDAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

// Legend of the day colours, strongest first (the grid paints a day with its first marker).
export const DAY_KINDS: readonly { readonly kind: TimelineMarkerKind; readonly label: string; readonly hint: string }[] = [
  { kind: 'holiday', label: 'Feriado nacional', hint: 'Feriado em todo o país.' },
  { kind: 'local-holiday', label: 'Feriado da cidade', hint: 'Feriado municipal, estadual ou da empresa, cadastrado em Empresa > Feriados.' },
  { kind: 'full', label: 'Tudo ocupado', hint: 'Todas as unidades abertas já têm reserva (inclusive aguardando pagamento) nesse dia.' },
  { kind: 'high-demand', label: 'Procura alta', hint: 'A partir de 70% das unidades ocupadas, e datas como o Réveillon.' },
  { kind: 'long-weekend', label: 'Feriadão', hint: 'Dias que um feriado junta ao fim de semana, com a ponte.' },
  { kind: 'season', label: 'Temporada', hint: 'Período especial cadastrado no Calendário de hospedagem.' },
  { kind: 'optional-holiday', label: 'Ponto facultativo', hint: 'Carnaval e Corpus Christi que a empresa não conta como feriado: muita gente folga.' },
];

export type PeriodOccupancy = { readonly takenNights: number; readonly openNights: number; readonly rate: number | undefined };

// Unit-nights taken over unit-nights open in the visible period.
export function periodOccupancy(days: readonly TimelineDayOccupancy[]): PeriodOccupancy {
  const takenNights = days.reduce((total, day) => total + day.taken, 0);
  const openNights = days.reduce((total, day) => total + day.open, 0);
  return { takenNights, openNights, rate: openNights === 0 ? undefined : takenNights / openNights };
}

export type SpecialDate = { readonly date: string; readonly markers: readonly TimelineMarkerRow[] };

const SEASON_KIND: TimelineMarkerKind = 'season';

// One entry per day that has something to say, in date order (markers keep the server's order: strongest first).
// Seasons cover long stretches: they come apart, as ranges (`seasonRanges`), so they never flood the list.
export function specialDates(markers: readonly TimelineMarkerRow[]): SpecialDate[] {
  const byDate = new Map<string, TimelineMarkerRow[]>();
  for (const marker of markers.filter((item) => item.kind !== SEASON_KIND)) byDate.set(marker.date, [...(byDate.get(marker.date) ?? []), marker]);
  return [...byDate.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, dayMarkers]) => ({ date, markers: dayMarkers }));
}

export type SeasonRange = { readonly label: string; readonly start: string; readonly end: string };

// Consecutive days of the same season in the window become one range (`end` = its last day shown).
export function seasonRanges(markers: readonly TimelineMarkerRow[]): SeasonRange[] {
  const ranges: SeasonRange[] = [];
  const sorted = markers.filter((item) => item.kind === SEASON_KIND).sort((left, right) => left.label.localeCompare(right.label) || left.date.localeCompare(right.date));
  for (const marker of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && last.label === marker.label && daysBetween({ from: last.end, to: marker.date }) === 1) ranges[ranges.length - 1] = { ...last, end: marker.date };
    else ranges.push({ label: marker.label, start: marker.date, end: marker.date });
  }
  return ranges.sort((left, right) => left.start.localeCompare(right.start));
}

export function countDaysOfKinds(params: { readonly markers: readonly TimelineMarkerRow[]; readonly kinds: readonly TimelineMarkerKind[] }): number {
  return new Set(params.markers.filter((marker) => params.kinds.includes(marker.kind)).map((marker) => marker.date)).size;
}

function dayAndMonth(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

// "qui 25/12"
export function describeShortDate(isoDate: string): string {
  return `${WEEKDAY_SHORT[new Date(`${isoDate}T12:00:00Z`).getUTCDay()] ?? ''} ${dayAndMonth(isoDate)}`;
}

export function daysBetween(params: { readonly from: string; readonly to: string }): number {
  return Math.round((Date.parse(`${params.to}T00:00:00Z`) - Date.parse(`${params.from}T00:00:00Z`)) / MILLISECONDS_PER_DAY);
}

// "25/12 a 27/12 · 2 noites" (check-out day, as everywhere else).
export function describeStay(entry: Pick<AgendaOverviewEntry, 'checkIn' | 'checkOut'>): string {
  const nights = daysBetween({ from: entry.checkIn, to: entry.checkOut });
  return `${dayAndMonth(entry.checkIn)} a ${dayAndMonth(entry.checkOut)} · ${nights} ${nights === 1 ? 'noite' : 'noites'}`;
}

// "Hoje", "Amanhã" or "qui 25/12".
export function describeRelativeDay(params: { readonly date: string; readonly today: string }): string {
  const days = daysBetween({ from: params.today, to: params.date });
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  return describeShortDate(params.date);
}

// "expira em 3 h 20 min" / "expira em 2 dias" / "prazo vencido".
export function describeHoldDeadline(params: { readonly holdExpiresAt: string | null; readonly now: number }): { readonly text: string; readonly isUrgent: boolean } {
  if (!params.holdExpiresAt) return { text: 'sem prazo', isUrgent: false };
  const minutes = Math.floor((Date.parse(params.holdExpiresAt) - params.now) / MILLISECONDS_PER_MINUTE);
  if (minutes <= 0) return { text: 'prazo vencido', isUrgent: true };
  if (minutes < 60) return { text: `expira em ${minutes} min`, isUrgent: true };
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return { text: `expira em ${hours} h${rest > 0 ? ` ${rest} min` : ''}`, isUrgent: hours < URGENT_HOURS };
  return { text: `expira em ${Math.floor(hours / 24)} dias`, isUrgent: false };
}

const PORTAL_NAMES: Readonly<Record<string, string>> = { beds24: 'Beds24', booking: 'Booking.com', airbnb: 'Airbnb', expedia: 'Expedia' };

export function describePortal(externalSource: string | null): string {
  if (!externalSource) return 'Portal';
  return PORTAL_NAMES[externalSource.toLowerCase()] ?? externalSource;
}
