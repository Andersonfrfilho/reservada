// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { loadStayCalendar } from '@/modules/stayRules/stayCalendar.repository';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService, type PackageView } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { ReservationChannel, ReservationKind, ReservationStatus, ReservationView } from '@/modules/reservations/reservation.types';
import { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import { RealtimeHub } from '@/infra/http/realtimeHub';

import type { Database } from '../connection';
import { reservations } from '../schema';
import { seedDemoCompanions } from './demoCompanions';
import { LOCAL_IP, MILLISECONDS_PER_DAY } from './demoData.constant';
import { buildDemoCustomers, type DemoPerson } from './demoPeople';
import { findDemoStay } from './demoStays';
import { AddonsService } from '@/modules/catalog/addons.service';
import { isAddonApplicable } from '@/shared/booking/addons';

const STATUS_NOTE: Readonly<Record<ReservationStatus, string>> = {
  pending: '', awaiting_payment: '', payment_confirming: '', confirmed: 'Confirmada pela recepção.', expired: 'Prazo de pagamento vencido.', refused: 'Datas indisponíveis nesta temporada.', cancelled: 'Cancelada a pedido do hóspede.',
};
const NOTES = ['', 'Chegada prevista no fim da tarde.', 'Comemoração de aniversário.', 'Viajando com criança pequena.', 'Prefere andar térreo.', ''] as const;
const CHANNELS: readonly ReservationChannel[] = ['site', 'whatsapp', 'panel', 'site', 'whatsapp'];
const TABLE_TIMES = ['12:30', '13:00', '19:30', '20:00'] as const;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';

type Spec = { readonly kind: ReservationKind; readonly status: ReservationStatus; readonly isFuture: boolean };

// Past ones in any status; future ones only refused/cancelled unless the caller asked for dates to be held.
function buildSpecs(isFutureBlocking: boolean): readonly Spec[] {
  const past = (kind: ReservationKind, status: ReservationStatus): Spec => ({ kind, status, isFuture: false });
  const future = (kind: ReservationKind, status: ReservationStatus): Spec => ({ kind, status, isFuture: true });
  const specs: Spec[] = [
    past('lodging', 'confirmed'), past('lodging', 'confirmed'), past('lodging', 'confirmed'), past('lodging', 'confirmed'), past('lodging', 'confirmed'),
    past('event', 'confirmed'), past('event', 'confirmed'), past('restaurant', 'confirmed'), past('restaurant', 'confirmed'), past('restaurant', 'confirmed'),
    past('lodging', 'cancelled'), past('event', 'cancelled'), past('restaurant', 'cancelled'), past('lodging', 'refused'), past('event', 'refused'), past('lodging', 'pending'),
    future('lodging', 'refused'), future('event', 'refused'), future('restaurant', 'refused'),
    future('lodging', 'cancelled'), future('event', 'cancelled'), future('restaurant', 'cancelled'),
  ];
  if (isFutureBlocking) {
    specs.push(future('lodging', 'confirmed'), future('lodging', 'confirmed'), future('event', 'confirmed'), future('restaurant', 'confirmed'),
      future('lodging', 'pending'), future('event', 'pending'), future('restaurant', 'pending'));
  }
  return specs;
}

const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);
const FUTURE_FIRST_DAY = 10;
const PAST_FIRST_DAY = 14;
const SPREAD_SLOTS = 8;

// Where the search for a package-valid slot starts: future ones spread over the next weeks, past ones over the last ones
// (far enough back that even a long fixed stay has ended).
function firstCandidateOffset(params: { readonly isFuture: boolean; readonly index: number }): number {
  const spread = params.index % SPREAD_SLOTS;
  return params.isFuture ? FUTURE_FIRST_DAY + spread * 3 : -(PAST_FIRST_DAY + spread * 5);
}

function pickPackage(params: { readonly packages: readonly PackageView[]; readonly kind: ReservationKind; readonly index: number }): PackageView | undefined {
  if (params.kind === 'restaurant') return undefined;
  const candidates = params.packages.filter((candidate) => candidate.category === params.kind);
  return candidates[params.index % Math.max(candidates.length, 1)];
}

export type DemoReservationsResult = { readonly views: readonly ReservationView[] };

async function applyOutcome(params: { readonly service: ReservationsService; readonly database: Database; readonly tenantId: string; readonly staffId: string; readonly view: ReservationView; readonly status: ReservationStatus; readonly checkIn: Date; readonly isFuture: boolean; readonly index: number }): Promise<ReservationView> {
  const { view, status } = params;
  const decided = status === 'pending' ? view : await params.service.setStatus({ tenantId: params.tenantId, actorId: params.staffId, ip: LOCAL_IP, reservationId: view.id, status, note: STATUS_NOTE[status] });
  const createdAt = params.isFuture ? new Date(Date.now() - ((params.index % 6) + 1) * MILLISECONDS_PER_DAY) : new Date(params.checkIn.getTime() - 14 * MILLISECONDS_PER_DAY);
  await params.database.update(reservations).set({ createdAt, updatedAt: new Date(Math.min(Date.now(), createdAt.getTime() + MILLISECONDS_PER_DAY)) }).where(eq(reservations.id, view.id));
  return decided;
}

// A couple of lodging stays celebrate a birthday and take the company's occasion add-on, when it has one (otherwise nothing is marked).
function demoCelebrationOf(params: { readonly addonId: string | undefined; readonly kind: ReservationKind; readonly index: number; readonly checkIn: string }): { readonly occasionKind: 'birthday'; readonly addonIds: string[]; readonly bookerBirthDate: string } | Record<string, never> {
  if (params.addonId === undefined || params.kind !== 'lodging' || params.index % 5 !== 0) return {};
  // The day after check-in, so the panel shows the "birthday during the stay" highlight.
  return { occasionKind: 'birthday', addonIds: [params.addonId], bookerBirthDate: `1988-${new Date(Date.parse(`${params.checkIn}T12:00:00Z`) + MILLISECONDS_PER_DAY).toISOString().slice(5, 10)}` };
}

const DEMO_CHILD_AGES = [3, 7, 10, 5, 12] as const;

// Some groups of three or more come with one child, so the panel, the exports and the site show both shapes.
function demoPartyOf(params: { readonly guests: number; readonly index: number }): { readonly adults: number; readonly children: number; readonly childrenAges: number[] } {
  const hasChild = params.guests >= 3 && params.index % 3 === 1;
  return hasChild
    ? { adults: params.guests - 1, children: 1, childrenAges: [DEMO_CHILD_AGES[params.index % DEMO_CHILD_AGES.length] ?? 6] }
    : { adults: params.guests, children: 0, childrenAges: [] };
}

export async function seedDemoReservations(params: { readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined; readonly isFutureBlocking: boolean }): Promise<DemoReservationsResult> {
  const { database, tenantId } = params;
  const service = new ReservationsService(database, new ContactsRepository(), new RealtimeHub());
  const packages = await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true });
  const people: readonly DemoPerson[] = buildDemoCustomers();
  const occasionAddon = (await new AddonsService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true }))
    .find((addon) => addon.rules.occasionKinds.length > 0 && isAddonApplicable(addon, { category: 'lodging', occasionKind: 'birthday' }));
  const calendar = await loadStayCalendar({ executor: database, tenantId });
  const views: ReservationView[] = [];
  for (const [index, spec] of buildSpecs(params.isFutureBlocking).entries()) {
    const person = people[index % people.length] as DemoPerson;
    const chosen = pickPackage({ packages, kind: spec.kind, index });
    const offset = firstCandidateOffset({ isFuture: spec.isFuture, index });
    const stay = await findDemoStay({
      reservationsService: service, tenantId, item: chosen, kind: spec.kind, index, direction: spec.isFuture ? 1 : -1,
      startIso: toIsoDate(new Date(Date.now() + offset * MILLISECONDS_PER_DAY)), mustBeFree: spec.status === 'confirmed', calendar,
    });
    const checkIn = new Date(`${stay.checkIn}T12:00:00Z`);
    const created = await service.create({
      executor: database, tenantId, channel: CHANNELS[index % CHANNELS.length] ?? 'site',
      input: {
        kind: spec.kind, packageId: chosen?.id ?? null, guestName: person.name, guestPhone: person.phone, guestEmail: person.email, checkIn: stay.checkIn,
        checkOut: spec.kind === 'restaurant' ? null : stay.checkOut, guests: stay.guests, ...demoPartyOf({ guests: stay.guests, index }), notes: NOTES[index % NOTES.length] ?? '', ...demoCelebrationOf({ addonId: occasionAddon?.id, kind: spec.kind, index, checkIn: stay.checkIn }),
        ...(stay.priceOptionKey ? { priceOptionKey: stay.priceOptionKey } : {}),
        ...(spec.kind === 'restaurant' ? { reservedTime: TABLE_TIMES[index % TABLE_TIMES.length] ?? '12:30' } : {}),
      },
    });
    views.push(await applyOutcome({ service, database, tenantId, staffId: params.staffId ?? NIL_UUID, view: created, status: spec.status, checkIn, isFuture: spec.isFuture, index }));
  }
  await seedDemoCompanions({ service: new ReservationCompanionsService(database, service), tenantId, staffId: params.staffId ?? NIL_UUID, views });
  return { views };
}
