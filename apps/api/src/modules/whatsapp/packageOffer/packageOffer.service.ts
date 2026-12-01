// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import type { PackageCategory, PackagesService, PackageView } from '@/modules/catalog/packages.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { stayTargetOf } from '@/modules/stayRules/stayTarget';
import { estimatePrice, lowestPriceCents, matchProfile, type PartyComposition } from '@/shared/booking/packageBookingRules';
import { resolveStayPeriod, resolveStayRules } from '@/shared/booking/stayRules';
import type { StayCalendar } from '@/shared/booking/stayRules.types';

import type { ConversationsService } from '../conversations.service';
import { readNumber, readText } from '../flows/flowContext';
import { fitsRequest, isPackageFree } from '../flows/packageFit';
import { buildPackageOfferText, type OfferedPackage, type OfferRequest } from './packageOfferText';

export type PackageOfferView = { readonly text: string; readonly packages: readonly OfferedPackage[]; readonly request: OfferRequest };

type Context = Record<string, unknown>;

export type PackageOfferServiceDependencies = {
  readonly database: Database;
  readonly packagesService: PackagesService;
  readonly reservationsService: ReservationsService;
  readonly conversationsService: ConversationsService;
  readonly siteUrl: string;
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

function estimateOf(params: { readonly item: PackageView; readonly request: OfferRequest; readonly party: PartyComposition | undefined; readonly calendar: StayCalendar }): number | undefined {
  const { item, request } = params;
  if (!request.checkIn) return undefined;
  const target = stayTargetOf(item);
  const resolution = resolveStayRules({ target, date: request.checkIn, calendar: params.calendar });
  const period = resolveStayPeriod({ target, calendar: params.calendar, checkIn: request.checkIn, checkOut: request.checkOut ?? null, resolution });
  const optionKey = params.party ? matchProfile({ pricing: resolution.pricing, party: params.party })?.key ?? null : null;
  return estimatePrice({
    pricing: resolution.pricing, kind: item.category, checkIn: period.checkIn, checkOut: period.checkOut, optionKey,
    baseNights: item.details.booking.nights, ...(params.party ? { party: params.party } : {}),
  })?.totalCents;
}

// "Ainda não sei": the packages that take the group on the dates the robot collected, for the team to send in one tap.
export class PackageOfferService {
  constructor(private readonly dependencies: PackageOfferServiceDependencies) {}

  async build(params: { readonly tenantId: string; readonly conversationId: string }): Promise<PackageOfferView> {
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
    const fitting = items.filter((item) => fitsRequest({ item, guests, checkIn: request.checkIn, checkOut: request.checkOut, calendar }));
    const free = request.checkIn
      ? await Promise.all(fitting.map((item) => isPackageFree({ reservationsService, tenantId: params.tenantId, item, checkIn: request.checkIn ?? '', checkOut: request.checkOut, calendar })))
      : fitting.map(() => true);
    const packages = fitting.filter((_item, index) => free[index]).map((item) => ({
      id: item.id, name: item.name, url: new URL(`detalhe?id=${encodeURIComponent(item.id)}`, this.dependencies.siteUrl).toString(),
      estimateCents: estimateOf({ item, request, party, calendar }),
      fromCents: lowestPriceCents({ pricing: item.details.pricing, basePriceCents: item.priceCents }),
    }));
    return { request, packages, text: buildPackageOfferText({ request, packages }) };
  }
}
