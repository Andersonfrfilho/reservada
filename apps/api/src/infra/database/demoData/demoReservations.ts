// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import { PackagesService, type PackageView } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { ReservationChannel, ReservationKind, ReservationStatus, ReservationView } from '@/modules/reservations/reservation.types';
import { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { addDaysToIso } from '@/shared/time/dates';

import type { Database } from '../connection';
import { reservations } from '../schema';
import { seedDemoCompanions } from './demoCompanions';
import { LOCAL_IP, MILLISECONDS_PER_DAY } from './demoData.constant';
import { buildDemoCustomers, type DemoPerson } from './demoPeople';

const STATUS_NOTE: Readonly<Record<ReservationStatus, string>> = {
  pending: '', confirmed: 'Confirmada pela recepção.', refused: 'Datas indisponíveis nesta temporada.', cancelled: 'Cancelada a pedido do hóspede.',
};
const NOTES = ['', 'Chegada prevista no fim da tarde.', 'Comemoração de aniversário.', 'Viajando com criança pequena.', 'Prefere andar térreo.', ''] as const;
const CHANNELS: readonly ReservationChannel[] = ['site', 'whatsapp', 'panel', 'site', 'whatsapp'];
const TABLE_TIMES = ['12:30', '13:00', '19:30', '20:00'] as const;
const SLOT_DAYS = 6;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const DEFAULT_GUEST_LIMIT = 4;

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

type Planner = { readonly nextOffset: (params: { readonly packageId: string | null; readonly isFuture: boolean }) => number };

// Stays that hold dates in the same package never overlap: each one takes the next slot of that package.
function createPlanner(): Planner {
  const used = new Map<string, number>();
  return {
    nextOffset: ({ packageId, isFuture }) => {
      const key = `${packageId ?? 'none'}:${isFuture ? 'future' : 'past'}`;
      const slot = used.get(key) ?? 0;
      used.set(key, slot + 1);
      return isFuture ? 10 + slot * SLOT_DAYS : -(8 + slot * SLOT_DAYS);
    },
  };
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

export async function seedDemoReservations(params: { readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined; readonly isFutureBlocking: boolean }): Promise<DemoReservationsResult> {
  const { database, tenantId } = params;
  const service = new ReservationsService(database, new ContactsRepository(), new RealtimeHub());
  const packages = await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true });
  const people: readonly DemoPerson[] = buildDemoCustomers();
  const planner = createPlanner();
  const views: ReservationView[] = [];
  for (const [index, spec] of buildSpecs(params.isFutureBlocking).entries()) {
    const person = people[index % people.length] as DemoPerson;
    const chosen = pickPackage({ packages, kind: spec.kind, index });
    const startOffset = planner.nextOffset({ packageId: spec.kind === 'restaurant' ? null : chosen?.id ?? null, isFuture: spec.isFuture });
    const checkIn = new Date(Date.now() + startOffset * MILLISECONDS_PER_DAY);
    const checkInDate = toIsoDate(checkIn);
    const limit = chosen ? parseGuestLimit(chosen.capacity) ?? DEFAULT_GUEST_LIMIT : DEFAULT_GUEST_LIMIT;
    const created = await service.create({
      executor: database, tenantId, channel: CHANNELS[index % CHANNELS.length] ?? 'site',
      input: {
        kind: spec.kind, packageId: chosen?.id ?? null, guestName: person.name, guestPhone: person.phone, guestEmail: person.email, checkIn: checkInDate,
        checkOut: spec.kind === 'lodging' ? addDaysToIso({ isoDate: checkInDate, days: 2 + (index % 2) }) : null,
        guests: Math.min(limit, 2 + (index % 3)), notes: NOTES[index % NOTES.length] ?? '',
        ...(spec.kind === 'restaurant' ? { reservedTime: TABLE_TIMES[index % TABLE_TIMES.length] ?? '12:30' } : {}),
      },
    });
    views.push(await applyOutcome({ service, database, tenantId, staffId: params.staffId ?? NIL_UUID, view: created, status: spec.status, checkIn, isFuture: spec.isFuture, index }));
  }
  await seedDemoCompanions({ service: new ReservationCompanionsService(database, service), tenantId, staffId: params.staffId ?? NIL_UUID, views });
  return { views };
}
