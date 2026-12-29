// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { products } from '@adatechnology/catalog-module';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, contacts, reservations } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import type { RecipeStockService } from '@/modules/inventory/recipeStock.service';
import { assertEligibleToOrder } from '@/modules/reservations/orderEligibility.guard';
import { ageOn } from '@/shared/booking/birthday';
import { readIncludedSides, readIsSoldWithDish, sidesAllowanceOf, splitSideLines, type SideOrderLine } from '@/shared/booking/menuSides';
import { readOrderEligibility } from '@/shared/booking/orderEligibility';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { DEFAULT_SITE_LOCALE, type SiteLocale } from '@/shared/i18n/siteLocales';
import { dateColumnInRange } from '@/shared/time/dateRangeQuery';
import { anyOf, buildOrderBy, type SortDirection } from '@/shared/http/listQuery';
import { buildSearchCondition } from '@/shared/text/searchFilter';
import { formatPhone } from '@/shared/text/formatters';
import { insertWithUniqueCode } from '@/shared/text/publicCode';

export const ORDER_STATUSES = ['pending', 'confirmed', 'cancelled', 'delivered'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_CHANNELS = ['whatsapp', 'site'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];
const ORDER_CODE_PREFIX = 'PED';

export type CreateAdvanceOrderParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly contactId: string;
  readonly conversationId?: string | undefined;
  readonly channel?: OrderChannel | undefined;
  readonly reservationId?: string | undefined;
  readonly customerName: string;
  readonly guestEmail?: string | null | undefined;
  readonly locale?: SiteLocale | undefined;
  readonly scheduledFor: string;
  readonly scheduledTime: string;
  readonly people: number;
  readonly notes: string;
  // `online` = the guest will pay it through the gateway (the order is born "awaiting payment"); default `on_site`.
  readonly paymentMode?: 'on_site' | 'online' | undefined;
  readonly items: readonly { readonly menuItemId: string; readonly quantity: number; readonly note?: string | undefined }[];
};

export type AdvanceOrderView = {
  readonly id: string;
  readonly code: string;
  readonly customerName: string;
  readonly contactPhoneFormatted: string;
  readonly conversationId: string | null;
  readonly scheduledFor: string;
  readonly scheduledTime: string;
  readonly people: number;
  readonly notes: string;
  readonly status: OrderStatus;
  readonly preparedAt: string | null;
  readonly channel: OrderChannel;
  readonly reservationId: string | null;
  readonly reservationCode: string | null;
  readonly totalCents: number;
  // Where the money stands: paid at the restaurant (`on_site`), an online payment still to make (`awaiting_payment`) or paid online (`paid`), with the way chosen (pix | card).
  readonly payment: { readonly mode: 'on_site' | 'online'; readonly status: 'on_site' | 'awaiting_payment' | 'paid'; readonly method: string | null; readonly paidAt: string | null };
  // minimumAge: the "+18" pill; customerAge: the orderer's age on the day, when the birth date is on file (staff only, never exported).
  readonly items: { name: string; unitPriceCents: number; quantity: number; note: string; minimumAge: number | null }[];
  readonly customerAge: number | null;
  readonly createdAt: string;
};

export type ListOrdersParams = {
  readonly tenantId: string;
  readonly orderId?: string | undefined;
  // The orders of this guest's own reservations (the guest area), never anyone else's.
  readonly guestAccountId?: string | undefined;
  readonly status?: readonly OrderStatus[] | undefined;
  readonly channel?: readonly OrderChannel[] | undefined;
  readonly sortBy?: string | undefined;
  readonly sortDirection?: SortDirection | undefined;
  readonly search?: string | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly page?: number | undefined;
  readonly perPage?: number | undefined;
};

const DEFAULT_ORDERS_PER_PAGE = 20;
const ORDER_SORT_COLUMNS = {
  code: advanceOrders.code, customerName: advanceOrders.customerName, scheduledFor: advanceOrders.scheduledFor,
  people: advanceOrders.people, totalCents: advanceOrders.totalCents, channel: advanceOrders.channel, status: advanceOrders.status,
} as const;

export class AdvanceOrdersService {
  // Plugged by the application: tells the team an order arrived (after the commit, never inside it).
  onCreated?: (params: { readonly tenantId: string; readonly orderId: string }) => Promise<void>;
  // Plugged by the application: the origin of the order (its reservation's, else the customer's WhatsApp conversation).
  // Plugged by the application: the order was cancelled, so its open online charge is taken off the gateway (after the commit).
  onCancelled?: (params: { readonly tenantId: string; readonly orderId: string }) => Promise<void>;
  resolveAttributionId?: (params: { readonly tenantId: string; readonly contactId: string; readonly reservationId: string | undefined }) => Promise<string | undefined>;

  constructor(private readonly database: Database, private readonly realtimeHub: RealtimeHub, private readonly recipeStock?: Pick<RecipeStockService, 'debitOrder'>) {}

  async announceCreated(params: { readonly tenantId: string; readonly orderId: string }): Promise<void> {
    this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.ORDER, payload: { id: params.orderId } });
    await this.onCreated?.(params);
  }

  async create(params: CreateAdvanceOrderParams): Promise<{ id: string; code: string; totalCents: number }> {
    const ids = params.items.map((item) => item.menuItemId);
    const catalog = await params.executor.select({ id: products.id, name: products.name, priceCents: products.priceInCents, attributes: products.attributes }).from(products)
      .where(and(eq(products.companyId, params.tenantId), inArray(products.id, ids), isNull(products.deletedAt)));
    const lines = linesWithSides(params.items.map((item) => {
      const menuItem = catalog.find((candidate) => candidate.id === item.menuItemId);
      if (!menuItem || menuItem.priceCents === null) throw new ValidationError('Item do cardápio indisponível');
      return {
        menuItemId: menuItem.id, name: menuItem.name, unitPriceCents: menuItem.priceCents, quantity: item.quantity, note: (item.note ?? '').trim().slice(0, 200),
        includedSides: readIncludedSides(menuItem.attributes), isSoldWithDish: readIsSoldWithDish(menuItem.attributes),
      };
    }));
    await assertEligibleToOrder({
      executor: params.executor, tenantId: params.tenantId, contactId: params.contactId, reservationId: params.reservationId, onDate: params.scheduledFor,
      eligibilities: params.items.map((item) => readOrderEligibility(catalog.find((candidate) => candidate.id === item.menuItemId)?.attributes)),
    });
    const attributionId = await this.resolveAttributionId?.({ tenantId: params.tenantId, contactId: params.contactId, reservationId: params.reservationId });
    const totalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
    // Order and items commit together: a failure on the items must not leave an order without lines.
    const order = await params.executor.transaction(async (transaction) => {
      const inserted = await insertWithUniqueCode({
        prefix: ORDER_CODE_PREFIX,
        insert: (code) => transaction.transaction(async (savepoint) => {
          const [row] = await savepoint.insert(advanceOrders).values({
            tenantId: params.tenantId, code, contactId: params.contactId, conversationId: params.conversationId ?? null,
            channel: params.channel ?? 'whatsapp', reservationId: params.reservationId ?? null,
            customerName: params.customerName, guestEmail: params.guestEmail?.trim().toLowerCase() || null, locale: params.locale ?? DEFAULT_SITE_LOCALE, scheduledFor: params.scheduledFor, scheduledTime: params.scheduledTime,
            people: params.people, notes: params.notes, totalCents, paymentMode: params.paymentMode ?? 'on_site', attributionId: attributionId ?? null,
          }).returning();
          if (!row) throw new NotFoundError('Pedido');
          return row;
        }),
      });
      await transaction.insert(advanceOrderItems).values(lines.map((line) => ({ orderId: inserted.id, ...line })));
      return inserted;
    });
    return { id: order.id, code: order.code, totalCents };
  }

  private async minimumAgesOf(productIds: readonly string[]): Promise<Map<string, number>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.database.select({ id: products.id, attributes: products.attributes }).from(products).where(inArray(products.id, [...productIds]));
    return new Map(rows.flatMap((row) => { const age = readOrderEligibility(row.attributes).minimumAge; return age === undefined ? [] : [[row.id, age] as const]; }));
  }

  async list(params: ListOrdersParams): Promise<{ items: AdvanceOrderView[]; total: number }> {
    const conditions = [eq(advanceOrders.tenantId, params.tenantId)];
    if (params.orderId) conditions.push(eq(advanceOrders.id, params.orderId));
    if (params.guestAccountId) conditions.push(inArray(advanceOrders.reservationId, this.database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId)))));
    conditions.push(...anyOf(advanceOrders.status, params.status), ...anyOf(advanceOrders.channel, params.channel));
    conditions.push(...dateColumnInRange(advanceOrders.scheduledFor, params));
    const searchCondition = buildSearchCondition({ search: params.search, textColumns: [advanceOrders.customerName, advanceOrders.code], phoneColumn: contacts.phone });
    if (searchCondition) conditions.push(searchCondition);
    const where = and(...conditions);
    const [totalRow] = await this.database.select({ total: count() }).from(advanceOrders).innerJoin(contacts, eq(contacts.id, advanceOrders.contactId)).where(where);
    const rows = await this.database.select({ order: advanceOrders, phone: contacts.phone, reservationCode: reservations.code, birthDate: reservations.bookerBirthDate }).from(advanceOrders)
      .innerJoin(contacts, eq(contacts.id, advanceOrders.contactId))
      .leftJoin(reservations, eq(reservations.id, advanceOrders.reservationId))
      .where(where).orderBy(...buildOrderBy({ ...params, columns: ORDER_SORT_COLUMNS, fallback: [desc(advanceOrders.scheduledFor), desc(advanceOrders.createdAt)] }))
      .limit(params.perPage ?? DEFAULT_ORDERS_PER_PAGE).offset(((params.page ?? 1) - 1) * (params.perPage ?? DEFAULT_ORDERS_PER_PAGE));
    const orderIds = rows.map((row) => row.order.id);
    const items = orderIds.length === 0 ? [] : await this.database.select().from(advanceOrderItems).where(inArray(advanceOrderItems.orderId, orderIds));
    const minimumAges = await this.minimumAgesOf(items.flatMap((item) => item.menuItemId ?? []));
    return {
      items: rows.map(({ order, phone, reservationCode, birthDate }) => toView({ order, phone, reservationCode, birthDate, minimumAges, items: items.filter((item) => item.orderId === order.id) })),
      total: totalRow?.total ?? 0,
    };
  }

  async setStatus(params: ActorParams & { readonly orderId: string; readonly status: OrderStatus }): Promise<AdvanceOrderView> {
    await this.database.transaction(async (tx) => {
      const order = await this.lockOrder(tx, params);
      const preparedAt = params.status === 'delivered' && order.status !== 'delivered' && order.status !== 'cancelled'
        ? await this.recordPreparation(tx, params, order) : order.preparedAt;
      await tx.update(advanceOrders).set({ status: params.status, preparedAt, updatedAt: new Date() })
        .where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.id, order.id)));
      await recordAudit({
        executor: tx, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
        action: AUDIT_ACTION.ORDER_STATUS_CHANGED, targetKind: 'order', targetId: order.id, metadata: { status: params.status },
      });
    });
    this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.ORDER, payload: { id: params.orderId } });
    if (params.status === 'cancelled') await this.onCancelled?.({ tenantId: params.tenantId, orderId: params.orderId });
    return this.orderView(params);
  }

  async confirmPreparation(params: ActorParams & { readonly orderId: string }): Promise<AdvanceOrderView> {
    const changed = await this.database.transaction(async (tx) => {
      const order = await this.lockOrder(tx, params);
      if (order.preparedAt) return false;
      if (order.status !== 'confirmed') throw new ValidationError('Só pedidos confirmados podem ter o preparo registrado.');
      const preparedAt = await this.recordPreparation(tx, params, order);
      await tx.update(advanceOrders).set({ preparedAt, updatedAt: preparedAt })
        .where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.id, order.id)));
      return true;
    });
    if (changed) this.realtimeHub.publish({ tenantId: params.tenantId, event: REALTIME_EVENT.ORDER, payload: { id: params.orderId } });
    return this.orderView(params);
  }

  private async lockOrder(executor: DatabaseExecutor, params: { tenantId: string; orderId: string }) {
    const [order] = await executor.select({ id: advanceOrders.id, code: advanceOrders.code, status: advanceOrders.status, preparedAt: advanceOrders.preparedAt })
      .from(advanceOrders).where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.id, params.orderId))).for('update');
    if (!order) throw new NotFoundError('Pedido');
    return order;
  }

  private async recordPreparation(executor: DatabaseExecutor, params: ActorParams, order: { id: string; code: string; preparedAt: Date | null }): Promise<Date> {
    if (order.preparedAt) return order.preparedAt;
    await this.recipeStock?.debitOrder(executor, { ...params, orderId: order.id, orderCode: order.code });
    await recordAudit({ executor, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip,
      action: AUDIT_ACTION.ORDER_PREPARED, targetKind: 'order', targetId: order.id });
    return new Date();
  }

  private async orderView({ tenantId, orderId }: { tenantId: string; orderId: string }): Promise<AdvanceOrderView> {
    const [view] = (await this.list({ tenantId, orderId })).items;
    if (!view) throw new NotFoundError('Pedido');
    return view;
  }
}

function toView(params: {
  readonly order: typeof advanceOrders.$inferSelect;
  readonly phone: string;
  readonly reservationCode: string | null;
  readonly birthDate: string | null;
  readonly minimumAges: ReadonlyMap<string, number>;
  readonly items: (typeof advanceOrderItems.$inferSelect)[];
}): AdvanceOrderView {
  const { order } = params;
  return {
    id: order.id,
    code: order.code,
    customerName: order.customerName,
    contactPhoneFormatted: formatPhone(params.phone),
    conversationId: order.conversationId,
    scheduledFor: order.scheduledFor,
    scheduledTime: order.scheduledTime,
    people: order.people,
    notes: order.notes,
    status: order.status as OrderStatus,
    preparedAt: order.preparedAt?.toISOString() ?? null,
    channel: order.channel as OrderChannel,
    reservationId: order.reservationId,
    reservationCode: params.reservationCode,
    totalCents: order.totalCents,
    payment: { mode: order.paymentMode as 'on_site' | 'online', status: order.paymentMode === 'online' ? (order.paidAt === null ? 'awaiting_payment' : 'paid') : 'on_site', method: order.paymentMethod, paidAt: order.paidAt?.toISOString() ?? null },
    items: params.items.map((item) => ({ name: item.name, unitPriceCents: item.unitPriceCents, quantity: item.quantity, note: item.note, minimumAge: item.menuItemId ? params.minimumAges.get(item.menuItemId) ?? null : null })),
    customerAge: params.birthDate ? ageOn(params.birthDate, order.scheduledFor) ?? null : null,
    createdAt: order.createdAt.toISOString(),
  };
}

const INCLUDED_SIDE_SUFFIX = ' (incluso no prato)';
const SIDES_WITHOUT_DISH_MESSAGE = 'Acompanhamento só pode ser pedido junto com um prato';

export class SidesWithoutDishError extends ValidationError {
  constructor() {
    super(SIDES_WITHOUT_DISH_MESSAGE, { field: 'items' });
  }
}

type PricedOrderLine = SideOrderLine & { readonly menuItemId: string; readonly name: string; readonly note: string };
type StoredOrderLine = { readonly menuItemId: string; readonly name: string; readonly unitPriceCents: number; readonly quantity: number; readonly note: string };

// Sides only come with a dish that includes them: the included ones are stored at no cost, the extras at their price.
export function linesWithSides(lines: readonly PricedOrderLine[]): StoredOrderLine[] {
  if (sidesAllowanceOf(lines).hasSidesWithoutDish) throw new SidesWithoutDishError();
  return splitSideLines(lines).flatMap(({ line, includedQuantity, extraQuantity }) => {
    const base = { menuItemId: line.menuItemId, note: line.note };
    const included = includedQuantity > 0 ? [{ ...base, name: `${line.name}${INCLUDED_SIDE_SUFFIX}`, unitPriceCents: 0, quantity: includedQuantity }] : [];
    const extra = extraQuantity > 0 ? [{ ...base, name: line.name, unitPriceCents: line.unitPriceCents, quantity: extraQuantity }] : [];
    return [...included, ...extra];
  });
}
