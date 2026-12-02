// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { QuoteService } from '@/modules/quotes/quoteStay.service';
import { QUOTE_STATUS } from '@/modules/quotes/quote.constant';
import type { PricedStayQuote } from '@/modules/quotes/quoteStay.types';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { resolveParty } from '@/shared/booking/party';
import { PAYMENT_METHOD, QUOTE_CHANNEL, type PaymentMethod, type QuoteChannel } from '@/shared/booking/paymentTerms';
import { createConcurrencyLimiter } from '@/shared/concurrency/createConcurrencyLimiter';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { guardOverlap } from './guardOverlap';
import { assertHoldLimit, expireCollidingHolds, HOLD_STATUS } from './holdGuards';
import { CHANGE_ORIGIN, diffReservationRows } from './reservationChanges';
import type { ReservationChannel, ReservationHoldTerms, ReservationInput, ReservationRow, ReservationView } from './reservation.types';
import type { ReservationsService } from './reservations.service';

const HOLD_CHANNEL_TO_QUOTE: Readonly<Record<string, QuoteChannel>> = { site: QUOTE_CHANNEL.SITE, whatsapp: QUOTE_CHANNEL.BOT, panel: QUOTE_CHANNEL.PANEL };
// Creating a reservation takes a second pooled connection (coupon lock) while the hold transaction keeps its own: bounded, a burst cannot starve the pool (max 10).
const HOLD_TRANSACTION_CONCURRENCY = 4;
const HOLDABLE_KINDS: readonly string[] = ['lodging', 'event'];
const MESSAGE = {
  PAYMENT_METHOD_UNAVAILABLE: 'Esta forma de pagamento não está disponível para estas datas',
  NOT_PENDING: 'Só um pedido aguardando confirmação vira pré-reserva paga',
  NOT_ENABLED: 'Esta empresa não recebe pré-reserva paga: ligue a opção em Empresa, Pagamento',
  NO_PACKAGE: 'O pedido não tem pacote: escolha um pacote antes de gerar a pré-reserva',
  PRICE_NEEDED: 'Informe o valor do pacote sob consulta',
  PRICE_ALREADY_SET: 'Este pedido já tem valor: altere o valor pela edição da reserva, não aqui',
} as const;

export type PlaceHoldParams = {
  readonly tenantId: string;
  readonly channel: Exclude<ReservationChannel, 'ota'>;
  readonly input: ReservationInput;
  readonly paymentMethod?: PaymentMethod | undefined;
  readonly guestAccountId?: string | undefined;
  readonly createdByStaffId?: string | undefined;
  readonly ip?: string | undefined;
  readonly locale?: Parameters<ReservationsService['create']>[0]['locale'];
};

export type ConvertToHoldParams = ActorParams & {
  readonly reservationId: string;
  readonly paymentMethod?: PaymentMethod | undefined;
  // Only for a request without a price (a package sold on request): the value the team set.
  readonly totalCents?: number | undefined;
};

// A pending request for a stay or an event with a package, not a price request: what the panel can turn into a hold.
export function isConvertibleRequest(row: Pick<ReservationRow, 'status' | 'requestType' | 'kind' | 'packageId'>): boolean {
  return row.status === 'pending' && row.requestType === 'reservation' && HOLDABLE_KINDS.includes(row.kind) && row.packageId !== null;
}

export type HoldOrRequestResult = { readonly reservation: ReservationView; readonly isHold: boolean };

type PlaceHoldDependencies = {
  readonly database: Database;
  readonly reservationsService: ReservationsService;
  readonly quotes: Pick<QuoteService, 'quoteStay'>;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly scheduler: ReservationJobScheduler;
  readonly now?: (() => Date) | undefined;
};

// The one way a stay becomes a paid pre-reservation, for the site, the robot and the panel: the quote fixes the money and the deadline,
// the hold takes the dates in the same transaction that frees the lapsed ones, and the `expire_hold` timer is born with it.
export class PlaceHoldService {
  private readonly limitConcurrency = createConcurrencyLimiter(HOLD_TRANSACTION_CONCURRENCY);

  constructor(private readonly dependencies: PlaceHoldDependencies) {}

  private now(): Date {
    return (this.dependencies.now ?? (() => new Date()))();
  }

  // A company without paid pre-reservations, a table, an event or a package sold on request keeps creating the `pending` request it always did.
  async holdOrRequest(params: PlaceHoldParams): Promise<HoldOrRequestResult> {
    const quote = await this.quoteIfHoldable(params);
    if (!quote) return { reservation: await this.dependencies.reservationsService.create({ ...withoutHoldFields(params) }), isHold: false };
    return { reservation: await this.placeHold({ ...params, quote }), isHold: true };
  }

  async placeHold(params: PlaceHoldParams & { readonly quote: PricedStayQuote }): Promise<ReservationView> {
    const { reservationsService, database, scheduler } = this.dependencies;
    const terms = buildTerms({ quote: params.quote, paymentMethod: params.paymentMethod });
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    const { packageId } = params.input;
    if (packageId === null) throw new ValidationError(MESSAGE.NO_PACKAGE, { field: 'packageId' });
    let createdId: string | undefined;
    const view = await this.limitConcurrency(() => guardOverlap(() => database.transaction(async (transaction) => {
      try {
        const now = this.now();
        await assertHoldLimit({ executor: transaction, tenantId: params.tenantId, phone: params.input.guestPhone, email: params.input.guestEmail, maximum: rules.maxActiveHoldsPerContact, now });
        await expireCollidingHolds({ executor: transaction, tenantId: params.tenantId, packageId, checkIn: params.quote.checkIn, checkOut: params.quote.checkOut, now, scheduler });
        const created = await reservationsService.create({ ...withoutHoldFields(params), executor: transaction, hold: terms });
        createdId = created.id;
        await scheduleExpiry({ scheduler, tenantId: params.tenantId, reservationId: created.id, terms, transaction });
        return created;
      } catch (error) {
        // The coupon use lives in the module's own connection: it does not roll back with this transaction.
        if (createdId) await reservationsService.releaseCoupon({ tenantId: params.tenantId, reservationId: createdId });
        throw error;
      }
    })));
    await reservationsService.announceCreated({ tenantId: params.tenantId, view });
    return view;
  }

  // The panel turns a `pending` request (an event, a package on request, or a stay the guest asked before the company took paid holds) into a hold.
  async convertToHold(params: ConvertToHoldParams): Promise<ReservationView> {
    const { reservationsService, database, scheduler } = this.dependencies;
    const row = await reservationsService.findRow(params);
    this.assertConvertible({ row, rules: await this.rulesOf(params.tenantId), totalCents: params.totalCents });
    const quote = await this.quoteOf({ row, totalCents: params.totalCents });
    const terms = buildTerms({ quote, paymentMethod: params.paymentMethod });
    const maximum = (await this.rulesOf(params.tenantId)).maxActiveHoldsPerContact;
    const after = await this.limitConcurrency(() => guardOverlap(() => database.transaction(async (transaction) => {
      const now = this.now();
      const [locked] = await transaction.select().from(reservations).where(eq(reservations.id, row.id)).for('update');
      if (!locked || locked.status !== 'pending') throw new ValidationError(MESSAGE.NOT_PENDING);
      await assertHoldLimit({ executor: transaction, tenantId: params.tenantId, phone: locked.guestPhone, email: locked.guestEmail, maximum, now });
      await expireCollidingHolds({ executor: transaction, tenantId: params.tenantId, packageId: locked.packageId ?? '', checkIn: locked.checkIn, checkOut: locked.checkOut, now, scheduler });
      const [updated] = await transaction.update(reservations).set({
        status: HOLD_STATUS.AWAITING_PAYMENT, holdExpiresAt: terms.holdExpiresAt, paymentTotalCents: terms.paymentTotalCents, depositCents: terms.depositCents,
        balanceCents: terms.balanceCents, balanceDueOn: terms.balanceDueOn, paymentMethod: terms.paymentMethod,
        estimatedPriceCents: locked.estimatedPriceCents ?? terms.paymentTotalCents, updatedAt: new Date(),
      }).where(eq(reservations.id, locked.id)).returning();
      if (!updated) throw new NotFoundError('Reserva');
      await scheduleExpiry({ scheduler, tenantId: params.tenantId, reservationId: updated.id, terms, transaction });
      await recordHoldConversion({ executor: transaction, actor: params, before: locked, after: updated });
      return updated;
    })));
    reservationsService.publish({ tenantId: params.tenantId, reservationId: after.id });
    return reservationsService.toView({ tenantId: params.tenantId, row: after, executor: database });
  }

  private async rulesOf(tenantId: string) {
    return resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(tenantId)).bookingRules);
  }

  private async quoteIfHoldable(params: PlaceHoldParams): Promise<PricedStayQuote | undefined> {
    const { input } = params;
    if (input.kind !== 'lodging' || input.packageId === null) return undefined;
    if (!(await this.rulesOf(params.tenantId)).isPrepaidBookingEnabled) return undefined;
    const party = resolveParty(input);
    const quote = await this.dependencies.quotes.quoteStay({
      tenantId: params.tenantId, packageId: input.packageId, checkIn: input.checkIn, checkOut: input.checkOut, adults: party.adults, childrenAges: party.childrenAges,
      hasPet: input.hasPet, priceOptionKey: input.priceOptionKey, couponCode: input.couponCode, channel: HOLD_CHANNEL_TO_QUOTE[params.channel] ?? QUOTE_CHANNEL.SITE,
    });
    return quote.status === QUOTE_STATUS.PRICED ? quote : undefined;
  }

  private assertConvertible(params: { readonly row: ReservationRow; readonly rules: { readonly isPrepaidBookingEnabled: boolean }; readonly totalCents: number | undefined }): void {
    const { row } = params;
    if (!params.rules.isPrepaidBookingEnabled) throw new ValidationError(MESSAGE.NOT_ENABLED);
    if (row.packageId === null && row.status === 'pending') throw new ValidationError(MESSAGE.NO_PACKAGE, { field: 'packageId' });
    if (!isConvertibleRequest(row)) throw new ValidationError(MESSAGE.NOT_PENDING);
    const settled = row.discountedPriceCents ?? row.estimatedPriceCents;
    if (settled === null && params.totalCents === undefined) throw new ValidationError(MESSAGE.PRICE_NEEDED, { field: 'totalCents' });
    if (settled !== null && params.totalCents !== undefined) throw new ValidationError(MESSAGE.PRICE_ALREADY_SET, { field: 'totalCents' });
  }

  // The stored estimate (server-made when the request came in, coupon included) or the value the team set: both are fixed totals.
  private async quoteOf(params: { readonly row: ReservationRow; readonly totalCents: number | undefined }): Promise<PricedStayQuote> {
    const { row } = params;
    const quote = await this.dependencies.quotes.quoteStay({
      tenantId: row.tenantId, packageId: row.packageId ?? '', checkIn: row.checkIn, checkOut: row.checkOut, adults: row.adults, childrenAges: row.childrenAges,
      priceOptionKey: row.priceOptionKey, channel: QUOTE_CHANNEL.PANEL, fixedTotalCents: row.discountedPriceCents ?? row.estimatedPriceCents ?? params.totalCents,
    });
    if (quote.status !== QUOTE_STATUS.PRICED) throw new ValidationError(MESSAGE.PRICE_NEEDED, { field: 'totalCents' });
    return quote;
  }
}

function withoutHoldFields(params: PlaceHoldParams) {
  const { paymentMethod: _paymentMethod, ...rest } = params;
  return rest;
}

function buildTerms(params: { readonly quote: PricedStayQuote; readonly paymentMethod: PaymentMethod | undefined }): ReservationHoldTerms {
  const { quote } = params;
  const paymentMethod = params.paymentMethod ?? quote.paymentMethods[0] ?? PAYMENT_METHOD.PIX;
  if (!quote.paymentMethods.includes(paymentMethod)) throw new ValidationError(MESSAGE.PAYMENT_METHOD_UNAVAILABLE, { field: 'paymentMethod' });
  const deadline = paymentMethod === PAYMENT_METHOD.BOLETO ? quote.boletoHoldExpiresAt : quote.holdExpiresAt;
  if (deadline === null) throw new ValidationError(MESSAGE.PAYMENT_METHOD_UNAVAILABLE, { field: 'paymentMethod' });
  return {
    holdExpiresAt: new Date(deadline), paymentTotalCents: quote.totalCents, depositCents: quote.depositCents, balanceCents: quote.balanceCents,
    balanceDueOn: quote.balanceDueOn, paymentMethod,
  };
}

// The suffix tells one hold of a reservation from the next (a reopened reservation): the key of a cancelled timer is never reused.
async function scheduleExpiry(params: {
  readonly scheduler: ReservationJobScheduler; readonly tenantId: string; readonly reservationId: string; readonly terms: ReservationHoldTerms; readonly transaction: DatabaseExecutor;
}): Promise<void> {
  await params.scheduler.schedule({
    kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: params.tenantId, reservationId: params.reservationId, runAt: params.terms.holdExpiresAt, suffix: String(params.terms.holdExpiresAt.getTime()),
  }, { transaction: params.transaction });
}

async function recordHoldConversion(params: { readonly executor: DatabaseExecutor; readonly actor: ActorParams; readonly before: ReservationRow; readonly after: ReservationRow }): Promise<void> {
  const { before, after } = params;
  const priceChange = before.estimatedPriceCents === after.estimatedPriceCents ? [] : [{ field: 'estimatedPriceCents', from: before.estimatedPriceCents, to: after.estimatedPriceCents }];
  await recordAudit({
    executor: params.executor, tenantId: params.actor.tenantId, actorId: params.actor.actorId, ip: params.actor.ip, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: after.id,
    metadata: {
      from: before.status, to: after.status, note: '', origin: CHANGE_ORIGIN.PANEL, changes: [...diffReservationRows({ before, after }), ...priceChange],
      hold: { totalCents: after.paymentTotalCents, depositCents: after.depositCents, balanceCents: after.balanceCents, paymentMethod: after.paymentMethod, expiresAt: after.holdExpiresAt?.toISOString() ?? null },
    },
  });
}
