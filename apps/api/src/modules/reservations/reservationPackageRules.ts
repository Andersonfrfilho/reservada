// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { and, eq, isNull } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import { readPackageDetails } from '@/modules/catalog/packageDetails.schema';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import {
  describeProfileExtras, estimatePrice, findBookingViolation, hasAutomaticProfiles, maximumGuestsOf, PROFILE_NO_MATCH_MESSAGE, quoteProfile,
} from '@/shared/booking/packageBookingRules';
import { isBabyAge } from '@/shared/booking/partyAges';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import { PRICING_MODE, type PackagePricing } from '@/shared/booking/packageDetails.types';
import { ValidationError } from '@/shared/errors/AppError';

import type { ReservationInput } from './reservation.types';

export type PreparedPackageBooking = {
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly priceOptionKey: string | null;
  readonly priceOptionLabel: string | null;
  readonly estimatedPriceCents: number | null;
};

// A package whose profiles carry match rules never trusts the client's choice: the profile comes from the party (and the pet),
// and a party no profile takes is refused. Otherwise the guest's own choice stands.
function resolveOption(params: { readonly pricing: PackagePricing; readonly input: ReservationInput }): { readonly optionKey: string | null; readonly extraCents: number; readonly extraNote: string } {
  const { pricing, input } = params;
  if (!hasAutomaticProfiles(pricing)) return { optionKey: input.priceOptionKey ?? null, extraCents: 0, extraNote: '' };
  const previous = pricing.profiles.find((profile) => profile.key === input.priceOptionKey);
  const hasPet = input.hasPet ?? previous?.match?.requiresPet === true;
  const babies = input.childrenAges?.filter(isBabyAge).length;
  const quote = quoteProfile({ pricing, party: { adults: input.adults ?? input.guests, children: input.children ?? 0, hasPet, ...(babies === undefined ? {} : { babies }) } });
  if (!quote) throw new ValidationError(PROFILE_NO_MATCH_MESSAGE, { field: 'guests' });
  return { optionKey: quote.profile.key, extraCents: quote.extraCents, extraNote: describeProfileExtras({ quote }) };
}

// The package rules (spec 006) and the company calendar applied to a request from any channel: fixed length (or a season's
// end weekday) snaps the end date, a start day, a day off, a closed date or a group the package does not take is refused (400), the occupancy profile must be one of the package's, and the estimate
// is computed. A request without a package (or a table) passes through untouched.
// A quote request asks for a price, not for held dates: the dates stay as typed and no rule refuses it.
export async function preparePackageBooking(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly input: ReservationInput; readonly isQuote?: boolean;
}): Promise<PreparedPackageBooking> {
  const { input } = params;
  const untouched = { packageName: null, checkIn: input.checkIn, checkOut: input.checkOut, priceOptionKey: null, priceOptionLabel: null, estimatedPriceCents: null };
  if (!input.packageId) return untouched;
  const [row] = await params.executor.select({ id: products.id, name: products.name, attributes: products.attributes, priceInCents: products.priceInCents }).from(products)
    .where(and(eq(products.companyId, params.tenantId), eq(products.id, input.packageId), isNull(products.deletedAt)));
  if (!row) throw new ValidationError('Pacote não encontrado');
  if (input.kind === 'restaurant' || params.isQuote === true) return { ...untouched, packageName: row.name };
  const details = readPackageDetails(row.attributes?.['details']);
  const capacity = row.attributes?.['capacity'];
  const capacityLimit = typeof capacity === 'string' || typeof capacity === 'number' ? parseGuestLimit(String(capacity)) : undefined;
  const limit = maximumGuestsOf({ rules: details.booking, capacityLimit, pricing: details.pricing });
  if (limit !== undefined && input.guests > limit) throw new ValidationError(`O pacote ${row.name} comporta até ${limit} pessoas`, { field: 'guests' });
  const violation = findBookingViolation({ rules: { ...details.booking, startWeekdays: [] }, kind: input.kind, checkIn: input.checkIn, guests: input.guests, packageName: row.name });
  if (violation) throw new ValidationError(violation, { field: 'guests' });
  // Days and length come from the company calendar over the package (season, staff day off, blocked dates: `stayRules.ts`).
  const calendar = await loadStayCalendar({ executor: params.executor, tenantId: params.tenantId });
  const target = { packageId: row.id, packageName: row.name, kind: input.kind, details };
  const resolution = resolveStayRules({ target, date: input.checkIn, calendar });
  const period = resolveStayPeriod({ target, calendar, checkIn: input.checkIn, checkOut: input.checkOut, resolution });
  if (period.violation) throw new ValidationError(period.violation, { field: 'checkIn' });
  const dates = { checkIn: period.checkIn, checkOut: period.checkOut };
  const pricing = resolution.pricing;
  const { optionKey, extraCents, extraNote } = resolveOption({ pricing, input });
  if (optionKey !== null && (pricing.mode !== PRICING_MODE.PROFILE || !pricing.profiles.some((profile) => profile.key === optionKey))) {
    throw new ValidationError('Opção de hospedagem inválida para este pacote', { field: 'priceOptionKey' });
  }
  const estimate = estimatePrice({ pricing, kind: input.kind, ...dates, optionKey, extraCents, extraNote, baseNights: details.booking.nights });
  return {
    packageName: row.name, ...dates,
    priceOptionKey: estimate?.optionKey ?? null, priceOptionLabel: estimate?.optionLabel ?? null, estimatedPriceCents: estimate?.totalCents ?? null,
  };
}
