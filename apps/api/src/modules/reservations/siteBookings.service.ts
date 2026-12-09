// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { availableItems } from '@/modules/whatsapp/flows/flowContext';
import { isOrderPaymentEnabled } from '@/modules/tenants/companySwitches';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { resolveBirthDate, type Gender } from '@/shared/booking/welcome';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import type { PreparedCompanion } from './reservationCompanion.rules';
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { LIVE_RESERVATION_STATUSES, type ReservationView } from './reservation.types';
import type { ReservationsService } from './reservations.service';
import { assertTableSlot } from './tableBookingHours';

export type SiteOrderLine = { readonly menuItemId: string; readonly quantity: number; readonly note?: string | undefined };

export type TableBookingParams = {
  readonly tenant: Tenant;
  readonly guestAccountId: string | undefined;
  readonly ip: string;
  readonly locale?: SiteLocale | undefined;
  readonly booking: {
    readonly guestName: string; readonly guestPhone: string; readonly guestEmail: string | null;
    readonly date: string; readonly time: string; readonly people: number; readonly notes: string;
    readonly adults: number; readonly children: number; readonly childrenAges: readonly number[]; readonly childrenMonths: readonly (number | null)[]; readonly cribsNeeded: number; readonly companions: readonly PreparedCompanion[];
    readonly bookerGender?: Gender | null | undefined; readonly bookerBirthDate?: string | null | undefined; readonly occasionKind?: string | null | undefined; readonly occasionNote?: string | null | undefined; readonly occasionDate?: string | null | undefined; readonly lovesNote?: string | null | undefined;
    readonly offersConsent?: boolean | undefined;
    readonly items: readonly SiteOrderLine[];
  };
};

export type StayOrderParams = {
  readonly tenant: Tenant;
  readonly guestAccountId: string;
  readonly guest: { readonly name: string; readonly phone: string; readonly email?: string | null | undefined };
  readonly locale?: SiteLocale | undefined;
  readonly order: {
    readonly reservationCode: string; readonly date: string; readonly time: string;
    readonly people: number; readonly notes: string; readonly items: readonly SiteOrderLine[];
    // `online`: the guest goes on to pay the order through the gateway; the default is paying at the restaurant.
    readonly paymentMode?: 'on_site' | 'online' | undefined;
    // Asked inline when an item has a minimum age and none is on file; kept on the stay.
    readonly birthDate?: string | null | undefined;
  };
};

export type SiteBookingResult = { readonly code: string; readonly status: string; readonly orderCode: string | null };

// What the route needs after creating: the public result plus the ids marketing attaches to (never sent to the client).
export type SiteBookingCreated = { readonly result: SiteBookingResult; readonly reservationId: string; readonly orderId: string | null };

const NO_ITEMS_MESSAGE = 'Escolha ao menos um prato';

// Table bookings and guest-area orders from the site: same validation the WhatsApp bot applies to its orders
// (date from today on, time inside the restaurant hours, dishes served that day and hour).
const GUEST_ORDERS_LIMIT = 50;

export class SiteBookingsService {
  constructor(
    private readonly database: Database,
    private readonly reservationsService: ReservationsService,
    private readonly advanceOrdersService: AdvanceOrdersService,
    private readonly menuItemsService: MenuItemsService,
    private readonly contactsRepository: ContactsRepository,
  ) {}

  // The guest area's list: the latest 50 orders of the guest's own reservations.
  ordersOfGuest(params: { readonly tenantId: string; readonly guestAccountId: string }) {
    return this.advanceOrdersService.list({ tenantId: params.tenantId, guestAccountId: params.guestAccountId, perPage: GUEST_ORDERS_LIMIT, page: 1 });
  }

  async createTableBooking(params: TableBookingParams): Promise<SiteBookingCreated> {
    const { tenant, booking } = params;
    assertTableSlot({ tenant, date: booking.date, time: booking.time });
    const lines = await this.validateLines({ tenant, date: booking.date, time: booking.time, items: booking.items, isRequired: false });
    let createdReservationId: string | undefined;
    const created = await this.database.transaction(async (transaction) => {
      const reservation = await this.reservationsService.create({
        executor: transaction, tenantId: tenant.id, channel: 'site', guestAccountId: params.guestAccountId, ip: params.ip, locale: params.locale,
        input: {
          kind: 'restaurant', packageId: null, guestName: booking.guestName, guestPhone: booking.guestPhone, guestEmail: booking.guestEmail,
          checkIn: booking.date, checkOut: null, guests: booking.people, adults: booking.adults, children: booking.children, childrenAges: booking.childrenAges, childrenMonths: booking.childrenMonths, cribsNeeded: booking.cribsNeeded,
          bookerGender: booking.bookerGender, bookerBirthDate: booking.bookerBirthDate, occasionKind: booking.occasionKind, occasionNote: booking.occasionNote, occasionDate: booking.occasionDate, lovesNote: booking.lovesNote,
          offersConsent: booking.offersConsent, companions: booking.companions, reservedTime: booking.time, notes: booking.notes,
        },
      });
      createdReservationId = reservation.id;
      if (lines.length === 0) return { reservation, orderId: undefined, orderCode: null };
      const contact = await this.contactsRepository.upsert({ executor: transaction, tenantId: tenant.id, phone: booking.guestPhone, name: booking.guestName });
      const order = await this.advanceOrdersService.create({
        executor: transaction, tenantId: tenant.id, contactId: contact.id, channel: 'site', reservationId: reservation.id,
        customerName: booking.guestName, guestEmail: booking.guestEmail, locale: params.locale, scheduledFor: booking.date, scheduledTime: booking.time, people: booking.people, notes: '', items: lines,
      });
      return { reservation, orderId: order.id, orderCode: order.code };
    }).catch(async (error: unknown) => {
      // The reservation rolled back with the order; the coupon use it took lives in the module's own connection.
      if (createdReservationId) await this.reservationsService.releaseCoupon({ tenantId: tenant.id, reservationId: createdReservationId });
      throw error;
    });
    await this.announce({ tenantId: tenant.id, reservation: created.reservation, orderId: created.orderId });
    return { result: { code: created.reservation.code, status: created.reservation.status, orderCode: created.orderCode }, reservationId: created.reservation.id, orderId: created.orderId ?? null };
  }

  async createStayOrder(params: StayOrderParams): Promise<SiteBookingCreated> {
    const { tenant, order } = params;
    const stay = (await this.reservationsService.listForGuest({ tenantId: tenant.id, guestAccountId: params.guestAccountId }))
      .find((row) => row.code === order.reservationCode && row.kind === 'lodging' && (row.status === 'pending' || LIVE_RESERVATION_STATUSES.some((status) => status === row.status)));
    if (!stay) throw new NotFoundError('Reserva');
    if (order.date < stay.checkIn || order.date > (stay.checkOut ?? stay.checkIn)) throw new ValidationError('Escolha um dia da sua estadia', { field: 'date' });
    assertTableSlot({ tenant, date: order.date, time: order.time });
    const lines = await this.validateLines({ tenant, date: order.date, time: order.time, items: order.items, isRequired: true });
    const created = await this.database.transaction(async (transaction) => {
      const contact = await this.contactsRepository.upsert({ executor: transaction, tenantId: tenant.id, phone: params.guest.phone, name: params.guest.name });
      const birthDate = resolveBirthDate({ value: order.birthDate, field: 'birthDate' });
      if (birthDate) await transaction.update(reservations).set({ bookerBirthDate: birthDate }).where(and(eq(reservations.id, stay.id), isNull(reservations.bookerBirthDate)));
      return this.advanceOrdersService.create({
        executor: transaction, tenantId: tenant.id, contactId: contact.id, channel: 'site', reservationId: stay.id,
        customerName: params.guest.name, guestEmail: params.guest.email ?? stay.guestEmail, locale: params.locale, scheduledFor: order.date, scheduledTime: order.time, people: order.people, notes: order.notes, items: lines, paymentMode: order.paymentMode === 'online' && isOrderPaymentEnabled(tenant.siteSettings) ? 'online' : 'on_site',
      });
    });
    await this.advanceOrdersService.announceCreated({ tenantId: tenant.id, orderId: created.id });
    return { result: { code: stay.code, status: stay.status, orderCode: created.code }, reservationId: stay.id, orderId: created.id };
  }

  private async announce(params: { readonly tenantId: string; readonly reservation: ReservationView; readonly orderId: string | undefined }): Promise<void> {
    await this.reservationsService.announceCreated({ tenantId: params.tenantId, view: params.reservation });
    if (params.orderId) await this.advanceOrdersService.announceCreated({ tenantId: params.tenantId, orderId: params.orderId });
  }

  private async validateLines(params: {
    readonly tenant: Tenant; readonly date: string; readonly time: string; readonly items: readonly SiteOrderLine[]; readonly isRequired: boolean;
  }): Promise<SiteOrderLine[]> {
    const merged = new Map<string, SiteOrderLine>();
    for (const item of params.items) {
      const earlier = merged.get(item.menuItemId);
      merged.set(item.menuItemId, earlier ? { ...earlier, quantity: earlier.quantity + item.quantity } : item);
    }
    const lines = [...merged.values()];
    if (lines.length === 0 && params.isRequired) throw new ValidationError(NO_ITEMS_MESSAGE, { field: 'items' });
    if (lines.length === 0) return [];
    const served = availableItems({
      items: await this.menuItemsService.list({ tenantId: params.tenant.id, onlyAvailable: true }), date: params.date, time: params.time,
    });
    if (lines.some((line) => !served.some((item) => item.id === line.menuItemId))) {
      throw new ValidationError('Algum prato não é servido nesse dia e horário', { field: 'items' });
    }
    return lines;
  }
}
