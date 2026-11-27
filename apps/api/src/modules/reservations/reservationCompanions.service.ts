// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservationCompanions, reservations } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';

import { toCompanionView, type CompanionInput, type CompanionView } from './reservationCompanion.types';
import { CompanionsLimitExceededError, CompanionsLockedError } from './reservationCompanions.errors';
import { listCompanionViews } from './reservationCompanions.queries';
import type { ReservationRow, ReservationStatus } from './reservation.types';
import type { ReservationsService } from './reservations.service';

type CompanionActor = { readonly kind: (typeof AUDIT_ACTOR)[keyof typeof AUDIT_ACTOR]; readonly id: string | undefined; readonly ip: string | undefined };
const GUEST_EDITABLE_STATUSES: readonly ReservationStatus[] = ['pending', 'confirmed'];

// What is stored, without ids and timestamps: two saves of the same list compare equal.
function fingerprint(companions: readonly Omit<CompanionView, 'id'>[]): string {
  return JSON.stringify(companions.map(({ name, ageGroup, childAge, dietaryNotes, notes }) => [name, ageGroup, childAge, dietaryNotes, notes]));
}

export class ReservationCompanionsService {
  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService) {}

  async listForStaff(params: { readonly tenantId: string; readonly reservationId: string }): Promise<CompanionView[]> {
    const row = await this.reservationsService.findRow(params);
    return listCompanionViews({ executor: this.database, reservationId: row.id });
  }

  async replaceForStaff(params: { readonly tenantId: string; readonly reservationId: string; readonly companions: readonly CompanionInput[]; readonly actorId: string | undefined; readonly ip: string | undefined }): Promise<CompanionView[]> {
    const row = await this.reservationsService.findRow(params);
    return this.replace({ row, companions: params.companions, actor: { kind: AUDIT_ACTOR.STAFF, id: params.actorId, ip: params.ip } });
  }

  async listForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<CompanionView[]> {
    const row = await this.findGuestReservation(params);
    return listCompanionViews({ executor: this.database, reservationId: row.id });
  }

  // `today` is the tenant's local date: a guest edits up to the day of arrival.
  async replaceForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string; readonly today: string; readonly companions: readonly CompanionInput[]; readonly ip: string | undefined }): Promise<CompanionView[]> {
    const row = await this.findGuestReservation(params);
    if (!GUEST_EDITABLE_STATUSES.includes(row.status as ReservationStatus) || row.checkIn < params.today) throw new CompanionsLockedError();
    return this.replace({ row, companions: params.companions, actor: { kind: AUDIT_ACTOR.GUEST, id: params.guestAccountId, ip: params.ip } });
  }

  // Object-level check: a code that exists but belongs to someone else answers exactly like one that does not exist.
  private async findGuestReservation(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(reservations.code, params.reservationCode),
    ));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  private async replace(params: { readonly row: ReservationRow; readonly companions: readonly CompanionInput[]; readonly actor: CompanionActor }): Promise<CompanionView[]> {
    const { row, companions } = params;
    const maximum = row.guests - 1;
    if (companions.length > maximum) throw new CompanionsLimitExceededError({ maximum });
    const previous = await listCompanionViews({ executor: this.database, reservationId: row.id });
    if (fingerprint(previous) === fingerprint(companions)) return previous;
    const saved = await this.database.transaction(async (transaction) => {
      await transaction.delete(reservationCompanions).where(eq(reservationCompanions.reservationId, row.id));
      const inserted = companions.length === 0 ? [] : await transaction.insert(reservationCompanions)
        .values(companions.map((companion, position) => ({ tenantId: row.tenantId, reservationId: row.id, position, ...companion }))).returning();
      await recordAudit({
        executor: transaction, tenantId: row.tenantId, actorId: params.actor.id, actorKind: params.actor.kind, ip: params.actor.ip,
        action: AUDIT_ACTION.RESERVATION_COMPANIONS_CHANGED, targetKind: 'reservation', targetId: row.id,
        metadata: { previousCount: previous.length, count: companions.length },
      });
      return inserted.sort((first, second) => first.position - second.position).map(toCompanionView);
    });
    this.reservationsService.publish({ tenantId: row.tenantId, reservationId: row.id });
    return saved;
  }
}
