// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { NotFoundError, ReservationDatesUnavailableError, ValidationError } from '@/shared/errors/AppError';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { CHANGE_ORIGIN, diffReservationRows, type ReservationChange } from './reservationChanges';
import { RescheduleLimitReachedError, RescheduleNotAllowedError, RescheduleTooLateError } from './reservationReschedule.errors';
import { evaluateReschedule, type RescheduleSettings, type RescheduleState } from './reservationReschedule.rules';
import type { ReservationRow } from './reservation.types';
import type { ReservationsService } from './reservations.service';
import { assertTableSlot } from './tableBookingHours';

const EXCLUSION_VIOLATION = '23P01';
const HOLDING_STATUSES = ['pending', 'confirmed'];
const OPTIONS_WINDOW_DAYS = 400;

export type OccupiedRange = { readonly from: string; readonly to: string };

export type RescheduleOptions = { readonly state: RescheduleState; readonly occupiedRanges: OccupiedRange[] };

export type RescheduleParams = {
  readonly tenant: Tenant;
  readonly guestAccountId: string;
  readonly reservationCode: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly time: string | null;
  readonly ip: string | undefined;
};

export type RescheduleResult = {
  readonly code: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly reservedTime: string | null;
  readonly status: string;
  readonly state: RescheduleState;
};

export type RescheduledEvent = {
  readonly tenantId: string;
  readonly before: ReservationRow;
  readonly after: ReservationRow;
  readonly changes: readonly ReservationChange[];
};

function settingsOf(tenant: Tenant): RescheduleSettings {
  return { minimumDays: tenant.guestRescheduleMinDays, maximumChanges: tenant.guestRescheduleMaxChanges };
}

function isExclusionViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  return ((error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code) === EXCLUSION_VIOLATION;
}

// Same range the `reservations_no_overlap` constraint uses: a stay holds [check-in, check-out), an event runs through its last day.
const heldRange = sql`daterange(${reservations.checkIn}, CASE WHEN ${reservations.kind} = 'lodging' THEN ${reservations.checkOut} ELSE COALESCE(${reservations.checkOut}, ${reservations.checkIn}) + 1 END, '[)')`;

// A guest moves the dates of their own booking when the new ones are free: no confirmed reservation and no pending request of anyone else.
export class ReservationRescheduleService {
  // Plugged by the application: tells the team after the commit.
  onRescheduled?: (event: RescheduledEvent) => Promise<void>;

  constructor(private readonly database: Database, private readonly reservationsService: ReservationsService) {}

  async describeAll(params: { readonly tenant: Tenant; readonly guestAccountId: string }): Promise<Record<string, RescheduleState>> {
    const rows = await this.reservationsService.listForGuest({ tenantId: params.tenant.id, guestAccountId: params.guestAccountId });
    const today = readLocalClock({ now: new Date(), timezone: params.tenant.timezone }).date;
    return Object.fromEntries(rows.map((row) => [row.code, evaluateReschedule({ row, settings: settingsOf(params.tenant), today })]));
  }

  async describe(params: { readonly tenant: Tenant; readonly guestAccountId: string; readonly reservationCode: string }): Promise<RescheduleOptions> {
    const row = await this.findGuestReservation({ ...params, tenantId: params.tenant.id });
    const today = readLocalClock({ now: new Date(), timezone: params.tenant.timezone }).date;
    const state = evaluateReschedule({ row, settings: settingsOf(params.tenant), today });
    const occupiedRanges = state.isAllowed && row.kind === 'lodging' && row.packageId !== null
      ? await this.listOccupiedRanges({ executor: this.database, row, from: today, to: addDaysToIso({ isoDate: today, days: OPTIONS_WINDOW_DAYS }) })
      : [];
    return { state, occupiedRanges };
  }

  async reschedule(params: RescheduleParams): Promise<RescheduleResult> {
    const { tenant } = params;
    const found = await this.findGuestReservation({ tenantId: tenant.id, guestAccountId: params.guestAccountId, reservationCode: params.reservationCode });
    const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
    const state = evaluateReschedule({ row: found, settings: settingsOf(tenant), today });
    if (!state.isAllowed) throw errorFor(state);
    this.assertNewSlot({ row: found, params, today, tenant });
    const { before, after } = await this.applyChange({ rowId: found.id, params, today });
    const changes = diffReservationRows({ before, after });
    this.reservationsService.publish({ tenantId: tenant.id, reservationId: after.id });
    await this.onRescheduled?.({ tenantId: tenant.id, before, after, changes });
    return {
      code: after.code, checkIn: after.checkIn, checkOut: after.checkOut, reservedTime: after.reservedTime, status: after.status,
      state: evaluateReschedule({ row: after, settings: settingsOf(tenant), today }),
    };
  }

  private assertNewSlot(params: { readonly row: ReservationRow; readonly params: RescheduleParams; readonly today: string; readonly tenant: Tenant }): void {
    const { row, today } = params;
    const { checkIn, checkOut, time } = params.params;
    if (checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante', { field: 'checkIn' });
    if (row.kind === 'restaurant') {
      if (time === null) throw new ValidationError('Escolha o horário', { field: 'time' });
      assertTableSlot({ tenant: params.tenant, date: checkIn, time });
      if (checkIn === row.checkIn && time === row.reservedTime) throw new ValidationError('Escolha uma data ou um horário diferente do atual', { field: 'checkIn' });
      return;
    }
    if (checkOut === null || checkOut <= checkIn) throw new ValidationError('A saída precisa ser depois da entrada', { field: 'checkOut' });
    if (checkIn === row.checkIn && checkOut === row.checkOut) throw new ValidationError('Escolha datas diferentes das atuais', { field: 'checkIn' });
  }

  // One unit at a time: the advisory lock serializes two guests heading for the same dates, and the row lock stops a double click from using two changes.
  private async applyChange(params: { readonly rowId: string; readonly params: RescheduleParams; readonly today: string }): Promise<{ before: ReservationRow; after: ReservationRow }> {
    const { tenant, guestAccountId } = params.params;
    try {
      return await this.database.transaction(async (transaction) => {
        const [current] = await transaction.select().from(reservations).where(eq(reservations.id, params.rowId)).for('update');
        if (!current) throw new NotFoundError('Reserva');
        if (current.packageId !== null) await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`unit:${tenant.id}:${current.packageId}`}, 0))`);
        const state = evaluateReschedule({ row: current, settings: settingsOf(tenant), today: params.today });
        if (!state.isAllowed) throw errorFor(state);
        const { checkIn, checkOut, time } = params.params;
        if (current.kind === 'lodging' && checkOut !== null && current.packageId !== null) {
          const busy = await this.listOccupiedRanges({ executor: transaction, row: current, from: checkIn, to: checkOut });
          if (busy.length > 0) throw new ReservationDatesUnavailableError();
        }
        const [after] = await transaction.update(reservations).set({
          checkIn, checkOut: current.kind === 'restaurant' ? null : checkOut, ...(current.kind === 'restaurant' ? { reservedTime: time } : {}),
          guestRescheduleCount: current.guestRescheduleCount + 1, updatedAt: new Date(),
        }).where(eq(reservations.id, current.id)).returning();
        if (!after) throw new NotFoundError('Reserva');
        await recordAudit({
          executor: transaction, tenantId: tenant.id, actorId: guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.params.ip,
          action: AUDIT_ACTION.RESERVATION_RESCHEDULED_BY_GUEST, targetKind: 'reservation', targetId: after.id,
          metadata: { origin: CHANGE_ORIGIN.GUEST, changes: diffReservationRows({ before: current, after }), changeNumber: after.guestRescheduleCount },
        });
        return { before: current, after };
      });
    } catch (error) {
      if (isExclusionViolation(error)) throw new ReservationDatesUnavailableError();
      throw error;
    }
  }

  // Confirmed reservations and pending requests of the same unit that touch [from, to), not counting this one. Dates only, no names.
  private async listOccupiedRanges(params: { readonly executor: DatabaseExecutor; readonly row: ReservationRow; readonly from: string; readonly to: string }): Promise<OccupiedRange[]> {
    const { row } = params;
    if (row.packageId === null) return [];
    const others = await params.executor.select({ kind: reservations.kind, checkIn: reservations.checkIn, checkOut: reservations.checkOut }).from(reservations).where(and(
      eq(reservations.tenantId, row.tenantId), eq(reservations.packageId, row.packageId), ne(reservations.id, row.id),
      eq(reservations.requestType, 'reservation'), inArray(reservations.status, HOLDING_STATUSES),
      sql`(${reservations.kind} <> 'lodging' OR ${reservations.checkOut} IS NOT NULL)`,
      sql`${heldRange} && daterange(${params.from}::date, ${params.to}::date, '[)')`,
    )).orderBy(reservations.checkIn);
    return others.map((other) => ({
      from: other.checkIn, to: other.kind === 'lodging' ? other.checkOut ?? other.checkIn : addDaysToIso({ isoDate: other.checkOut ?? other.checkIn, days: 1 }),
    }));
  }

  // Object-level check: a code that exists but belongs to someone else answers exactly like one that does not exist.
  private async findGuestReservation(params: { readonly tenantId: string; readonly guestAccountId: string; readonly reservationCode: string }): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId), eq(reservations.code, params.reservationCode),
    ));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}

function errorFor(state: RescheduleState): Error {
  if (state.reason === 'too_late') return new RescheduleTooLateError({ minimumDays: state.minimumDays });
  if (state.reason === 'limit') return new RescheduleLimitReachedError({ maximumChanges: state.maximumChanges });
  return new RescheduleNotAllowedError();
}
