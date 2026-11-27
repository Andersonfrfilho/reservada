// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { applyFixedLength, isStartAllowed } from '../../../api/src/shared/booking/packageBookingRules';
import { crossesBlockedDays, type BlockedDays } from './bookedNights';
import type { Offer } from './offer.types';
import { parseIso, toIso } from './stayDates';

// What the calendar needs from the package rules: which days can be a start, and the end a fixed length implies.
export type StartRule = {
  readonly isAllowed: (date: Date) => boolean;
  readonly endFor?: (start: Date) => Date | undefined;
  readonly summary: string;
};

function hasRules(offer: Offer): boolean {
  const booking = offer.details?.booking;
  return booking !== undefined && (booking.startWeekdays.length > 0 || booking.nights !== null || booking.eventDays !== null);
}

// Undefined when the package has no start rule (the calendar behaves as before). A start whose whole period would
// cross a held day is not offered either: the fixed length is not the guest's to change.
export function buildStartRule(params: { readonly offer: Offer | undefined; readonly blocked: BlockedDays }): StartRule | undefined {
  const { offer, blocked } = params;
  if (offer === undefined || offer.details === undefined || offer.packageCategory === undefined || !hasRules(offer)) return undefined;
  const rules = offer.details.booking;
  const kind = offer.packageCategory;
  const isFixed = kind === 'lodging' ? rules.nights !== null : rules.eventDays !== null;
  const endFor = (start: Date): Date | undefined => {
    const period = applyFixedLength({ rules, kind, checkIn: toIso(start), checkOut: null });
    return period.checkOut === null ? undefined : parseIso(period.checkOut);
  };
  const isInclusive = kind === 'event' || offer.holdsCheckoutDay === true;
  return {
    isAllowed: (date) => isStartAllowed(rules, toIso(date))
      && (!isFixed || !crossesBlockedDays({ checkIn: date, checkOut: endFor(date), blocked, isInclusive })),
    ...(isFixed ? { endFor } : {}),
    summary: rules.startWeekdays.length > 0 ? 'Só os dias em que o pacote começa ficam livres no calendário.' : '',
  };
}
