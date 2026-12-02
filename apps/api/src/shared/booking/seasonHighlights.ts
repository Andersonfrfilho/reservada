// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The season notice shown as a highlight on the site, pure: the site uses it with the calendar the API already serves.
import { shiftIsoDate } from './packageBookingRules';
import type { BookingSeason } from './stayRules.types';

export const DEFAULT_SEASON_NOTICE_DAYS = 60;

export type SeasonHighlight = {
  readonly seasonId: string;
  readonly name: string;
  readonly notice: string;
  readonly campaignLine: string;
  readonly startsOn: string;
  readonly endsOn: string;
};

// A season is highlighted while today is not past its end and it starts within `leadDays` (a running season counts); seasons with neither a notice nor a campaign line have nothing to say.
// `packageId` limits to the seasons that cover that lodging package (a season without packages covers every lodging package).
export function upcomingSeasonHighlights(params: {
  readonly seasons: readonly BookingSeason[]; readonly today: string; readonly leadDays?: number | undefined; readonly packageId?: string | undefined;
}): SeasonHighlight[] {
  const horizon = shiftIsoDate(params.today, params.leadDays ?? DEFAULT_SEASON_NOTICE_DAYS);
  return params.seasons
    .filter((season) => season.isActive && (season.notice !== '' || season.campaignLine !== '') && season.endsOn >= params.today && season.startsOn <= horizon
      && (params.packageId === undefined || season.packageIds.length === 0 || season.packageIds.includes(params.packageId)))
    .sort((left, right) => left.startsOn.localeCompare(right.startsOn))
    .map((season) => ({ seasonId: season.id, name: season.name, notice: season.notice, campaignLine: season.campaignLine, startsOn: season.startsOn, endsOn: season.endsOn }));
}
