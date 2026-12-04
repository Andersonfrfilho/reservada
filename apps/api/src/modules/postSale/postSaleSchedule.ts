// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { addDaysToIso } from '@/shared/time/dates';

import { MILESTONE_ANCHOR, type MilestoneSettings, type PostSaleMilestone } from './postSale.constant';

// The instant of a local wall-clock time in a time zone (handles daylight saving by asking Intl for the zone's offset at that moment).
export function localInstant(params: { readonly isoDate: string; readonly time: string; readonly timeZone: string }): Date {
  const [year, month, day] = params.isoDate.split('-').map(Number);
  const [hour, minute] = params.time.split(':').map(Number);
  const guess = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
  const offsetAt = (instant: number): number => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: params.timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
    const asUtc = Date.UTC(Number(parts['year']), Number(parts['month']) - 1, Number(parts['day']), Number(parts['hour']), Number(parts['minute']));
    return asUtc - instant;
  };
  // Second pass: the offset at the first estimate, right across a daylight-saving change.
  return new Date(guess - offsetAt(guess - offsetAt(guess)));
}

// When a milestone of this stay goes out; a stay without a check-out (a day event) uses the check-in for both anchors.
export function milestoneRunAt(params: { readonly milestone: PostSaleMilestone; readonly settings: MilestoneSettings; readonly checkIn: string; readonly checkOut: string | null; readonly timeZone: string }): Date {
  const anchor = MILESTONE_ANCHOR[params.milestone] === 'check_out' ? params.checkOut ?? params.checkIn : params.checkIn;
  return localInstant({ isoDate: addDaysToIso({ isoDate: anchor, days: params.settings.dayOffset }), time: params.settings.time, timeZone: params.timeZone });
}
