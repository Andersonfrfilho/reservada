// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import type { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import type { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { availableItems } from '@/modules/whatsapp/flows/flowContext';
import type { Tenant } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { minutesFromTime, readLocalClock } from '@/shared/time/dates';

import type { ReservationView } from './reservation.types';
import type { ReservationsService } from './reservations.service';
import { checkTableSlot } from './tableBookingHours';

export type SiteOrderLine = { readonly menuItemId: string; readonly quantity: number; readonly note?: string | undefined };

export type TableBookingParams = {
  readonly tenant: Tenant;
  readonly guestAccountId: string | undefined;
  readonly ip: string;
  readonly booking: {
    readonly guestName: string; readonly guestPhone: string; readonly guestEmail: string | null;
    readonly date: string; readonly time: string; readonly people: number; readonly notes: string;
    readonly items: readonly SiteOrderLine[];
  };
};

export type StayOrderParams = {
  readonly tenant: Tenant;
  readonly guestAccountId: string;
  readonly guest: { readonly name: string; readonly phone: string };
  readonly order: {
    readonly reservationCode: string; readonly date: string; readonly time: string;
    readonly people: number; readonly notes: string; readonly items: readonly SiteOrderLine[];
  };
};

export type SiteBookingResult = { readonly code: string; readonly status: string; readonly orderCode: string | null };

const NO_ITEMS_MESSAGE = 'Escolha ao menos um prato';

// Table bookings and guest-area orders from the site: same validation the WhatsApp bot applies to its orders
// (date from today on, time inside the restaurant hours, dishes served that day and hour).
export class SiteBookingsService {
  constructor(
    private readonly database: Database,
    private readonly reservationsService: ReservationsService,
    private readonly advanceOrdersService: AdvanceOrdersService,
    private readonly menuItemsService: MenuItemsService,
    private readonly contactsRepository: ContactsRepository,
  ) {}

  async createTableBooking(params: TableBookingParams): Promise<SiteBookingResult> {
    const { tenant, booking } = params;
    this.assertSlot({ tenant, date: booking.date, time: booking.time });
    const lines = await this.validateLines({ tenant, date: booking.date, time: booking.time, items: booking.items, isRequired: false });
    const created = await this.database.transaction(async (transaction) => {
      const reservation = await this.reservationsService.create({
        executor: transaction, tenantId: tenant.id, channel: 'site', guestAccountId: params.guestAccountId, ip: params.ip,
        input: {
          kind: 'restaurant', packageId: null, guestName: booking.guestName, guestPhone: booking.guestPhone, guestEmail: booking.guestEmail,
          checkIn: booking.date, checkOut: null, guests: booking.people, reservedTime: booking.time, notes: booking.notes,
        },
      });
      if (lines.length === 0) return { reservation, orderId: undefined, orderCode: null };
      const contact = await this.contactsRepository.upsert({ executor: transaction, tenantId: tenant.id, phone: booking.guestPhone, name: booking.guestName });
      const order = await this.advanceOrdersService.create({
        executor: transaction, tenantId: tenant.id, contactId: contact.id, channel: 'site', reservationId: reservation.id,
        customerName: booking.guestName, scheduledFor: booking.date, scheduledTime: booking.time, people: booking.people, notes: '', items: lines,
      });
      return { reservation, orderId: order.id, orderCode: order.code };
    });
    await this.announce({ tenantId: tenant.id, reservation: created.reservation, orderId: created.orderId });
    return { code: created.reservation.code, status: created.reservation.status, orderCode: created.orderCode };
  }

  async createStayOrder(params: StayOrderParams): Promise<SiteBookingResult> {
    const { tenant, order } = params;
    const stay = (await this.reservationsService.listForGuest({ tenantId: tenant.id, guestAccountId: params.guestAccountId }))
      .find((row) => row.code === order.reservationCode && row.kind === 'lodging' && (row.status === 'pending' || row.status === 'confirmed'));
    if (!stay) throw new NotFoundError('Reserva');
    if (order.date < stay.checkIn || order.date > (stay.checkOut ?? stay.checkIn)) throw new ValidationError('Escolha um dia da sua estadia', { field: 'date' });
    this.assertSlot({ tenant, date: order.date, time: order.time });
    const lines = await this.validateLines({ tenant, date: order.date, time: order.time, items: order.items, isRequired: true });
    const created = await this.database.transaction(async (transaction) => {
      const contact = await this.contactsRepository.upsert({ executor: transaction, tenantId: tenant.id, phone: params.guest.phone, name: params.guest.name });
      return this.advanceOrdersService.create({
        executor: transaction, tenantId: tenant.id, contactId: contact.id, channel: 'site', reservationId: stay.id,
        customerName: params.guest.name, scheduledFor: order.date, scheduledTime: order.time, people: order.people, notes: order.notes, items: lines,
      });
    });
    await this.advanceOrdersService.announceCreated({ tenantId: tenant.id, orderId: created.id });
    return { code: stay.code, status: stay.status, orderCode: created.code };
  }

  private async announce(params: { readonly tenantId: string; readonly reservation: ReservationView; readonly orderId: string | undefined }): Promise<void> {
    await this.reservationsService.announceCreated({ tenantId: params.tenantId, view: params.reservation });
    if (params.orderId) await this.advanceOrdersService.announceCreated({ tenantId: params.tenantId, orderId: params.orderId });
  }

  private assertSlot(params: { readonly tenant: Tenant; readonly date: string; readonly time: string }): void {
    const { tenant, date, time } = params;
    const clock = readLocalClock({ now: new Date(), timezone: tenant.timezone });
    if (date < clock.date) throw new ValidationError('Escolha uma data de hoje em diante', { field: 'date' });
    if (date === clock.date && minutesFromTime(time) <= clock.minutesOfDay) throw new ValidationError('Escolha um horário que ainda não passou', { field: 'time' });
    const slot = checkTableSlot({ businessHours: tenant.businessHours, exceptions: tenant.businessExceptions, date, time });
    if (slot === 'closed-day') throw new ValidationError('O restaurante não abre nesse dia', { field: 'date' });
    if (slot === 'outside-hours') throw new ValidationError('Escolha um horário dentro do funcionamento', { field: 'time' });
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
