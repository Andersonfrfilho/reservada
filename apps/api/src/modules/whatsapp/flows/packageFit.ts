// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { guestLimitOfPackage } from '@/modules/catalog/packageCapacity';
import type { PackageCategory, PackageView } from '@/modules/catalog/packages.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import {
  describeSchedule, describeWeekdays, lowestPriceCents, shiftIsoDate,
} from '@/shared/booking/packageBookingRules';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import type { StayCalendar, StayPeriod } from '@/shared/booking/stayRules.types';
import { PRICING_MODE } from '@/shared/booking/packageDetails.types';
import { formatMoney } from '@/shared/text/formatters';
import { stripMarkdownLinks } from '@/shared/text/stripMarkdownLinks';

const AMENITIES_PREVIEW = 8;

// The package rules (spec 006) and the company calendar read by the bot: a package is offered only for a group, a start day
// and dates it takes (season, day off, blocked dates), and only when its units are free on those days (the database still
// guards the confirmation).
export function fitsRequest(params: {
  readonly item: PackageView; readonly guests: number | undefined; readonly checkIn: string | undefined; readonly checkOut?: string | undefined; readonly calendar: StayCalendar;
}): boolean {
  const { item, guests, checkIn } = params;
  const limit = guestLimitOfPackage(item);
  if (guests !== undefined && limit !== undefined && guests > limit) return false;
  const minimum = item.details.booking.minGuests;
  if (guests !== undefined && minimum !== null && guests < minimum && item.details.booking.allowsSmallerParty !== true) return false;
  return checkIn === undefined || stayPeriodOf({ ...params, checkIn }).violation === undefined;
}

export function stayPeriodOf(params: { readonly item: PackageView; readonly checkIn: string; readonly checkOut?: string | undefined; readonly calendar: StayCalendar }): StayPeriod {
  return resolveStayPeriod({ target: stayTargetOf(params.item), calendar: params.calendar, checkIn: params.checkIn, checkOut: params.checkOut ?? null });
}

export function periodOf(params: { readonly item: PackageView; readonly checkIn: string; readonly checkOut: string | undefined; readonly calendar: StayCalendar }): { readonly checkIn: string; readonly checkOut: string | null } {
  const { checkIn, checkOut } = stayPeriodOf(params);
  return { checkIn, checkOut };
}

export async function isPackageFree(params: {
  readonly reservationsService: ReservationsService; readonly tenantId: string; readonly item: PackageView; readonly checkIn: string; readonly checkOut: string | undefined; readonly calendar: StayCalendar;
}): Promise<boolean> {
  const period = periodOf(params);
  const lastDay = period.checkOut ?? period.checkIn;
  const to = params.item.category === 'lodging' && period.checkOut !== null ? lastDay : shiftIsoDate(lastDay, 1);
  if (to <= period.checkIn) return true;
  const ranges = await params.reservationsService.listBookedRanges({ tenantId: params.tenantId, packageId: params.item.id, from: period.checkIn, to });
  return ranges.length === 0;
}

// "A partir de R$ 2.100" when the price changes by day or profile; the plain price otherwise.
export function describeFromPrice(params: { readonly item: PackageView; readonly quoteOnlyText: string }): string {
  const { item } = params;
  const lowest = lowestPriceCents({ pricing: item.details.pricing, basePriceCents: item.priceCents });
  if (lowest === null) return params.quoteOnlyText;
  const price = item.details.pricing.mode === PRICING_MODE.FIXED ? formatMoney(lowest) : `a partir de ${formatMoney(lowest)}`;
  return item.priceNote ? `${price} · ${item.priceNote}` : price;
}

function describePriceTable(item: PackageView): string[] {
  const { pricing } = item.details;
  if (pricing.mode === PRICING_MODE.PROFILE) return pricing.profiles.map((profile) => `• ${profile.label}: ${formatMoney(profile.priceCents)}`);
  if (pricing.mode === PRICING_MODE.WEEKDAY) {
    return pricing.weekdayPrices.map((band) => `• ${band.label || describeWeekdays(band.weekdays)}: ${formatMoney(band.priceCents)}${item.category === 'lodging' ? ' a diária' : ' por dia'}`);
  }
  return [];
}

// Lines about days, times, parking, prices and content, in the bot's package card.
export function describeRuleLines(params: { readonly item: PackageView; readonly category: PackageCategory }): string[] {
  const { item } = params;
  const { booking, content } = item.details;
  const schedule = describeSchedule({ rules: booking, kind: params.category });
  const days = booking.startWeekdays.length > 0 && booking.startWeekdays.length < 7 && !(booking.nights !== null && booking.startWeekdays.length === 1)
    ? `📅 ${params.category === 'lodging' ? 'Entrada' : 'Disponível'}: ${describeWeekdays(booking.startWeekdays)}` : '';
  const amenities = content.amenities.slice(0, AMENITIES_PREVIEW).map((amenity) => amenity.label).join(' · ');
  return [
    ...(schedule ? [`🕒 ${schedule}`] : []),
    ...(days ? [days] : []),
    ...(booking.parkingSpots !== null ? [`🚗 Estacionamento para ${booking.parkingSpots} carros`] : []),
    ...describePriceTable(item),
    ...(amenities ? ['', amenities] : []),
    ...(content.inclusions.length > 0 ? ['', '*Incluso*', ...content.inclusions.map((inclusion) => `✔️ ${inclusion}`)] : []),
    ...content.notes.map((note) => `\n_${note.title ? `${note.title}: ` : ''}${stripMarkdownLinks(note.text)}_`),
  ];
}

// The start days for an arrival on `checkIn` (a season's own days), or the package's.
export function startDaysText(params: { readonly item: PackageView; readonly calendar: StayCalendar; readonly checkIn: string }): string {
  return describeWeekdays(resolveStayRules({ target: stayTargetOf(params.item), date: params.checkIn, calendar: params.calendar }).rules.startWeekdays);
}
