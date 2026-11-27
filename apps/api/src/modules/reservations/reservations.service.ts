// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { products } from '@adatechnology/catalog-module';
import { users } from '@adatechnology/user-module/schema';
import { and, asc, count, desc, eq, gte, inArray, isNull, lt, sql, type SQL } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { auditEvents, contacts, reservationClaimTokens, reservations } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError, ReservationDatesUnavailableError, ValidationError } from '@/shared/errors/AppError';
import { canonicalPhoneSql, formatPhone } from '@/shared/text/formatters';
import { anyOf, buildOrderBy, type SortDirection } from '@/shared/http/listQuery';
import { buildSearchCondition } from '@/shared/text/searchFilter';
import { insertWithUniqueCode } from '@/shared/text/publicCode';
import { dateColumnInRange } from '@/shared/time/dateRangeQuery';
import { addDaysToIso } from '@/shared/time/dates';

import { CHANGE_ORIGIN, diffReservationRows } from './reservationChanges';
import type { CompanionView } from './reservationCompanion.types';
import { countCompanionsByReservation, listCompanionViews, listMaskedDocumentsByReservation } from './reservationCompanions.queries';
import { CompanionsLimitExceededError } from './reservationCompanions.errors';
import { insertCompanions } from './reservationCompanions.service';
import { BILLING_KIND, type BillingKind, type ResolvedBilling } from './reservationBilling.types';
import {
  toReservationView, type AuditEntryView, type ReservationChannel, type ReservationInput, type ReservationKind, type ReservationRow,
  type ReservationRequestType, type ReservationStatus, type ReservationView,
} from './reservation.types';

const RESERVATION_CODE_PREFIX = 'RES';
const EXCLUSION_VIOLATION = '23P01';

export type BookedRange = { readonly packageId: string; readonly from: string; readonly to: string };

function isExclusionViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code ?? (error as { cause?: { code?: unknown } }).cause?.code;
  return code === EXCLUSION_VIOLATION;
}

// The `reservations_no_overlap` constraint is the guarantee; this only turns its violation into the 409 the panel shows.
async function guardOverlap<TResult>(run: () => Promise<TResult>): Promise<TResult> {
  try {
    return await run();
  } catch (error) {
    if (isExclusionViolation(error)) throw new ReservationDatesUnavailableError();
    throw error;
  }
}

export type CreateReservationParams = {
  readonly executor?: DatabaseExecutor;
  readonly tenantId: string;
  readonly channel: ReservationChannel;
  readonly input: ReservationInput;
  readonly requestType?: ReservationRequestType | undefined;
  readonly guestAccountId?: string | undefined;
  readonly createdByStaffId?: string | undefined;
  readonly ip?: string | undefined;
};

export type ListReservationsParams = {
  readonly tenantId: string;
  readonly status?: readonly ReservationStatus[] | undefined;
  readonly channel?: readonly ReservationChannel[] | undefined;
  readonly sortBy?: string | undefined;
  readonly sortDirection?: SortDirection | undefined;
  readonly kind?: readonly ReservationKind[] | undefined;
  readonly billing?: readonly BillingKind[] | undefined;
  readonly search?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly page: number;
  readonly perPage: number;
};

type TenantReservation = { readonly tenantId: string; readonly reservationId: string };

export class ReservationsService {
  // Plugged by the application: tells the team a request arrived (after the commit, never inside it).
  onCreated?: (tenantId: string, view: ReservationView) => Promise<void>;

  constructor(
    private readonly database: Database,
    private readonly contactsRepository: ContactsRepository,
    private readonly realtimeHub: RealtimeHub,
  ) {}

  async create(params: CreateReservationParams): Promise<ReservationView> {
    const executor = params.executor ?? this.database;
    const { input } = params;
    ensureDateOrder(input);
    const companions = input.companions ?? [];
    if (companions.length > input.guests - 1) throw new CompanionsLimitExceededError({ maximum: input.guests - 1 });
    const packageName = await this.resolvePackageName({ executor, tenantId: params.tenantId, packageId: input.packageId, guests: input.guests });
    const contact = await this.contactsRepository.upsert({ executor, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const row = await insertWithUniqueCode({
      prefix: RESERVATION_CODE_PREFIX,
      insert: (code) => executor.transaction(async (savepoint) => {
        const [inserted] = await savepoint.insert(reservations).values({
          tenantId: params.tenantId, code, contactId: contact.id, guestAccountId: params.guestAccountId ?? null,
          channel: params.channel, kind: input.kind, requestType: params.requestType ?? 'reservation', packageId: input.packageId, packageName,
          guestName: input.guestName.trim(), guestPhone: contact.phone, guestEmail: input.guestEmail?.trim().toLowerCase() || null,
          checkIn: input.checkIn, checkOut: input.checkOut, guests: input.guests, reservedTime: input.reservedTime ?? null, notes: input.notes.trim(),
          createdByStaffId: params.createdByStaffId ?? null, ...billingColumns(input.billing),
        }).returning();
        if (!inserted) throw new NotFoundError('Reserva');
        await insertCompanions({ executor: savepoint, tenantId: params.tenantId, reservationId: inserted.id, companions });
        return inserted;
      }),
    });
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.createdByStaffId ?? params.guestAccountId, ip: params.ip,
      actorKind: params.createdByStaffId ? 'staff' : params.guestAccountId ? 'guest' : 'system',
      action: AUDIT_ACTION.RESERVATION_CREATED, targetKind: 'reservation', targetId: row.id, metadata: { channel: params.channel },
    });
    const view = await this.toView({ tenantId: params.tenantId, row, executor });
    if (!params.executor) await this.announceCreated({ tenantId: params.tenantId, view });
    return view;
  }

  async announceCreated(params: { readonly tenantId: string; readonly view: ReservationView }): Promise<void> {
    this.publish({ tenantId: params.tenantId, reservationId: params.view.id });
    await this.onCreated?.(params.tenantId, params.view);
  }

  publish(params: TenantReservation): void {
    this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.RESERVATION, payload: { id: params.reservationId } });
  }

  async list(params: ListReservationsParams): Promise<{ items: ReservationView[]; total: number }> {
    const where = and(...buildFilters(params));
    const [totalRow] = await this.database.select({ total: count() }).from(reservations).where(where);
    const rows = await this.database.select().from(reservations).where(where)
      .orderBy(...buildOrderBy({ ...params, columns: RESERVATION_SORT_COLUMNS, fallback: [asc(reservations.status), desc(reservations.createdAt)] }))
      .limit(params.perPage).offset((params.page - 1) * params.perPage);
    return { items: await this.toViews({ tenantId: params.tenantId, rows }), total: totalRow?.total ?? 0 };
  }

  async findById(params: TenantReservation): Promise<ReservationView & { companions: CompanionView[]; history: AuditEntryView[] }> {
    const row = await this.findRow(params);
    const history = await this.database.select({ event: auditEvents, actorName: users.name }).from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorId))
      .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, row.id)))
      .orderBy(desc(auditEvents.createdAt));
    return {
      ...(await this.toView({ tenantId: params.tenantId, row, executor: this.database })),
      companions: await listCompanionViews({ executor: this.database, reservationId: row.id }),
      history: history.map(({ event, actorName }) => ({
        id: event.id, action: event.action, actorName, metadata: event.metadata, createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async update(params: ActorParams & { readonly reservationId: string; readonly input: ReservationInput }): Promise<ReservationView> {
    const before = await this.findRow(params);
    const { input } = params;
    ensureDateOrder(input);
    await this.ensureRoomForCompanions({ reservationId: params.reservationId, guests: input.guests });
    const packageName = await this.resolvePackageName({ executor: this.database, tenantId: params.tenantId, packageId: input.packageId, guests: input.guests });
    const contact = await this.contactsRepository.upsert({ executor: this.database, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const [row] = await guardOverlap(() => this.database.update(reservations).set({
      kind: input.kind, packageId: input.packageId, packageName, guestName: input.guestName.trim(), guestPhone: contact.phone,
      contactId: contact.id, guestEmail: input.guestEmail?.trim().toLowerCase() || null, checkIn: input.checkIn,
      checkOut: input.checkOut, guests: input.guests, notes: input.notes.trim(), updatedAt: new Date(),
    }).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning());
    if (!row) throw new NotFoundError('Reserva');
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_UPDATED, targetKind: 'reservation', targetId: row.id,
      metadata: { origin: CHANGE_ORIGIN.PANEL, changes: diffReservationRows({ before, after: row }) },
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
  }

  async setStatus(params: ActorParams & { readonly reservationId: string; readonly status: ReservationStatus; readonly note: string }): Promise<ReservationView> {
    const current = await this.findRow(params);
    const [row] = await guardOverlap(() => this.database.update(reservations)
      .set({ status: params.status, statusNote: params.note.trim(), updatedAt: new Date() })
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning());
    if (!row) throw new NotFoundError('Reserva');
    if (params.status === 'cancelled' || params.status === 'refused') {
      await this.database.update(reservationClaimTokens).set({ usedAt: new Date() })
        .where(and(eq(reservationClaimTokens.reservationId, row.id), isNull(reservationClaimTokens.usedAt)));
    }
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: row.id,
      metadata: { from: current.status, to: params.status, note: params.note.trim(), origin: CHANGE_ORIGIN.PANEL, changes: diffReservationRows({ before: current, after: row }) },
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
  }

  // Nights held by confirmed reservations (pending ones hold nothing). `to` is exclusive: the check-out day for a stay, the day after for an event.
  async listBookedRanges(params: { readonly tenantId: string; readonly from: string; readonly to: string; readonly packageId?: string }): Promise<BookedRange[]> {
    const conditions: SQL[] = [
      eq(reservations.tenantId, params.tenantId), eq(reservations.status, 'confirmed'), lt(reservations.checkIn, params.to),
      gte(sql`COALESCE(${reservations.checkOut}, ${reservations.checkIn})`, params.from),
    ];
    conditions.push(params.packageId ? eq(reservations.packageId, params.packageId) : sql`${reservations.packageId} IS NOT NULL`);
    const rows = await this.database.select({ packageId: reservations.packageId, kind: reservations.kind, checkIn: reservations.checkIn, checkOut: reservations.checkOut })
      .from(reservations).where(and(...conditions)).orderBy(asc(reservations.checkIn));
    return rows.flatMap((row) => {
      if (row.packageId === null) return [];
      const to = row.kind === 'lodging' ? row.checkOut : addDaysToIso({ isoDate: row.checkOut ?? row.checkIn, days: 1 });
      return to === null || to <= params.from ? [] : [{ packageId: row.packageId, from: row.checkIn, to }];
    });
  }

  async listForGuest(params: { readonly tenantId: string; readonly guestAccountId: string }): Promise<ReservationRow[]> {
    return this.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId)))
      .orderBy(desc(reservations.createdAt));
  }

  async findRow(params: TenantReservation): Promise<ReservationRow> {
    const [row] = await this.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  // Lowering the head count below the companions already listed would leave a list the booking cannot hold.
  private async ensureRoomForCompanions(params: { readonly reservationId: string; readonly guests: number }): Promise<void> {
    const companionsCount = (await countCompanionsByReservation({ executor: this.database, reservationIds: [params.reservationId] })).get(params.reservationId) ?? 0;
    if (companionsCount > params.guests - 1) throw new ValidationError(`Há ${companionsCount} acompanhantes nesta reserva: remova alguns antes de reduzir as pessoas`, { field: 'guests' });
  }

  private async resolvePackageName(
    params: { executor: DatabaseExecutor; tenantId: string; packageId: string | null; guests: number },
  ): Promise<string | null> {
    if (!params.packageId) return null;
    const [row] = await params.executor.select({ name: products.name, attributes: products.attributes }).from(products)
      .where(and(eq(products.companyId, params.tenantId), eq(products.id, params.packageId), isNull(products.deletedAt)));
    if (!row) throw new ValidationError('Pacote não encontrado');
    const capacity = row.attributes?.['capacity'];
    const limit = typeof capacity === 'string' || typeof capacity === 'number' ? parseGuestLimit(String(capacity)) : undefined;
    if (limit !== undefined && params.guests > limit) throw new ValidationError(`O pacote ${row.name} comporta até ${limit} pessoas`);
    return row.name;
  }

  private async toView(params: { readonly tenantId: string; readonly row: ReservationRow; readonly executor: DatabaseExecutor }): Promise<ReservationView> {
    return (await this.toViews({ tenantId: params.tenantId, rows: [params.row], executor: params.executor }))[0] as ReservationView;
  }

  private async toViews(params: { tenantId: string; rows: readonly ReservationRow[]; executor?: DatabaseExecutor }): Promise<ReservationView[]> {
    const executor = params.executor ?? this.database;
    const contactIds = params.rows.map((row) => row.contactId).filter((id): id is string => id !== null);
    // The conversation is the WhatsApp module session of the contact's number.
    const conversationRows = contactIds.length === 0 ? [] : await executor
      .selectDistinctOn([contacts.id], { id: sessions.id, contactId: contacts.id }).from(contacts)
      .innerJoin(sessions, and(eq(sessions.companyId, contacts.tenantId), sql`${canonicalPhoneSql(sessions.whatsappNumber)} = ${canonicalPhoneSql(contacts.phone)}`))
      .where(and(eq(contacts.tenantId, params.tenantId), inArray(contacts.id, contactIds)))
      .orderBy(contacts.id, desc(sessions.updatedAt));
    const conversationByContact = new Map(conversationRows.map((row) => [row.contactId, row.id]));
    const companionsByReservation = await countCompanionsByReservation({ executor, reservationIds: params.rows.map((row) => row.id) });
    const companyRowIds = params.rows.filter((row) => row.billingKind === BILLING_KIND.COMPANY).map((row) => row.id);
    const documentsByReservation = await listMaskedDocumentsByReservation({ executor, reservationIds: companyRowIds });
    return params.rows.map((row) => toReservationView({
      row, conversationId: row.contactId ? conversationByContact.get(row.contactId) ?? null : null, phoneFormatted: formatPhone(row.guestPhone),
      companionsCount: companionsByReservation.get(row.id) ?? 0, companionDocumentsMasked: documentsByReservation.get(row.id) ?? [],
    }));
  }
}

function billingColumns(billing: ResolvedBilling | undefined) {
  if (!billing) return {};
  return {
    billingKind: BILLING_KIND.COMPANY, billingCnpj: billing.cnpj, billingLegalName: billing.legalName, billingTradeName: billing.tradeName,
    billingCnpjStatus: billing.cnpjStatus, billingCnpjVerified: billing.isCnpjVerified, billingAddress: billing.address,
  };
}

// A stay needs a departure after the arrival; an event is a single day (no departure) or ends no earlier than it starts.
function ensureDateOrder(input: ReservationInput): void {
  if (input.kind === 'lodging' && (!input.checkOut || input.checkOut <= input.checkIn)) throw new ValidationError('A saída precisa ser depois da entrada');
  if (input.kind === 'event' && input.checkOut && input.checkOut < input.checkIn) throw new ValidationError('A saída precisa ser depois da entrada');
}

const RESERVATION_SORT_COLUMNS = {
  code: reservations.code, guestName: reservations.guestName, kind: reservations.kind, checkIn: reservations.checkIn,
  guests: reservations.guests, channel: reservations.channel, status: reservations.status, createdAt: reservations.createdAt,
} as const;

function buildFilters(params: ListReservationsParams): SQL[] {
  const conditions: SQL[] = [eq(reservations.tenantId, params.tenantId)];
  conditions.push(...anyOf(reservations.status, params.status), ...anyOf(reservations.channel, params.channel));
  conditions.push(...anyOf(reservations.kind, params.kind), ...anyOf(reservations.billingKind, params.billing));
  conditions.push(...dateColumnInRange(reservations.checkIn, params));
  const searchCondition = buildSearchCondition({ search: params.search, textColumns: [reservations.guestName, reservations.code, reservations.billingTradeName, reservations.billingLegalName], phoneColumn: reservations.guestPhone });
  if (searchCondition) conditions.push(searchCondition);
  return conditions;
}
