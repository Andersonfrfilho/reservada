// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, gte, ne } from 'drizzle-orm';

import { RealtimeHub } from '@/infra/http/realtimeHub';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import type { ReservationStatus } from '@/modules/reservations/reservation.types';
import { ReservationsService } from '@/modules/reservations/reservations.service';

import type { Database } from '../connection';
import { reservations } from '../schema';
import { LOCAL_IP } from './demoData.constant';
import { isDemoPhone } from './demoScope';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const OUTCOMES: readonly { readonly status: ReservationStatus; readonly note: string }[] = [
  { status: 'refused', note: 'Datas indisponíveis nesta temporada.' },
  { status: 'cancelled', note: 'Cancelada a pedido do hóspede.' },
];

// Requests the bot took for future dates are answered by the team, so the demo never leaves a future date waiting or held.
export async function settleFutureRequests(params: { readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined }): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const open = await params.database.select({ id: reservations.id }).from(reservations).where(and(
    eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'pending'), ne(reservations.channel, 'panel'), gte(reservations.checkIn, today), isDemoPhone(reservations.guestPhone),
  ));
  const service = new ReservationsService(params.database, new ContactsRepository(), new RealtimeHub());
  for (const [index, row] of open.entries()) {
    const outcome = OUTCOMES[index % OUTCOMES.length];
    if (outcome) await service.setStatus({ tenantId: params.tenantId, actorId: params.staffId ?? NIL_UUID, ip: LOCAL_IP, reservationId: row.id, status: outcome.status, note: outcome.note });
  }
  return open.length;
}
