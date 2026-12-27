// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { BOOKING_SYNC_IGNORE_REASON } from '@adatechnology/channel-sync-module';
import { BOOKING_CHANNEL, type ChannelBooking } from '@adatechnology/scheduling-contracts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { auditEvents, channelRoomLinks, reservations } from '@/infra/database/schema';
import type { PackagesService, PackageView } from '@/modules/catalog/packages.service';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { CHANGE_ORIGIN, diffReservationRows } from '@/modules/reservations/reservationChanges';
import { guardOverlap } from '@/modules/reservations/guardOverlap';
import { RESERVATION_CODE_PREFIX, type ReservationsService } from '@/modules/reservations/reservations.service';
import { DATE_HOLDING_STATUSES } from '@/modules/reservations/reservation.types';
import { CHANNEL_BOOKING_NOTICE_KIND, buildChannelBookingNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { ReservationDatesUnavailableError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';
import { insertWithUniqueCode, isUniqueViolationOf } from '@/shared/text/publicCode';

import { CHANNEL_GUEST_NAME_PREFIX, CHANNEL_PLACEHOLDER_PHONE, CHANNEL_PORTAL_LABEL, CHANNEL_PROVIDER } from './channelConnection.constant';
import type { ChannelConnectionRef } from './channelConnection.types';
import { guestFieldsToFill, hasGuestContact, readChannelGuest } from './channelGuest';
import { planBookingSync, type BookingSyncAction, type KnownChannelBooking } from '@adatechnology/channel-sync-module';

const logger = createLogger('channel-bookings');
const EXTERNAL_UNIQUE_CONSTRAINT = 'reservations_tenant_external_unique';
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const HOLDING_OR_PENDING = ['pending', ...DATE_HOLDING_STATUSES] as const;

export type ApplyBookingsResult = { readonly created: number; readonly updated: number; readonly cancelled: number; readonly conflicts: number; readonly unlinkedRooms: number; readonly ignored: number };

type Dependencies = {
  readonly database: Database;
  readonly packages: Pick<PackagesService, 'list'>;
  readonly reservationsService: Pick<ReservationsService, 'setStatusBySystem' | 'publish' | 'announceCreated' | 'toView'>;
  readonly contactsRepository: Pick<ContactsRepository, 'upsert'>;
  readonly notifyStaff: NotifyStaff;
};

type KnownRow = { readonly known: KnownChannelBooking; readonly reservation: typeof reservations.$inferSelect };

const EMPTY_RESULT: ApplyBookingsResult = { created: 0, updated: 0, cancelled: 0, conflicts: 0, unlinkedRooms: 0, ignored: 0 };

function formatDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

const describePeriod = (booking: ChannelBooking): string => `${formatDay(booking.checkIn)} a ${formatDay(booking.checkOut)}`;
const portalOf = (booking: ChannelBooking): string => CHANNEL_PORTAL_LABEL[booking.channel] ?? CHANNEL_PORTAL_LABEL[BOOKING_CHANNEL.OTHER] ?? 'portal';

// The portal booking enters the agenda as a reservation of the channel `ota`, through the same table and the same date constraint as any other: a collision is never a silent drop.
// The guest's name, phone and e-mail come only when the channel manager sends them; without them the guest is "Reserva <portal>" and the team fills it in the panel.
export class ChannelBookingApplier {
  constructor(private readonly dependencies: Dependencies) {}

  // The room is looked up only among the links of the property that brought the booking.
  // Idempotent: the same bookings twice change nothing the second time.
  async apply(params: ChannelConnectionRef & { readonly bookings: readonly ChannelBooking[] }): Promise<ApplyBookingsResult> {
    const { tenantId } = params;
    if (params.bookings.length === 0) return EMPTY_RESULT;
    const [links, items, knownRows] = await Promise.all([this.loadLinks(params.connectionId), this.dependencies.packages.list({ tenantId }), this.loadKnown({ tenantId, bookings: params.bookings })]);
    const roomOfPackage = new Map([...links].map(([room, packageId]) => [packageId, room]));
    const known = knownRows.map((row) => ({ ...row.known, externalRoomId: roomOfPackage.get(row.reservation.packageId ?? '') ?? row.known.externalRoomId }));
    const byBooking = new Map(knownRows.map((row) => [row.known.externalBookingId, row.reservation]));
    let result = EMPTY_RESULT;
    for (const action of planBookingSync({ external: params.bookings, known })) {
      const outcome = await this.applyAction({ tenantId, action, links, items, existing: byBooking.get(action.booking.externalBookingId) });
      result = { ...result, [outcome]: result[outcome] + 1 };
    }
    return result;
  }

  private async applyAction(params: { readonly tenantId: string; readonly action: BookingSyncAction; readonly links: ReadonlyMap<string, string>; readonly items: readonly PackageView[]; readonly existing: typeof reservations.$inferSelect | undefined }): Promise<keyof ApplyBookingsResult> {
    const { action } = params;
    if (action.kind === 'ignore' && action.reason === BOOKING_SYNC_IGNORE_REASON.UNCHANGED) return this.fillGuest({ tenantId: params.tenantId, booking: action.booking, reservation: params.existing });
    if (action.kind === 'ignore' && !(await this.isReconfirmation({ reason: action.reason, reservation: params.existing }))) return 'ignored';
    if (action.kind === 'cancel') return this.cancel({ tenantId: params.tenantId, reservation: params.existing });
    const packageId = params.links.get(action.booking.externalRoomId);
    const item = params.items.find((candidate) => candidate.id === packageId);
    if (!item) return this.alertUnlinked({ tenantId: params.tenantId, booking: action.booking });
    if (action.kind === 'ignore') return this.reopen({ tenantId: params.tenantId, booking: action.booking, item, reservation: params.existing });
    return action.kind === 'create' ? this.create({ tenantId: params.tenantId, booking: action.booking, item }) : this.update({ tenantId: params.tenantId, booking: action.booking, item, reservation: params.existing });
  }

  private async loadLinks(connectionId: string): Promise<Map<string, string>> {
    const rows = await this.dependencies.database.select({ room: channelRoomLinks.externalRoomId, packageId: channelRoomLinks.packageId }).from(channelRoomLinks).where(eq(channelRoomLinks.connectionId, connectionId));
    return new Map(rows.map((row) => [row.room, row.packageId]));
  }

  private async loadKnown(params: { readonly tenantId: string; readonly bookings: readonly ChannelBooking[] }): Promise<KnownRow[]> {
    const rows = await this.dependencies.database.select().from(reservations).where(and(
      eq(reservations.tenantId, params.tenantId), eq(reservations.externalSource, CHANNEL_PROVIDER.BEDS24), inArray(reservations.externalReference, params.bookings.map((booking) => booking.externalBookingId)),
    ));
    return rows.map((reservation) => ({
      reservation,
      known: {
        externalBookingId: reservation.externalReference ?? '', status: CLOSED_STATUSES.has(reservation.status) ? 'cancelled' : 'active',
        checkIn: reservation.checkIn, checkOut: reservation.checkOut ?? reservation.checkIn, externalRoomId: '',
      },
    }));
  }

  private async create(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView }): Promise<keyof ApplyBookingsResult> {
    const { tenantId, booking, item } = params;
    try {
      const row = await this.insertReservation({ ...params, status: 'confirmed' });
      await this.afterCreate({ tenantId, booking, item, row });
      return 'created';
    } catch (error) {
      if (isUniqueViolationOf(error, EXTERNAL_UNIQUE_CONSTRAINT)) return 'ignored';
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      return this.keepAsPending({ tenantId, booking, item });
    }
  }

  // The dates are taken: the portal booking is kept as a pending reservation (it holds nothing) so it has a code of its own, and the team is told with both codes.
  private async keepAsPending(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView }): Promise<keyof ApplyBookingsResult> {
    const { tenantId, booking, item } = params;
    const otherCodes = await this.findHoldingCodes({ tenantId, packageId: item.id, booking });
    try {
      const row = await this.insertReservation({ tenantId, booking, item, status: 'pending', statusNote: `Conflito de datas com ${otherCodes.join(', ') || 'outra reserva'}: nada foi reservado para este pedido do portal.` });
      await this.alertConflict({ tenantId, booking, item, portalCode: row.code, otherCodes });
    } catch (error) {
      if (!isUniqueViolationOf(error, EXTERNAL_UNIQUE_CONSTRAINT)) throw error;
    }
    return 'conflicts';
  }

  private insertReservation(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly status: 'confirmed' | 'pending'; readonly statusNote?: string }) {
    const { tenantId, booking, item } = params;
    const adults = Math.max(booking.adults + booking.children, 1);
    const guest = readChannelGuest(booking);
    return guardOverlap(async () => {
      const contact = guest.phone ? await this.dependencies.contactsRepository.upsert({ executor: this.dependencies.database, tenantId, phone: guest.phone, isInternationalDigits: true, name: guest.name }) : undefined;
      const row = await insertWithUniqueCode({
        prefix: RESERVATION_CODE_PREFIX,
        insert: async (code) => {
          const [inserted] = await this.dependencies.database.insert(reservations).values({
            tenantId, code, channel: 'ota', kind: item.category, requestType: 'reservation', packageId: item.id, packageName: item.name,
            guestName: guest.name ?? `${CHANNEL_GUEST_NAME_PREFIX} ${portalOf(booking)}`, guestPhone: contact?.phone ?? CHANNEL_PLACEHOLDER_PHONE, guestEmail: guest.email ?? null, contactId: contact?.id ?? null, checkIn: booking.checkIn, checkOut: booking.checkOut,
            guests: adults, adults, children: 0, childrenAges: [], childrenMonths: [], status: params.status, statusNote: params.statusNote ?? '',
            notes: describeNotes(booking), estimatedPriceCents: booking.totalCents ?? null, externalSource: CHANNEL_PROVIDER.BEDS24, externalReference: booking.externalBookingId, externalChannel: booking.channel,
          }).returning();
          if (!inserted) throw new Error('reservation was not inserted');
          return inserted;
        },
      });
      return row;
    });
  }

  private async afterCreate(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly row: typeof reservations.$inferSelect }): Promise<void> {
    const { tenantId, booking, item, row } = params;
    await recordAudit({
      executor: this.dependencies.database, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_CREATED, targetKind: 'reservation', targetId: row.id,
      metadata: { channel: 'ota', provider: CHANNEL_PROVIDER.BEDS24, portal: booking.channel },
    });
    await this.announce({ tenantId, row, isContactNew: true });
    await this.dependencies.notifyStaff(buildChannelBookingNotice({ tenantId, kind: CHANNEL_BOOKING_NOTICE_KIND.NEW, dedupeId: row.id, portal: portalOf(booking), period: describePeriod(booking), portalCode: row.code, packageName: item.name }));
  }

  private async update(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly reservation: typeof reservations.$inferSelect | undefined }): Promise<keyof ApplyBookingsResult> {
    const { tenantId, booking, item, reservation } = params;
    if (!reservation) return 'ignored';
    const adults = Math.max(booking.adults + booking.children, 1);
    try {
      const guestFields = await this.guestFields({ tenantId, booking, reservation });
      const [row] = await guardOverlap(() => this.dependencies.database.update(reservations).set({
        ...guestFields, packageId: item.id, packageName: item.name, checkIn: booking.checkIn, checkOut: booking.checkOut, guests: adults, adults, children: 0, childrenAges: [], childrenMonths: [],
        estimatedPriceCents: booking.totalCents ?? reservation.estimatedPriceCents, notes: describeNotes(booking), externalChannel: booking.channel, updatedAt: new Date(),
      }).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservation.id))).returning());
      if (!row) return 'ignored';
      await recordAudit({
        executor: this.dependencies.database, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_UPDATED, targetKind: 'reservation', targetId: row.id,
        metadata: { origin: CHANGE_ORIGIN.CHANNEL, changes: diffReservationRows({ before: reservation, after: row }) },
      });
      await this.announce({ tenantId, row, isContactNew: !hasGuestContact(reservation) });
      return 'updated';
    } catch (error) {
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      const otherCodes = (await this.findHoldingCodes({ tenantId, packageId: item.id, booking })).filter((code) => code !== reservation.code);
      await this.alertConflict({ tenantId, booking, item, portalCode: reservation.code, otherCodes });
      return 'conflicts';
    }
  }

  // Only the portal's own cancellation can be undone by the portal: what the team, the guest or the system closed stays closed.
  private async isReconfirmation(params: { readonly reason: string; readonly reservation: typeof reservations.$inferSelect | undefined }): Promise<boolean> {
    const { reason, reservation } = params;
    if (reason !== BOOKING_SYNC_IGNORE_REASON.CANCELLED_LOCALLY || reservation?.status !== 'cancelled') return false;
    const [last] = await this.dependencies.database.select({ metadata: auditEvents.metadata }).from(auditEvents).where(and(
      eq(auditEvents.tenantId, reservation.tenantId), eq(auditEvents.targetKind, 'reservation'), eq(auditEvents.targetId, reservation.id), eq(auditEvents.action, AUDIT_ACTION.RESERVATION_STATUS_CHANGED),
    )).orderBy(desc(auditEvents.createdAt)).limit(1);
    return last?.metadata.origin === CHANGE_ORIGIN.CHANNEL;
  }

  // The dates may have been sold while the booking was cancelled: then it comes back as pending (holds nothing) and the team is told.
  private async reopen(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly reservation: typeof reservations.$inferSelect | undefined }): Promise<keyof ApplyBookingsResult> {
    const { tenantId, booking, item, reservation } = params;
    if (!reservation) return 'ignored';
    try {
      const row = await this.writeReopened({ tenantId, booking, item, reservation, status: 'confirmed', statusNote: '' });
      if (!row) return 'ignored';
      this.dependencies.reservationsService.publish({ tenantId, reservationId: row.id });
      await this.dependencies.notifyStaff(buildChannelBookingNotice({ tenantId, kind: CHANNEL_BOOKING_NOTICE_KIND.NEW, dedupeId: `${row.id}:${row.updatedAt.getTime()}`, portal: portalOf(booking), period: describePeriod(booking), portalCode: row.code, packageName: item.name }));
      return 'updated';
    } catch (error) {
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      const otherCodes = await this.findHoldingCodes({ tenantId, packageId: item.id, booking });
      const statusNote = `Conflito de datas com ${otherCodes.join(', ') || 'outra reserva'}: o portal reconfirmou este pedido e nada foi reservado.`;
      if (!(await this.writeReopened({ tenantId, booking, item, reservation, status: 'pending', statusNote }))) return 'ignored';
      await this.alertConflict({ tenantId, booking, item, portalCode: reservation.code, otherCodes });
      return 'conflicts';
    }
  }

  // Compare-and-set on `cancelled`, with its audit trail in the same transaction.
  private writeReopened(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly reservation: typeof reservations.$inferSelect; readonly status: 'confirmed' | 'pending'; readonly statusNote: string }): Promise<typeof reservations.$inferSelect | undefined> {
    const { tenantId, booking, item, reservation, status, statusNote } = params;
    const adults = Math.max(booking.adults + booking.children, 1);
    return guardOverlap(() => this.dependencies.database.transaction(async (transaction) => {
      const [row] = await transaction.update(reservations).set({
        status, statusNote, packageId: item.id, packageName: item.name, checkIn: booking.checkIn, checkOut: booking.checkOut, guests: adults, adults, children: 0, childrenAges: [], childrenMonths: [],
        estimatedPriceCents: booking.totalCents ?? reservation.estimatedPriceCents, notes: describeNotes(booking), externalChannel: booking.channel, updatedAt: new Date(),
      }).where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservation.id), eq(reservations.status, 'cancelled'))).returning();
      if (!row) return undefined;
      await recordAudit({
        executor: transaction, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: row.id,
        metadata: { from: 'cancelled', to: status, reason: 'Reconfirmada no portal', origin: CHANGE_ORIGIN.CHANNEL, changes: diffReservationRows({ before: reservation, after: row }) },
      });
      return row;
    }));
  }

  // Same booking, same dates: only the guest may have arrived (the portal sent it later, or the booking predates reading it). Fills just the placeholders.
  private async fillGuest(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly reservation: typeof reservations.$inferSelect | undefined }): Promise<keyof ApplyBookingsResult> {
    const { tenantId, booking, reservation } = params;
    if (!reservation) return 'ignored';
    const guestFields = await this.guestFields({ tenantId, booking, reservation });
    if (Object.keys(guestFields).length === 0) return 'ignored';
    const [row] = await this.dependencies.database.update(reservations).set({ ...guestFields, updatedAt: new Date() })
      .where(and(eq(reservations.tenantId, tenantId), eq(reservations.id, reservation.id))).returning();
    if (!row) return 'ignored';
    await recordAudit({
      executor: this.dependencies.database, tenantId, actorId: undefined, actorKind: AUDIT_ACTOR.SYSTEM, action: AUDIT_ACTION.RESERVATION_UPDATED, targetKind: 'reservation', targetId: row.id,
      metadata: { origin: CHANGE_ORIGIN.CHANNEL, changes: diffReservationRows({ before: reservation, after: row }) },
    });
    await this.announce({ tenantId, row, isContactNew: !hasGuestContact(reservation) });
    return 'updated';
  }

  // The guest fields still on the placeholder that the portal now fills; a new phone also enters the contacts (and, through them, the customer registry).
  private async guestFields(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly reservation: typeof reservations.$inferSelect }): Promise<Partial<typeof reservations.$inferInsert>> {
    const fields = guestFieldsToFill({ current: params.reservation, guest: readChannelGuest(params.booking) });
    if (!fields.guestPhone) return fields;
    const contact = await this.dependencies.contactsRepository.upsert({ executor: this.dependencies.database, tenantId: params.tenantId, phone: fields.guestPhone, isInternationalDigits: true, name: fields.guestName ?? params.reservation.guestName });
    return { ...fields, guestPhone: contact.phone, contactId: contact.id };
  }

  // A confirmed booking whose guest contact just arrived goes through the same path as a site booking: the guest e-mails (with the invite to the guest area) and the account link. Otherwise only the agenda is refreshed.
  private async announce(params: { readonly tenantId: string; readonly row: typeof reservations.$inferSelect; readonly isContactNew: boolean }): Promise<void> {
    const { tenantId, row } = params;
    if (!params.isContactNew || row.status !== 'confirmed' || !hasGuestContact(row)) {
      this.dependencies.reservationsService.publish({ tenantId, reservationId: row.id });
      return;
    }
    const view = await this.dependencies.reservationsService.toView({ tenantId, row, executor: this.dependencies.database });
    await this.dependencies.reservationsService.announceCreated({ tenantId, view });
  }

  private async cancel(params: { readonly tenantId: string; readonly reservation: typeof reservations.$inferSelect | undefined }): Promise<keyof ApplyBookingsResult> {
    if (!params.reservation) return 'ignored';
    const outcome = await this.dependencies.reservationsService.setStatusBySystem({
      tenantId: params.tenantId, reservationId: params.reservation.id, from: HOLDING_OR_PENDING, to: 'cancelled', origin: CHANGE_ORIGIN.CHANNEL, reason: 'Cancelada no portal',
    });
    if (outcome.changed) this.dependencies.reservationsService.publish({ tenantId: params.tenantId, reservationId: params.reservation.id });
    return outcome.changed ? 'cancelled' : 'ignored';
  }

  private async alertUnlinked(params: { readonly tenantId: string; readonly booking: ChannelBooking }): Promise<keyof ApplyBookingsResult> {
    logger.warn('portal booking in a room with no unit', { tenantId: params.tenantId, externalBookingId: params.booking.externalBookingId });
    await this.dependencies.notifyStaff(buildChannelBookingNotice({
      tenantId: params.tenantId, kind: CHANNEL_BOOKING_NOTICE_KIND.UNLINKED_ROOM, dedupeId: `${params.booking.externalBookingId}:${params.booking.checkIn}:${params.booking.checkOut}`, portal: portalOf(params.booking), period: describePeriod(params.booking),
    }));
    return 'unlinkedRooms';
  }

  private async alertConflict(params: { readonly tenantId: string; readonly booking: ChannelBooking; readonly item: PackageView; readonly portalCode: string; readonly otherCodes: readonly string[] }): Promise<void> {
    logger.warn('portal booking collides with a reservation', { tenantId: params.tenantId, externalBookingId: params.booking.externalBookingId, otherCodes: params.otherCodes });
    await this.dependencies.notifyStaff(buildChannelBookingNotice({
      tenantId: params.tenantId, kind: CHANNEL_BOOKING_NOTICE_KIND.CONFLICT, dedupeId: `${params.booking.externalBookingId}:${params.booking.checkIn}:${params.booking.checkOut}`, portal: portalOf(params.booking), period: describePeriod(params.booking),
      portalCode: params.portalCode, otherCodes: params.otherCodes, packageName: params.item.name,
    }));
  }

  // Codes of the reservations holding any of the nights, on the spaces of the package (the package itself when it has none linked).
  private async findHoldingCodes(params: { readonly tenantId: string; readonly packageId: string; readonly booking: ChannelBooking }): Promise<string[]> {
    const rows = await this.dependencies.database.execute<{ code: string }>(sql`
      SELECT DISTINCT r.code FROM reservation_resource_claims c JOIN reservations r ON r.id = c.reservation_id
      WHERE c.tenant_id = ${params.tenantId} AND r.status IN ('awaiting_payment', 'payment_confirming', 'confirmed')
        AND c.period && daterange(${params.booking.checkIn}::date, ${params.booking.checkOut}::date, '[)')
        AND c.resource_id IN (SELECT resource_id FROM package_resources WHERE package_id = ${params.packageId} UNION SELECT ${params.packageId}::uuid)
      ORDER BY r.code`);
    return rows.map((row) => row.code);
  }
}

function describeNotes(booking: ChannelBooking): string {
  const reference = booking.channelReference ? ` · código ${booking.channelReference}` : '';
  const children = booking.children > 0 ? ` · ${booking.children} criança(s) já contadas nas pessoas (idades não informadas)` : '';
  return `${portalOf(booking)}${reference}${children}`;
}
