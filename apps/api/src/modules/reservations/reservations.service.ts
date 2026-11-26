// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { products } from '@adatechnology/catalog-module';
import { users } from '@adatechnology/user-module/schema';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { auditEvents, contacts, reservationClaimTokens, reservations } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import { parseGuestLimit } from '@/modules/catalog/packageCapacity';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { canonicalPhoneSql, formatPhone } from '@/shared/text/formatters';
import { insertWithUniqueCode } from '@/shared/text/publicCode';

import {
  toReservationView, type AuditEntryView, type ReservationChannel, type ReservationInput, type ReservationRow,
  type ReservationStatus, type ReservationView,
} from './reservation.types';

const RESERVATION_CODE_PREFIX = 'RES';

export type CreateReservationParams = {
  readonly executor?: DatabaseExecutor;
  readonly tenantId: string;
  readonly channel: ReservationChannel;
  readonly input: ReservationInput;
  readonly guestAccountId?: string | undefined;
  readonly createdByStaffId?: string | undefined;
  readonly ip?: string | undefined;
};

export type ListReservationsParams = {
  readonly tenantId: string;
  readonly status?: ReservationStatus | undefined;
  readonly channel?: ReservationChannel | undefined;
  readonly search?: string | undefined;
  readonly page: number;
  readonly perPage: number;
};

type TenantReservation = { readonly tenantId: string; readonly reservationId: string };

export class ReservationsService {
  constructor(
    private readonly database: Database,
    private readonly contactsRepository: ContactsRepository,
    private readonly realtimeHub: RealtimeHub,
  ) {}

  async create(params: CreateReservationParams): Promise<ReservationView> {
    const executor = params.executor ?? this.database;
    const { input } = params;
    ensureDateOrder(input);
    const packageName = await this.resolvePackageName({ executor, tenantId: params.tenantId, packageId: input.packageId, guests: input.guests });
    const contact = await this.contactsRepository.upsert({ executor, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const row = await insertWithUniqueCode({
      prefix: RESERVATION_CODE_PREFIX,
      insert: (code) => executor.transaction(async (savepoint) => {
        const [inserted] = await savepoint.insert(reservations).values({
          tenantId: params.tenantId, code, contactId: contact.id, guestAccountId: params.guestAccountId ?? null,
          channel: params.channel, kind: input.kind, packageId: input.packageId, packageName,
          guestName: input.guestName.trim(), guestPhone: contact.phone, guestEmail: input.guestEmail?.trim().toLowerCase() || null,
          checkIn: input.checkIn, checkOut: input.checkOut, guests: input.guests, notes: input.notes.trim(),
          createdByStaffId: params.createdByStaffId ?? null,
        }).returning();
        if (!inserted) throw new NotFoundError('Reserva');
        return inserted;
      }),
    });
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.createdByStaffId ?? params.guestAccountId, ip: params.ip,
      actorKind: params.createdByStaffId ? 'staff' : params.guestAccountId ? 'guest' : 'system',
      action: AUDIT_ACTION.RESERVATION_CREATED, targetKind: 'reservation', targetId: row.id, metadata: { channel: params.channel },
    });
    if (!params.executor) this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor });
  }

  publish(params: TenantReservation): void {
    this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.RESERVATION, payload: { id: params.reservationId } });
  }

  async list(params: ListReservationsParams): Promise<{ items: ReservationView[]; total: number }> {
    const where = and(...buildFilters(params));
    const [totalRow] = await this.database.select({ total: count() }).from(reservations).where(where);
    const rows = await this.database.select().from(reservations).where(where)
      .orderBy(asc(reservations.status), desc(reservations.createdAt))
      .limit(params.perPage).offset((params.page - 1) * params.perPage);
    return { items: await this.toViews({ tenantId: params.tenantId, rows }), total: totalRow?.total ?? 0 };
  }

  async findById(params: TenantReservation): Promise<ReservationView & { history: AuditEntryView[] }> {
    const row = await this.findRow(params);
    const history = await this.database.select({ event: auditEvents, actorName: users.name }).from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.actorId))
      .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, row.id)))
      .orderBy(desc(auditEvents.createdAt));
    return {
      ...(await this.toView({ tenantId: params.tenantId, row, executor: this.database })),
      history: history.map(({ event, actorName }) => ({
        id: event.id, action: event.action, actorName, metadata: event.metadata, createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async update(params: ActorParams & { readonly reservationId: string; readonly input: ReservationInput }): Promise<ReservationView> {
    await this.findRow(params);
    const { input } = params;
    ensureDateOrder(input);
    const packageName = await this.resolvePackageName({ executor: this.database, tenantId: params.tenantId, packageId: input.packageId, guests: input.guests });
    const contact = await this.contactsRepository.upsert({ executor: this.database, tenantId: params.tenantId, phone: input.guestPhone, name: input.guestName });
    const [row] = await this.database.update(reservations).set({
      kind: input.kind, packageId: input.packageId, packageName, guestName: input.guestName.trim(), guestPhone: contact.phone,
      contactId: contact.id, guestEmail: input.guestEmail?.trim().toLowerCase() || null, checkIn: input.checkIn,
      checkOut: input.checkOut, guests: input.guests, notes: input.notes.trim(), updatedAt: new Date(),
    }).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning();
    if (!row) throw new NotFoundError('Reserva');
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_UPDATED, targetKind: 'reservation', targetId: row.id,
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
  }

  async setStatus(params: ActorParams & { readonly reservationId: string; readonly status: ReservationStatus; readonly note: string }): Promise<ReservationView> {
    const current = await this.findRow(params);
    const [row] = await this.database.update(reservations)
      .set({ status: params.status, statusNote: params.note.trim(), updatedAt: new Date() })
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId))).returning();
    if (!row) throw new NotFoundError('Reserva');
    if (params.status === 'cancelled' || params.status === 'refused') {
      await this.database.update(reservationClaimTokens).set({ usedAt: new Date() })
        .where(and(eq(reservationClaimTokens.reservationId, row.id), isNull(reservationClaimTokens.usedAt)));
    }
    await recordAudit({
      executor: this.database, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: row.id,
      metadata: { from: current.status, to: params.status, note: params.note.trim() },
    });
    this.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.toView({ tenantId: params.tenantId, row, executor: this.database });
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
    return params.rows.map((row) => toReservationView({
      row, conversationId: row.contactId ? conversationByContact.get(row.contactId) ?? null : null, phoneFormatted: formatPhone(row.guestPhone),
    }));
  }
}

// A stay needs a departure after the arrival; an event is a single day (no departure) or ends no earlier than it starts.
function ensureDateOrder(input: ReservationInput): void {
  if (input.kind === 'lodging' && (!input.checkOut || input.checkOut <= input.checkIn)) throw new ValidationError('A saída precisa ser depois da entrada');
  if (input.kind === 'event' && input.checkOut && input.checkOut < input.checkIn) throw new ValidationError('A saída precisa ser depois da entrada');
}

function buildFilters(params: ListReservationsParams): SQL[] {
  const conditions: SQL[] = [eq(reservations.tenantId, params.tenantId)];
  if (params.status) conditions.push(eq(reservations.status, params.status));
  if (params.channel) conditions.push(eq(reservations.channel, params.channel));
  const search = params.search?.trim();
  if (!search) return conditions;
  const pattern = `%${search.replace(/[%_\\]/g, (character) => `\\${character}`)}%`;
  const digits = search.replace(/\D/g, '');
  const searchConditions = [ilike(reservations.guestName, pattern), ilike(reservations.code, pattern)];
  if (digits.length >= 4) searchConditions.push(ilike(reservations.guestPhone, `%${digits}%`));
  conditions.push(or(...searchConditions) as SQL);
  return conditions;
}
