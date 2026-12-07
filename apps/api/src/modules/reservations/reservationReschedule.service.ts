// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { NotFoundError, ReservationDatesUnavailableError, ValidationError } from '@/shared/errors/AppError';
import { canonicalPhoneSql, reservationPhoneOf } from '@/shared/text/formatters';
import { addDaysToIso, formatIsoDateBr, readLocalClock } from '@/shared/time/dates';
import { daysBetweenIso } from '@/shared/time/holidays';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';

import { CHANGE_ORIGIN, diffReservationRows, type ReservationChange } from './reservationChanges';
import { preparePackageBooking } from './reservationPackageRules';
import { RescheduleLimitReachedError, RescheduleNotAllowedError, RescheduleTooLateError } from './reservationReschedule.errors';
import { evaluateReschedule, type RescheduleSettings, type RescheduleState } from './reservationReschedule.rules';
import { DATE_HOLDING_STATUSES, type ReservationRow } from './reservation.types';
import type { ReservationsService } from './reservations.service';
import { assertTableSlot } from './tableBookingHours';

const EXCLUSION_VIOLATION = '23P01';
const HOLDING_STATUSES = ['pending', ...DATE_HOLDING_STATUSES];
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

// A reschedule asked in the WhatsApp chat: the number the conversation comes from identifies the guest, as it does for the claim link.
export type PhoneRescheduleParams = {
  readonly tenant: Tenant;
  readonly phone: string;
  readonly reservationCode: string;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly time: string | null;
};

type RescheduleActor =
  | { readonly origin: typeof CHANGE_ORIGIN.GUEST; readonly guestAccountId: string; readonly ip: string | undefined }
  | { readonly origin: typeof CHANGE_ORIGIN.WHATSAPP };

type NewSlot = { readonly checkIn: string; readonly checkOut: string | null; readonly time: string | null };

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
  // Plugged by the application: the timers measured from the check-in (balance charge and reminder) follow the new dates. Absent, there are none.
  jobScheduler?: ReservationJobScheduler;

  constructor(
    private readonly database: Database,
    private readonly reservationsService: ReservationsService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async describeAll(params: { readonly tenant: Tenant; readonly guestAccountId: string }): Promise<Record<string, RescheduleState>> {
    const rows = await this.reservationsService.listForGuest({ tenantId: params.tenant.id, guestAccountId: params.guestAccountId });
    const today = readLocalClock({ now: this.now(), timezone: params.tenant.timezone }).date;
    return Object.fromEntries(rows.map((row) => [row.code, evaluateReschedule({ row, settings: settingsOf(params.tenant), today })]));
  }

  async describe(params: { readonly tenant: Tenant; readonly guestAccountId: string; readonly reservationCode: string }): Promise<RescheduleOptions> {
    const row = await this.findGuestReservation({ ...params, tenantId: params.tenant.id });
    const today = readLocalClock({ now: this.now(), timezone: params.tenant.timezone }).date;
    const state = evaluateReschedule({ row, settings: settingsOf(params.tenant), today });
    const occupiedRanges = state.isAllowed && row.kind === 'lodging' && row.packageId !== null
      ? await this.listOccupiedRanges({ executor: this.database, row, from: today, to: addDaysToIso({ isoDate: today, days: OPTIONS_WINDOW_DAYS }) })
      : [];
    return { state, occupiedRanges };
  }

  async reschedule(params: RescheduleParams): Promise<RescheduleResult> {
    const found = await this.findGuestReservation({ tenantId: params.tenant.id, guestAccountId: params.guestAccountId, reservationCode: params.reservationCode });
    return this.run({ tenant: params.tenant, found, slot: params, actor: { origin: CHANGE_ORIGIN.GUEST, guestAccountId: params.guestAccountId, ip: params.ip } });
  }

  async rescheduleByPhone(params: PhoneRescheduleParams): Promise<RescheduleResult> {
    const found = await this.findPhoneReservation({ tenantId: params.tenant.id, phone: params.phone, reservationCode: params.reservationCode });
    return this.run({ tenant: params.tenant, found, slot: params, actor: { origin: CHANGE_ORIGIN.WHATSAPP } });
  }

  async describeForPhone(params: { readonly tenant: Tenant; readonly phone: string; readonly reservationCode: string }): Promise<{ row: ReservationRow; state: RescheduleState }> {
    const row = await this.findPhoneReservation({ tenantId: params.tenant.id, phone: params.phone, reservationCode: params.reservationCode });
    const today = readLocalClock({ now: this.now(), timezone: params.tenant.timezone }).date;
    return { row, state: evaluateReschedule({ row, settings: settingsOf(params.tenant), today }) };
  }

  // Same rules and availability as the real change, without writing: the chat shows the summary only for dates that would be accepted.
  async validateNewSlot(params: { readonly tenant: Tenant; readonly row: ReservationRow; readonly slot: NewSlot }): Promise<void> {
    const today = readLocalClock({ now: this.now(), timezone: params.tenant.timezone }).date;
    this.assertNewSlot({ row: params.row, slot: params.slot, today, tenant: params.tenant });
    await this.assertPackageRules({ row: params.row, slot: params.slot });
    const { row, slot } = params;
    if (row.kind !== 'lodging' || slot.checkOut === null || row.packageId === null) return;
    const busy = await this.listOccupiedRanges({ executor: this.database, row, from: slot.checkIn, to: slot.checkOut });
    if (busy.length > 0) throw new ReservationDatesUnavailableError();
  }

  private async run(params: { readonly tenant: Tenant; readonly found: ReservationRow; readonly slot: NewSlot; readonly actor: RescheduleActor }): Promise<RescheduleResult> {
    const { tenant, found } = params;
    const today = readLocalClock({ now: this.now(), timezone: tenant.timezone }).date;
    const state = evaluateReschedule({ row: found, settings: settingsOf(tenant), today });
    if (!state.isAllowed) throw errorFor(state);
    this.assertNewSlot({ row: found, slot: params.slot, today, tenant });
    await this.assertPackageRules({ row: found, slot: params.slot });
    const { before, after } = await this.applyChange({ rowId: found.id, tenant, slot: params.slot, actor: params.actor, today });
    const changes = diffReservationRows({ before, after });
    this.reservationsService.publish({ tenantId: tenant.id, reservationId: after.id });
    await this.onRescheduled?.({ tenantId: tenant.id, before, after, changes });
    return {
      code: after.code, checkIn: after.checkIn, checkOut: after.checkOut, reservedTime: after.reservedTime, status: after.status,
      state: evaluateReschedule({ row: after, settings: settingsOf(tenant), today }),
    };
  }

  private assertNewSlot(params: { readonly row: ReservationRow; readonly slot: NewSlot; readonly today: string; readonly tenant: Tenant }): void {
    const { row, today } = params;
    const { checkIn, checkOut, time } = params.slot;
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

  // The package rules (spec 006): allowed start day and fixed length. Shared spaces are guarded by the database on update.
  private async assertPackageRules(params: { readonly row: ReservationRow; readonly slot: NewSlot }): Promise<void> {
    const { row, slot } = params;
    if (row.kind === 'restaurant' || row.packageId === null) return;
    const prepared = await preparePackageBooking({
      executor: this.database, tenantId: row.tenantId,
      input: { kind: row.kind as 'lodging' | 'event', packageId: row.packageId, guestName: row.guestName, guestPhone: row.guestPhone, guestEmail: row.guestEmail, checkIn: slot.checkIn, checkOut: slot.checkOut, guests: row.guests, notes: row.notes },
    });
    if (prepared.checkOut !== slot.checkOut) throw new ValidationError(`Este pacote tem duração fixa: a saída fica em ${formatIsoDateBr(prepared.checkOut ?? slot.checkIn)}`, { field: 'checkOut' });
  }

  // One unit at a time: the advisory lock serializes two guests heading for the same dates, and the row lock stops a double click from using two changes.
  private async applyChange(params: {
    readonly rowId: string; readonly tenant: Tenant; readonly slot: NewSlot; readonly actor: RescheduleActor; readonly today: string;
  }): Promise<{ before: ReservationRow; after: ReservationRow }> {
    const { tenant, actor } = params;
    try {
      return await this.database.transaction(async (transaction) => {
        const [current] = await transaction.select().from(reservations).where(eq(reservations.id, params.rowId)).for('update');
        if (!current) throw new NotFoundError('Reserva');
        if (current.packageId !== null) await transaction.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`unit:${tenant.id}:${current.packageId}`}, 0))`);
        const state = evaluateReschedule({ row: current, settings: settingsOf(tenant), today: params.today });
        if (!state.isAllowed) throw errorFor(state);
        const { checkIn, checkOut, time } = params.slot;
        if (current.kind === 'lodging' && checkOut !== null && current.packageId !== null) {
          const busy = await this.listOccupiedRanges({ executor: transaction, row: current, from: checkIn, to: checkOut });
          if (busy.length > 0) throw new ReservationDatesUnavailableError();
        }
        const [after] = await transaction.update(reservations).set({
          checkIn, checkOut: current.kind === 'restaurant' ? null : checkOut, ...(current.kind === 'restaurant' ? { reservedTime: time } : {}),
          guestRescheduleCount: current.guestRescheduleCount + 1, updatedAt: new Date(),
          ...(current.balanceDueOn === null ? {} : { balanceDueOn: addDaysToIso({ isoDate: current.balanceDueOn, days: daysBetweenIso({ from: current.checkIn, to: checkIn }) }) }),
        }).where(eq(reservations.id, current.id)).returning();
        if (!after) throw new NotFoundError('Reserva');
        await this.jobScheduler?.shiftCheckInDerived({ reservationId: after.id, days: daysBetweenIso({ from: current.checkIn, to: checkIn }) }, { transaction });
        await recordAudit({
          executor: transaction, tenantId: tenant.id, actorKind: actor.origin === CHANGE_ORIGIN.GUEST ? AUDIT_ACTOR.GUEST : AUDIT_ACTOR.SYSTEM,
          actorId: actor.origin === CHANGE_ORIGIN.GUEST ? actor.guestAccountId : undefined, ip: actor.origin === CHANGE_ORIGIN.GUEST ? actor.ip : undefined,
          action: AUDIT_ACTION.RESERVATION_RESCHEDULED_BY_GUEST, targetKind: 'reservation', targetId: after.id,
          metadata: { origin: actor.origin, changes: diffReservationRows({ before: current, after }), changeNumber: after.guestRescheduleCount },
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

  // The number is the identity here: a code of someone else's number answers exactly like one that does not exist.
  private async findPhoneReservation(params: { readonly tenantId: string; readonly phone: string; readonly reservationCode: string }): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.reservationCode),
      sql`${canonicalPhoneSql(reservations.guestPhone)} = ${reservationPhoneOf(params.phone)}`,
    ));
    if (!row) throw new NotFoundError('Reserva');
    return row;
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
