// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import type { PackageView } from '@/modules/catalog/packages.service';
import { periodOf } from '@/modules/whatsapp/flows/packageFit';
import type { ReservationKind } from '@/modules/reservations/reservation.types';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { isStartAllowed, maximumGuestsOf, shiftIsoDate } from '@/shared/booking/packageBookingRules';
import { PRICING_MODE } from '@/shared/booking/packageDetails.types';

const DAYS_PER_WEEK = 7;
const MAXIMUM_WEEKS_WALKED = 80;
const DEFAULT_GUEST_LIMIT = 4;
const DEFAULT_NIGHTS = 2;

export type DemoStay = {
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly priceOptionKey: string | null;
};

export type FindDemoStayParams = {
  readonly reservationsService: ReservationsService;
  readonly tenantId: string;
  // Undefined = no package (a table, or a company without packages): no rule applies.
  readonly item: PackageView | undefined;
  readonly kind: ReservationKind;
  // First candidate day; the search walks away from it (forward in the future, backward in the past).
  readonly startIso: string;
  readonly direction: 1 | -1;
  readonly index: number;
  // True for a stay that will be confirmed: its units must be free on the days, walking week by week until they are.
  readonly mustBeFree: boolean;
};

export function pickDemoGuests(params: { readonly item: PackageView | undefined; readonly index: number }): number {
  const wanted = 2 + (params.index % 3);
  if (!params.item) return Math.min(DEFAULT_GUEST_LIMIT, wanted);
  const { booking } = params.item.details;
  const limit = maximumGuestsOf({ rules: booking, capacityLimit: parseGuestLimit(params.item.capacity), pricing: params.item.details.pricing }) ?? DEFAULT_GUEST_LIMIT;
  return Math.min(limit, Math.max(booking.minGuests ?? 1, wanted));
}

function pickPriceOption(params: { readonly item: PackageView | undefined; readonly index: number }): string | null {
  const pricing = params.item?.details.pricing;
  if (!pricing || pricing.mode !== PRICING_MODE.PROFILE || pricing.profiles.length === 0) return null;
  return pricing.profiles[params.index % pricing.profiles.length]?.key ?? null;
}

function alignToStartDay(params: { readonly item: PackageView | undefined; readonly isoDate: string; readonly direction: 1 | -1 }): string {
  if (!params.item) return params.isoDate;
  let candidate = params.isoDate;
  for (let step = 0; step < DAYS_PER_WEEK && !isStartAllowed(params.item.details.booking, candidate); step += 1) candidate = shiftIsoDate(candidate, params.direction);
  return candidate;
}

// One day past the last held day, so a package that also holds its departure day is covered too.
async function areUnitsFree(params: FindDemoStayParams & { readonly item: PackageView; readonly period: { readonly checkIn: string; readonly checkOut: string | null } }): Promise<boolean> {
  const { period } = params;
  const ranges = await params.reservationsService.listBookedRanges({
    tenantId: params.tenantId, packageId: params.item.id, from: period.checkIn, to: shiftIsoDate(period.checkOut ?? period.checkIn, 1),
  });
  return ranges.length === 0;
}

// A slot the package rules accept (allowed start weekday, fixed length, a group inside its limits, an occupancy profile when
// it has them) and, when the booking will be confirmed, whose units no other confirmed booking holds.
export async function findDemoStay(params: FindDemoStayParams): Promise<DemoStay> {
  const { item, kind } = params;
  const guests = pickDemoGuests(params);
  let candidate = alignToStartDay({ item, isoDate: params.startIso, direction: params.direction });
  for (let week = 0; week < MAXIMUM_WEEKS_WALKED; week += 1) {
    const typedEnd = kind === 'lodging' ? shiftIsoDate(candidate, DEFAULT_NIGHTS + (params.index % 2)) : undefined;
    const period = item && kind !== 'restaurant' ? periodOf({ item, checkIn: candidate, checkOut: typedEnd }) : { checkIn: candidate, checkOut: typedEnd ?? null };
    const isFree = !params.mustBeFree || !item || await areUnitsFree({ ...params, item, period });
    if (isFree) return { ...period, guests, priceOptionKey: pickPriceOption({ item, index: params.index }) };
    candidate = shiftIsoDate(candidate, params.direction * DAYS_PER_WEEK);
  }
  throw new Error(`no free slot found for a demo booking (${kind}, ${MAXIMUM_WEEKS_WALKED} weeks walked)`);
}
