// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import { ValidationError } from '@/shared/errors/AppError';
import { findCalendarOrUndefined, type HolidayCalendarProvider } from '@/modules/holidays/holidayCalendar.provider';
import type { PackageCategory, PackagesService, PackageView } from '@/modules/catalog/packages.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import { lowestPriceCents, matchProfile, type PartyComposition } from '@/shared/booking/packageBookingRules';
import { priceStay } from '@/shared/booking/stayPricing';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

import type { ConversationsService } from '../conversations.service';
import { readNumber, readText } from '../flows/flowContext';
import { fitsRequest, isPackageFree } from '../flows/packageFit';
import { buildPackageOfferText, type OfferedPackage, type OfferRequest } from './packageOfferText';

// Every active package of the kind, the ones that take the group on the dates first (`fits`); the text holds only the selected ones.
export type OfferCandidate = OfferedPackage & { readonly fits: boolean };
export type PackageOfferView = { readonly text: string; readonly packages: readonly OfferCandidate[]; readonly selectedIds: readonly string[]; readonly request: OfferRequest };

type Context = Record<string, unknown>;

export type PackageOfferServiceDependencies = {
  readonly database: Database;
  readonly packagesService: PackagesService;
  readonly reservationsService: ReservationsService;
  readonly conversationsService: ConversationsService;
  readonly siteUrl: string;
  // Absent, no night is a holiday.
  readonly holidayCalendars?: Pick<HolidayCalendarProvider, 'calendarForRange'> | undefined;
};

function requestOf(context: Context): OfferRequest {
  return {
    checkIn: readText(context, 'checkIn'), checkOut: readText(context, 'checkOut'),
    adults: readNumber(context, 'adults'), children: readNumber(context, 'children'),
  };
}

function guestsOf(context: Context, request: OfferRequest): number | undefined {
  if (request.adults !== undefined) return request.adults + (request.children ?? 0);
  return readNumber(context, 'guests');
}

async function estimateOf(params: {
  readonly item: PackageView; readonly request: OfferRequest; readonly party: PartyComposition | undefined; readonly calendar: StayCalendar;
  readonly holidayCalendars: PackageOfferServiceDependencies['holidayCalendars']; readonly tenantId: string;
}): Promise<number | undefined> {
  const { item, request } = params;
  if (!request.checkIn) return undefined;
  const target = stayTargetOf(item);
  const resolution = resolveStayRules({ target, date: request.checkIn, calendar: params.calendar });
  const period = resolveStayPeriod({ target, calendar: params.calendar, checkIn: request.checkIn, checkOut: request.checkOut ?? null, resolution });
  const optionKey = params.party ? matchProfile({ pricing: resolution.pricing, party: params.party })?.key ?? null : null;
  const holidays = await findCalendarOrUndefined({ provider: params.holidayCalendars, tenantId: params.tenantId, from: period.checkIn, to: period.checkOut ?? period.checkIn });
  try {
    return priceStay({
      pricing: resolution.pricing, isSeasonal: resolution.pricing !== item.details.pricing, holidayRule: resolution.pricing.holiday ?? item.details.pricing.holiday,
      kind: item.category, checkIn: period.checkIn, checkOut: period.checkOut, optionKey, baseNights: item.details.booking.nights, basePriceCents: item.priceCents, calendar: holidays,
      ...(params.party ? { party: params.party } : {}),
    })?.subtotalCents;
  } catch (error) {
    // A stay the pricing refuses (past its cap) only loses its own estimate; the other packages keep theirs.
    if (error instanceof ValidationError) return undefined;
    throw error;
  }
}

// "Ainda não sei": the packages that take the group on the dates the robot collected, for the team to send in one tap.
export class PackageOfferService {
  constructor(private readonly dependencies: PackageOfferServiceDependencies) {}

  async build(params: { readonly tenantId: string; readonly conversationId: string; readonly packageIds?: readonly string[] | undefined }): Promise<PackageOfferView> {
    const { database, packagesService, reservationsService } = this.dependencies;
    const context = await this.dependencies.conversationsService.context(params);
    const category: PackageCategory = context['reservationKind'] === 'event' ? 'event' : 'lodging';
    const request = requestOf(context);
    const guests = guestsOf(context, request);
    const party = request.adults !== undefined ? { adults: request.adults, children: request.children ?? 0, hasPet: context['hasPet'] === 'yes' } : undefined;
    const [items, calendar] = await Promise.all([
      packagesService.list({ tenantId: params.tenantId, onlyActive: true, category }),
      loadStayCalendar({ executor: database, tenantId: params.tenantId }),
    ]);
    const fitsRules = items.map((item) => fitsRequest({ item, guests, checkIn: request.checkIn, checkOut: request.checkOut, calendar }));
    const free = await Promise.all(items.map((item, index) => (request.checkIn && fitsRules[index]
      ? isPackageFree({ reservationsService, tenantId: params.tenantId, item, checkIn: request.checkIn, checkOut: request.checkOut, calendar })
      : Promise.resolve(fitsRules[index] === true))));
    const estimates = await Promise.all(items.map((item, index) => (free[index]
      ? estimateOf({ item, request, party, calendar, holidayCalendars: this.dependencies.holidayCalendars, tenantId: params.tenantId }) : Promise.resolve(undefined))));
    const candidates = items.map((item, index): OfferCandidate => ({
      id: item.id, name: item.name, url: new URL(`detalhe?id=${encodeURIComponent(item.id)}`, this.dependencies.siteUrl).toString(),
      estimateCents: estimates[index],
      fromCents: lowestPriceCents({ pricing: item.details.pricing, basePriceCents: item.priceCents }),
      fits: free[index] === true,
    }));
    const packages = [...candidates.filter((item) => item.fits), ...candidates.filter((item) => !item.fits)];
    const wanted = params.packageIds ? new Set(params.packageIds) : undefined;
    const selected = packages.filter((item) => (wanted ? wanted.has(item.id) : item.fits));
    return { request, packages, selectedIds: selected.map((item) => item.id), text: buildPackageOfferText({ request, packages: selected }) };
  }
}
