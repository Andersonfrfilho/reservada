// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_KIND, CHARGE_STATUS, type ChargeKind } from '@adatechnology/payment-contracts';
import { ChargeInvalidStateError, type ChargeModule, type StoredCharge } from '@adatechnology/payment-module';
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { advanceOrders, reservations } from '@/infra/database/schema';
import { REALTIME_EVENT, type RealtimeHub } from '@/infra/http/realtimeHub';
import { PANEL_LINK, STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { installmentOptionsOf, maxInstallmentsFor } from '@/shared/booking/cardInstallments';
import { pixDiscountCents } from '@/shared/booking/pixDiscount';
import { PAYMENT_METHOD } from '@/shared/booking/paymentTerms';
import { NotFoundError, PaymentAlreadyReceivedError, ValidationError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { isOrderPaymentEnabled } from '@/modules/tenants/companySwitches';
import type { TenantsService } from '@/modules/tenants/tenants.service';

import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import type { StripeConnectionService } from './stripeConnection.service';
import { BRAZILIAN_CURRENCY, ORDER_CHARGE_DESCRIPTION, ORDER_CHARGE_EXPIRY_HOURS, ORDER_CHARGE_PURPOSE, ORDER_CHARGE_REFERENCE_PREFIX, RESERVATION_PAYMENT_STATE, type ReservationPaymentState } from './reservationCharge.constant';
import type { EmbeddedPaymentView, GuestChargeView, GuestPaymentView } from './reservationCharge.types';
import type { ReservationChargeService } from './reservationCharge.service';
import { toGuestView } from './reservationPaymentState';

const logger = createLogger('order-payment');
const MILLISECONDS_PER_HOUR = 3_600_000;

export const ORDER_PAYMENT_MODE = { ON_SITE: 'on_site', ONLINE: 'online' } as const;
export type OrderPaymentMode = (typeof ORDER_PAYMENT_MODE)[keyof typeof ORDER_PAYMENT_MODE];
export const ORDER_PAYMENT_METHODS = ['pix', 'card'] as const;
export type OrderPaymentMethod = (typeof ORDER_PAYMENT_METHODS)[number];
// What the guest reads about the order's money: nothing to pay online, an online payment still to make, or paid.
export const ORDER_PAYMENT_STATUS = { ON_SITE: 'on_site', AWAITING_PAYMENT: 'awaiting_payment', PAID: 'paid' } as const;
export type OrderPaymentStatus = (typeof ORDER_PAYMENT_STATUS)[keyof typeof ORDER_PAYMENT_STATUS];

export const buildOrderChargeReference = (orderId: string): string => `${ORDER_CHARGE_REFERENCE_PREFIX}${orderId}`;
export function orderIdOfReference(reference: string): string | undefined {
  return reference.startsWith(ORDER_CHARGE_REFERENCE_PREFIX) ? reference.slice(ORDER_CHARGE_REFERENCE_PREFIX.length) : undefined;
}
// One charge per order and attempt: the key changes with every new charge (a way swapped or a lapsed charge made again).
const buildOrderIdempotencyKey = (params: { readonly orderId: string; readonly attempt: number }): string => `${params.orderId}:dishes:${params.attempt}`;

export type OrderPaymentView = {
  readonly code: string;
  readonly mode: OrderPaymentMode;
  readonly method: OrderPaymentMethod | null;
  readonly status: OrderPaymentStatus;
  readonly totalCents: number;
  // Whether the company charges online at all (a connected gateway); false hides "pay now" on the site.
  readonly isOnlineAvailable: boolean;
  // The company's Pix discount (percent) and what it would take off this order, so the site can show the saving before the guest picks Pix.
  readonly pixDiscountPercent: number;
  readonly pixDiscountCents: number;
  readonly payment: GuestPaymentView | null;
};

type OrderRow = typeof advanceOrders.$inferSelect;

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'createCharge' | 'listByReference' | 'cancelCharge'> & Partial<Pick<ChargeModule['useCases'], 'resumeEmbeddedCharge'>>;
  readonly stripe: Pick<StripeConnectionService, 'getSummary'>;
  // Same gateway routing and "is the company charging" rule as the stay's charges.
  readonly routing: Pick<ReservationChargeService, 'routeOf' | 'isEnabled'>;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly realtimeHub: RealtimeHub;
  readonly notifyStaff: NotifyStaff;
  // The CPF a signed-in guest kept on the account (sealed): sent to the gateway when there is one.
  readonly storedPayerDocument?: ((scope: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<string | undefined>) | undefined;
  readonly now?: (() => Date) | undefined;
};

// The online payment of a dish order: Pix and card through the same gateway and screens as the stay, with the order as the thing being paid. Paying at the restaurant stays the default;
// choosing online creates the charge, paying on site again takes the open charge back, and a paid order can no longer change.
export class OrderPaymentService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async guestView(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<OrderPaymentView> {
    return this.viewOf(await this.findOwned(params));
  }

  // "Pagar agora" with Pix or card: creates (or reuses) the order's charge. A different way than the one open takes the old charge off the gateway first.
  async choose(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly method: OrderPaymentMethod }): Promise<OrderPaymentView> {
    const order = await this.findOwned(params);
    this.assertPayable(order);
    if (!(await this.isOnlineAvailable(order.tenantId))) throw new ValidationError('Esta empresa ainda não recebe pagamento online');
    const reference = buildOrderChargeReference(order.id);
    const route = await this.dependencies.routing.routeOf({ tenantId: order.tenantId, method: params.method });
    const existing = await this.dependencies.charges.listByReference({ tenantKey: order.tenantId, reference });
    const amountCents = await this.amountOf(order, params.method);
    const reusable = existing.find((charge) => charge.status === CHARGE_STATUS.PENDING && charge.provider === route.provider && charge.kind === route.kind && charge.amountCents === amountCents);
    if (!reusable) {
      await this.cancelPending(existing, order.tenantId);
      await this.createCharge({ order, method: params.method, route, attempt: existing.length });
    }
    await this.dependencies.database.update(advanceOrders).set({ paymentMode: ORDER_PAYMENT_MODE.ONLINE, paymentMethod: params.method, updatedAt: this.now() })
      .where(and(eq(advanceOrders.tenantId, order.tenantId), eq(advanceOrders.id, order.id)));
    this.publish(order);
    return this.viewOf({ ...order, paymentMode: ORDER_PAYMENT_MODE.ONLINE, paymentMethod: params.method });
  }

  // "Pagar no restaurante": back to the default; whatever was still open at the gateway is taken off so it cannot be paid by mistake.
  async switchToOnSite(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<OrderPaymentView> {
    const order = await this.findOwned(params);
    this.assertPayable(order);
    await this.cancelPending(await this.dependencies.charges.listByReference({ tenantKey: order.tenantId, reference: buildOrderChargeReference(order.id) }), order.tenantId);
    await this.dependencies.database.update(advanceOrders).set({ paymentMode: ORDER_PAYMENT_MODE.ON_SITE, paymentMethod: null, updatedAt: this.now() })
      .where(and(eq(advanceOrders.tenantId, order.tenantId), eq(advanceOrders.id, order.id)));
    this.publish(order);
    return this.viewOf({ ...order, paymentMode: ORDER_PAYMENT_MODE.ON_SITE, paymentMethod: null });
  }

  // A cancelled order has nothing left to charge: the open charge is taken off the gateway (best effort; a paid one is the team's refund to make).
  async cancelOpenCharges(params: { readonly tenantId: string; readonly orderId: string }): Promise<void> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildOrderChargeReference(params.orderId) });
    await this.cancelPending(charges, params.tenantId).catch((error: unknown) => logger.warn('order charges not cancelled', { orderId: params.orderId, error: describeError(error) }));
  }

  // The gateway confirmed the money (called by the settlement hook, which repeats until it concludes, so this is idempotent).
  async settlePaid(charge: StoredCharge): Promise<void> {
    const orderId = orderIdOfReference(charge.reference);
    if (!orderId) return;
    const [paid] = await this.dependencies.database.update(advanceOrders).set({ paidAt: this.now(), paymentMode: ORDER_PAYMENT_MODE.ONLINE, updatedAt: this.now() })
      .where(and(eq(advanceOrders.tenantId, charge.tenantKey), eq(advanceOrders.id, orderId), isNull(advanceOrders.paidAt))).returning();
    if (!paid) return;
    this.publish(paid);
    await this.dependencies.notifyStaff({
      tenantId: paid.tenantId, category: STAFF_NOTIFICATION_CATEGORY.ORDER, title: `Pedido pago online · ${paid.code}`,
      message: 'O pagamento do pedido de pratos caiu.', link: PANEL_LINK.ORDER(paid.code), dedupeKey: `order:paid:${charge.id}`,
    });
  }

  // A refund or chargeback of an order's charge: the order is no longer paid, and the team is told to look at it.
  async settleReversed(charge: StoredCharge): Promise<void> {
    const orderId = orderIdOfReference(charge.reference);
    if (!orderId) return;
    const [order] = await this.dependencies.database.update(advanceOrders).set({ paidAt: null, updatedAt: this.now() })
      .where(and(eq(advanceOrders.tenantId, charge.tenantKey), eq(advanceOrders.id, orderId))).returning();
    if (!order) return;
    this.publish(order);
    await this.dependencies.notifyStaff({
      tenantId: order.tenantId, category: STAFF_NOTIFICATION_CATEGORY.ORDER, title: `Estorno ou contestação do pedido · ${order.code}`,
      message: 'O provedor registrou a devolução ou a contestação do pagamento deste pedido. Abra o pedido para conferir.', link: PANEL_LINK.ORDER(order.code), dedupeKey: `order:reversed:${charge.id}`,
    });
  }

  // The company's switch (Empresa > Reservas, on by default) and a gateway ready to charge.
  async isOnlineAvailable(tenantId: string): Promise<boolean> {
    if (!isOrderPaymentEnabled(await this.dependencies.tenantsService.getSiteSettings(tenantId))) return false;
    return this.dependencies.routing.isEnabled(tenantId);
  }

  private assertPayable(order: OrderRow): void {
    if (order.paidAt !== null) throw new PaymentAlreadyReceivedError('Este pedido já foi pago.');
    if (order.status === 'cancelled' || order.status === 'delivered') throw new ValidationError('Este pedido não pode mais ser pago online');
  }

  private async amountOf(order: OrderRow, method: OrderPaymentMethod): Promise<number> {
    if (method !== PAYMENT_METHOD.PIX) return order.totalCents;
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(order.tenantId)).bookingRules);
    return order.totalCents - pixDiscountCents({ amountCents: order.totalCents, percent: rules.pixDiscountPercent });
  }

  private async createCharge(params: { readonly order: OrderRow; readonly method: OrderPaymentMethod; readonly route: { readonly provider: string; readonly kind: ChargeKind }; readonly attempt: number }): Promise<void> {
    const { order } = params;
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(order.tenantId)).bookingRules);
    const amountCents = await this.amountOf(order, params.method);
    const [account] = order.reservationId === null ? [] : await this.dependencies.database.select({ guestAccountId: reservations.guestAccountId }).from(reservations).where(eq(reservations.id, order.reservationId));
    const document = account?.guestAccountId ? await this.dependencies.storedPayerDocument?.({ tenantId: order.tenantId, guestAccountId: account.guestAccountId }).catch(() => undefined) : undefined;
    await this.dependencies.charges.createCharge({
      ...(params.route.kind === CHARGE_KIND.PAYMENT_LINK ? { maxInstallments: maxInstallmentsFor({ totalCents: amountCents, ...rules }) } : {}),
      tenantKey: order.tenantId, provider: params.route.provider as typeof PAYMENT_PROVIDER.ASAAS, kind: params.route.kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY },
      reference: buildOrderChargeReference(order.id), purpose: ORDER_CHARGE_PURPOSE, description: `${ORDER_CHARGE_DESCRIPTION} ${order.code}`,
      idempotencyKey: buildOrderIdempotencyKey({ orderId: order.id, attempt: params.attempt }), expiresAt: new Date(this.now().getTime() + ORDER_CHARGE_EXPIRY_HOURS * MILLISECONDS_PER_HOUR),
      payer: { name: order.customerName, email: order.guestEmail ?? undefined, document, address: undefined },
    });
  }

  // One by one: each cancellation takes its own lock and talks to the gateway. A charge paid in the meantime refuses the cancellation, which is the same "already paid" answer.
  private async cancelPending(charges: readonly StoredCharge[], tenantId: string): Promise<void> {
    for (const charge of charges.filter((candidate) => candidate.status === CHARGE_STATUS.PENDING)) {
      try {
        await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: tenantId });
      } catch (error) {
        if (error instanceof ChargeInvalidStateError) throw new PaymentAlreadyReceivedError('Este pedido já foi pago.');
        throw error;
      }
    }
  }

  private publish(order: Pick<OrderRow, 'tenantId' | 'id'>): void {
    this.dependencies.realtimeHub.publish({ tenantId: order.tenantId, event: REALTIME_EVENT.ORDER, payload: { id: order.id } });
  }

  // BOLA: the order must hang from one of this guest's own reservations in this company; anything else is a 404 that does not say whether it exists.
  private async findOwned(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<OrderRow> {
    const [found] = await this.dependencies.database.select({ order: advanceOrders }).from(advanceOrders)
      .innerJoin(reservations, eq(reservations.id, advanceOrders.reservationId))
      .where(and(eq(advanceOrders.tenantId, params.tenantId), eq(advanceOrders.code, params.code), eq(reservations.tenantId, params.tenantId), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!found) throw new NotFoundError('Pedido');
    return found.order;
  }

  private async viewOf(order: OrderRow): Promise<OrderPaymentView> {
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(order.tenantId)).bookingRules);
    const pixSaving = pixDiscountCents({ amountCents: order.totalCents, percent: rules.pixDiscountPercent });
    const isOnlineAvailable = await this.isOnlineAvailable(order.tenantId);
    const mode = order.paymentMode as OrderPaymentMode;
    const base = {
      code: order.code, mode, method: order.paymentMethod as OrderPaymentMethod | null, totalCents: order.totalCents, isOnlineAvailable, pixDiscountPercent: rules.pixDiscountPercent, pixDiscountCents: pixSaving,
    };
    if (mode === ORDER_PAYMENT_MODE.ON_SITE && order.paidAt === null) return { ...base, status: ORDER_PAYMENT_STATUS.ON_SITE, payment: null };
    const charges = await this.dependencies.charges.listByReference({ tenantKey: order.tenantId, reference: buildOrderChargeReference(order.id) });
    const payment = await this.guestPaymentOf({ order, charges, rules });
    return { ...base, status: order.paidAt === null ? ORDER_PAYMENT_STATUS.AWAITING_PAYMENT : ORDER_PAYMENT_STATUS.PAID, payment };
  }

  // The stay's guest view of charges, read over the order's: same shapes, so the site draws the same Pix, card and wallet screens. The Pix discount and the "this would cost less by Pix" offer are the order's.
  private async guestPaymentOf(params: { readonly order: OrderRow; readonly charges: readonly StoredCharge[]; readonly rules: ReturnType<typeof resolveBookingRules> }): Promise<GuestPaymentView> {
    const { order, rules } = params;
    const charges = params.charges.filter((charge) => charge.status === CHARGE_STATUS.PENDING || charge.status === CHARGE_STATUS.APPROVED);
    const state: ReservationPaymentState = charges.some((charge) => charge.status === CHARGE_STATUS.APPROVED) ? RESERVATION_PAYMENT_STATE.PAID
      : charges.some((charge) => charge.status === CHARGE_STATUS.PENDING) ? RESERVATION_PAYMENT_STATE.READY : RESERVATION_PAYMENT_STATE.NONE;
    const embedded = await this.resumeEmbedded(order, charges);
    const view = toGuestView({ state, charges, creationJob: undefined, holdExpiresAt: null }, embedded, (totalCents) => installmentOptionsOf({ totalCents, ...rules }), null, 0);
    const withOrderPix = (charge: GuestChargeView): GuestChargeView => {
      if (charge.kind === 'pix') return { ...charge, pixDiscountCents: Math.max(0, order.totalCents - charge.amountCents) };
      const saving = pixDiscountCents({ amountCents: charge.amountCents, percent: rules.pixDiscountPercent });
      const isOpenCard = charge.status === CHARGE_STATUS.PENDING && (charge.kind === 'payment_link' || charge.kind === 'embedded');
      return saving > 0 && isOpenCard ? { ...charge, pixOffer: { amountCents: charge.amountCents - saving, discountCents: saving, percent: rules.pixDiscountPercent } } : charge;
    };
    return { ...view, charges: view.charges.map(withOrderPix), wallet: view.wallet ? withOrderPix(view.wallet) : null };
  }

  // The Stripe card form needs the PaymentIntent's client secret, asked to the gateway on every read and never stored.
  private async resumeEmbedded(order: OrderRow, charges: readonly StoredCharge[]): Promise<ReadonlyMap<string, EmbeddedPaymentView>> {
    const embedded = new Map<string, EmbeddedPaymentView>();
    const open = charges.filter((charge) => charge.kind === CHARGE_KIND.EMBEDDED && charge.status === CHARGE_STATUS.PENDING);
    const resume = this.dependencies.charges.resumeEmbeddedCharge;
    if (open.length === 0 || !resume) return embedded;
    const summary = await this.dependencies.stripe.getSummary(order.tenantId);
    if (!summary.isConfigured) return embedded;
    for (const charge of open) {
      const result = await resume({ chargeId: charge.id, tenantKey: order.tenantId }).catch((error: unknown) => {
        logger.warn('embedded order charge could not be resumed', { orderId: order.id, chargeId: charge.id, error: describeError(error) });
        return undefined;
      });
      if (result) embedded.set(charge.id, { provider: PAYMENT_PROVIDER.STRIPE, publishableKey: summary.publishableKey, clientSecret: result.clientSecret });
    }
    return embedded;
  }
}
