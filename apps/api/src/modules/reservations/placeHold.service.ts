// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { DATABASE_POOL_SIZE } from '@/infra/database/databasePool.constant';
import { reservations } from '@/infra/database/schema';
import type { ReservationChargeService } from '@/modules/payments/reservationCharge.service';
import type { GuestPaymentView } from '@/modules/payments/reservationCharge.types';
import type { QuoteService } from '@/modules/quotes/quoteStay.service';
import { QUOTE_STATUS } from '@/modules/quotes/quote.constant';
import type { PricedStayQuote } from '@/modules/quotes/quoteStay.types';
import type { SecurityDepositService } from '@/modules/securityDeposit/securityDeposit.service';
import { SECURITY_DEPOSIT_CHANNEL } from '@/modules/securityDeposit/securityDeposit.constant';
import type { SecurityDepositTerm } from '@/modules/securityDeposit/securityDepositTerm';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import type { ActorParams, TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { resolveParty } from '@/shared/booking/party';
import { QUOTE_CHANNEL, type PaymentMethod, type QuoteChannel } from '@/shared/booking/paymentTerms';
import { createConcurrencyLimiter } from '@/shared/concurrency/createConcurrencyLimiter';
import { NotFoundError, ReservationChangedMeanwhileError, ValidationError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { guardOverlap } from './guardOverlap';
import { buildTerms, recordHoldConversion, scheduleExpiry } from './holdTerms';
import { assertNetworkHoldLimit, expireCollidingHolds, HOLD_STATUS, makeRoomForHold, isConvertibleRequest, isQuoteRequest } from './holdGuards';
import type { ReservationChannel, ReservationInput, ReservationRow, ReservationView } from './reservation.types';
import type { ReservationsService } from './reservations.service';

const HOLD_CHANNEL_TO_QUOTE: Readonly<Record<string, QuoteChannel>> = { site: QUOTE_CHANNEL.SITE, whatsapp: QUOTE_CHANNEL.BOT, panel: QUOTE_CHANNEL.PANEL };
// A typed coupon is resolved and redeemed on the module's own pooled connection while the hold transaction keeps its own: each hold can need two connections,
// so a burst is bounded to 40% of the pool and cannot starve it (the rest serves the other requests and the workers).
const HOLD_POOL_SHARE = 0.4;
export const HOLD_TRANSACTION_CONCURRENCY = Math.max(1, Math.floor(DATABASE_POOL_SIZE * HOLD_POOL_SHARE));
const logger = createLogger('place-hold');
const MESSAGE = {
  NOT_PENDING: 'Só um pedido aguardando confirmação vira reserva aguardando pagamento',
  NOT_ENABLED: 'Esta empresa não recebe reserva aguardando pagamento: ligue a opção em Empresa, Pagamento',
  NO_PACKAGE: 'O pedido não tem pacote: escolha um pacote antes de gerar a reserva',
  PRICE_NEEDED: 'Informe o valor do pacote sob consulta',
  PRICE_ALREADY_SET: 'Este pedido já tem valor: altere o valor pela edição da reserva, não aqui',
  QUOTE_PRICE_NEEDED: 'Informe o valor negociado para gerar a reserva deste pedido de orçamento',
  QUOTE_NEEDS_CHECK_OUT: 'Informe a data de saída do pedido antes de gerar a reserva: sem ela as datas não ficam bloqueadas',
} as const;

export type PlaceHoldParams = {
  readonly tenantId: string;
  readonly channel: Exclude<ReservationChannel, 'ota'>;
  readonly input: ReservationInput;
  readonly paymentMethod?: PaymentMethod | undefined;
  // The guest chose to pay the whole total now instead of the deposit (site).
  readonly isPayingInFull?: boolean | undefined;
  readonly guestAccountId?: string | undefined;
  // The CPF/CNPJ typed on the form, for the charge only: never stored, never in a job or a log.
  readonly payerDocument?: string | undefined;
  readonly createdByStaffId?: string | undefined;
  readonly ip?: string | undefined;
  readonly locale?: Parameters<ReservationsService['create']>[0]['locale'];
  // The version of the security deposit term the guest read and accepted on the site (T3.5), and the browser it came from (part of the proof).
  readonly securityDepositTermVersion?: string | undefined;
  readonly userAgent?: string | undefined;
};

export type ConvertToHoldParams = ActorParams & {
  readonly reservationId: string;
  // Who asked: the team (default) or the guest turning their own priced request into a payable hold.
  readonly actorKind?: 'staff' | 'guest' | undefined;
  readonly paymentMethod?: PaymentMethod | undefined;
  // The value the team set: for a request without a price (a package sold on request) and, always, for a quote request (the negotiated price).
  readonly totalCents?: number | undefined;
};

// `payment` is only present when the company charges its holds (a tested Stripe connection): the guest's own view of the charge, or of its pending creation.
export type HoldOrRequestResult = { readonly reservation: ReservationView; readonly isHold: boolean; readonly payment?: GuestPaymentView | undefined };

type PlaceHoldDependencies = {
  readonly database: Database;
  readonly reservationsService: ReservationsService;
  readonly quotes: Pick<QuoteService, 'quoteStay'>;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly scheduler: ReservationJobScheduler;
  readonly charges?: Pick<ReservationChargeService, 'isEnabled' | 'scheduleCreation' | 'tryCreateNow' | 'guestViewOfHold' | 'scheduleSecurityDepositCreation' | 'trySecurityDepositNow'> | undefined;
  readonly securityDeposit?: Pick<SecurityDepositService, 'assertCurrentVersion' | 'storeTerm' | 'recordAcceptance'> | undefined;
  readonly now?: (() => Date) | undefined;
};

// The one way a stay becomes a paid pre-reservation, for the site, the robot and the panel: the quote fixes the money and the deadline,
// the hold takes the dates in the same transaction that frees the lapsed ones, and the `expire_hold` timer is born with it.
export class PlaceHoldService {
  private readonly limitConcurrency = createConcurrencyLimiter(HOLD_TRANSACTION_CONCURRENCY);

  constructor(private readonly dependencies: PlaceHoldDependencies) {}

  // Only a test injects a clock; otherwise the database clock decides what has lapsed.
  private injectedNow(): Date | undefined {
    return this.dependencies.now?.();
  }

  // A company without paid pre-reservations, a table, an event or a package sold on request keeps creating the `pending` request it always did.
  async holdOrRequest(params: PlaceHoldParams): Promise<HoldOrRequestResult> {
    const quote = await this.quoteIfHoldable(params);
    if (!quote) return { reservation: await this.dependencies.reservationsService.create({ ...withoutHoldFields(params) }), isHold: false };
    const { view, isChargeEnabled } = await this.placeAndCharge({ ...params, quote });
    const payment = isChargeEnabled ? await this.dependencies.charges?.guestViewOfHold({ tenantId: params.tenantId, reservationId: view.id }) : undefined;
    return { reservation: view, isHold: true, ...(payment ? { payment } : {}) };
  }

  // The ways the guest can pay this stay, when it would become a paid hold whose charge the company makes (the robot asks before placing it). Undefined otherwise.
  async paymentMethodsFor(params: PlaceHoldParams): Promise<readonly PaymentMethod[] | undefined> {
    const isCharging = (await this.dependencies.charges?.isEnabled(params.tenantId)) ?? false;
    if (!isCharging) return undefined;
    return (await this.quoteIfHoldable(params))?.paymentMethods;
  }

  // A quote request is never priced here: no strict package rules, no stored price or discount, no redeemed use. The team sets the price when it converts the request to a hold.
  async requestQuote(params: PlaceHoldParams): Promise<ReservationView> {
    return this.dependencies.reservationsService.create({ ...withoutHoldFields(params), requestType: 'quote' });
  }

  async placeHold(params: PlaceHoldParams & { readonly quote: PricedStayQuote }): Promise<ReservationView> {
    return (await this.placeAndCharge(params)).view;
  }

  private async placeAndCharge(params: PlaceHoldParams & { readonly quote: PricedStayQuote }): Promise<{ readonly view: ReservationView; readonly isChargeEnabled: boolean }> {
    const { reservationsService, database, scheduler, charges } = this.dependencies;
    const isChargeEnabled = (await charges?.isEnabled(params.tenantId)) ?? false;
    const terms = buildTerms({ quote: params.quote, paymentMethod: params.paymentMethod, isPayingInFull: params.isPayingInFull });
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    const { packageId } = params.input;
    if (packageId === null) throw new ValidationError(MESSAGE.NO_PACKAGE, { field: 'packageId' });
    const acceptedTerm = await this.acceptedTermOf({ params, amountCents: terms.securityDepositCents });
    let sweptIds: readonly string[] = [];
    const attempt = async (): Promise<ReservationView> => {
      let createdId: string | undefined;
      try {
        return await database.transaction(async (transaction) => {
          const now = this.injectedNow();
          const supersededIds = await makeRoomForHold({ executor: transaction, tenantId: params.tenantId, phone: params.input.guestPhone, email: params.input.guestEmail, maximum: rules.maxActiveHoldsPerContact, now, scheduler, checkIn: params.quote.checkIn, checkOut: params.quote.checkOut });
          if (params.channel === 'site') await assertNetworkHoldLimit({ executor: transaction, tenantId: params.tenantId, ip: params.ip, maximum: rules.maxActiveHoldsPerIp, now });
          sweptIds = [...supersededIds, ...(await expireCollidingHolds({ executor: transaction, tenantId: params.tenantId, packageId, checkIn: params.quote.checkIn, checkOut: params.quote.checkOut, now, scheduler }))];
          const created = await reservationsService.create({ ...withoutHoldFields(params), executor: transaction, hold: terms });
          createdId = created.id;
          await scheduleExpiry({ scheduler, tenantId: params.tenantId, reservationId: created.id, terms, transaction });
          if (isChargeEnabled) await charges?.scheduleCreation({ tenantId: params.tenantId, reservationId: created.id, suffix: randomUUID(), transaction });
          if (acceptedTerm) await this.recordSiteAcceptance({ params, reservationId: created.id, amountCents: terms.securityDepositCents ?? 0, term: acceptedTerm, isChargeEnabled, transaction });
          return created;
        });
      } catch (error) {
        // The coupon use lives in the module's own connection: it does not roll back with this transaction.
        if (createdId) await reservationsService.releaseCoupon({ tenantId: params.tenantId, reservationId: createdId });
        throw error;
      }
    };
    const view = await this.limitConcurrency(() => guardOverlap(attempt));
    await this.releaseSweptCoupons({ tenantId: params.tenantId, reservationIds: sweptIds });
    if (isChargeEnabled) await charges?.tryCreateNow({ tenantId: params.tenantId, reservationId: view.id, payerDocument: params.payerDocument });
    if (isChargeEnabled && acceptedTerm) await charges?.trySecurityDepositNow({ tenantId: params.tenantId, reservationId: view.id, payerDocument: params.payerDocument });
    await reservationsService.announceCreated({ tenantId: params.tenantId, view });
    return { view, isChargeEnabled };
  }

  // A site hold inside the cancellation deadline needs the term accepted before it exists (the guest is there, reading it). The robot and the panel place the hold
  // with the deposit owed and the term waiting: the guest accepts it in "Minha conta". The text is stored before the transaction (idempotent, content-addressed).
  private async acceptedTermOf(params: { readonly params: PlaceHoldParams; readonly amountCents: number | null }): Promise<SecurityDepositTerm | undefined> {
    const { securityDeposit } = this.dependencies;
    if (!securityDeposit || params.amountCents === null || params.params.channel !== 'site') return undefined;
    const term = await securityDeposit.assertCurrentVersion({ tenantId: params.params.tenantId, amountCents: params.amountCents, version: params.params.securityDepositTermVersion });
    await securityDeposit.storeTerm({ tenantId: params.params.tenantId, term });
    return term;
  }

  private async recordSiteAcceptance(params: {
    readonly params: PlaceHoldParams; readonly reservationId: string; readonly amountCents: number; readonly term: SecurityDepositTerm; readonly isChargeEnabled: boolean; readonly transaction: DatabaseExecutor;
  }): Promise<void> {
    const { tenantId, guestAccountId, ip, userAgent } = params.params;
    await this.dependencies.securityDeposit?.recordAcceptance({
      executor: params.transaction, tenantId, reservationId: params.reservationId, amountCents: params.amountCents, term: params.term, proof: { channel: SECURITY_DEPOSIT_CHANNEL.SITE, guestAccountId, ip, userAgent },
    });
    if (params.isChargeEnabled) await this.dependencies.charges?.scheduleSecurityDepositCreation({ tenantId, reservationId: params.reservationId, suffix: randomUUID(), transaction: params.transaction });
  }

  // The panel turns a `pending` request (an event, a package on request, or a stay the guest asked before the company took paid holds) into a hold.
  async convertToHold(params: ConvertToHoldParams): Promise<ReservationView> {
    const { reservationsService, database, scheduler, charges } = this.dependencies;
    const isChargeEnabled = (await charges?.isEnabled(params.tenantId)) ?? false;
    const row = await reservationsService.findRow(params);
    const rules = await this.rulesOf(params.tenantId);
    this.assertConvertible({ row, rules, totalCents: params.totalCents });
    const terms = buildTerms({ quote: await this.quoteOf({ row, totalCents: params.totalCents }), paymentMethod: params.paymentMethod });
    let sweptIds: readonly string[] = [];
    const attempt = () => database.transaction(async (transaction) => {
      const [locked] = await transaction.select().from(reservations).where(eq(reservations.id, row.id)).for('update');
      if (!locked || !isConvertibleRequest(locked) || locked.packageId === null) throw new ValidationError(MESSAGE.NOT_PENDING);
      // The quote was made from the row read before the lock: an edit in between would be priced with stale dates.
      if (locked.updatedAt.getTime() !== row.updatedAt.getTime()) throw new ReservationChangedMeanwhileError();
      const now = this.injectedNow();
      const supersededIds = await makeRoomForHold({ executor: transaction, tenantId: params.tenantId, phone: locked.guestPhone, email: locked.guestEmail, maximum: rules.maxActiveHoldsPerContact, now, scheduler, checkIn: locked.checkIn, checkOut: locked.checkOut, exceptReservationId: locked.id });
      sweptIds = [...supersededIds, ...(await expireCollidingHolds({ executor: transaction, tenantId: params.tenantId, packageId: locked.packageId, checkIn: locked.checkIn, checkOut: locked.checkOut, now, scheduler }))];
      const [updated] = await transaction.update(reservations).set({
        status: HOLD_STATUS.AWAITING_PAYMENT, holdExpiresAt: terms.holdExpiresAt, paymentTotalCents: terms.paymentTotalCents, depositCents: terms.depositCents,
        balanceCents: terms.balanceCents, balanceDueOn: terms.balanceDueOn, paymentMethod: terms.paymentMethod, securityDepositCents: terms.securityDepositCents,
        ...(isQuoteRequest(locked) ? negotiatedColumns(terms.paymentTotalCents) : { estimatedPriceCents: locked.estimatedPriceCents ?? terms.paymentTotalCents }), updatedAt: new Date(),
      }).where(eq(reservations.id, locked.id)).returning();
      if (!updated) throw new NotFoundError('Reserva');
      await scheduleExpiry({ scheduler, tenantId: params.tenantId, reservationId: updated.id, terms, transaction });
      if (isChargeEnabled) await charges?.scheduleCreation({ tenantId: params.tenantId, reservationId: updated.id, suffix: randomUUID(), transaction });
      await recordHoldConversion({ executor: transaction, actor: params, before: locked, after: updated });
      return updated;
    });
    const after = await this.limitConcurrency(() => guardOverlap(attempt));
    await this.releaseSweptCoupons({ tenantId: params.tenantId, reservationIds: sweptIds });
    if (isChargeEnabled) await charges?.tryCreateNow({ tenantId: params.tenantId, reservationId: after.id });
    reservationsService.publish({ tenantId: params.tenantId, reservationId: after.id });
    return reservationsService.toView({ tenantId: params.tenantId, row: after, executor: database });
  }

  // After the commit (the coupon module uses its own connection): a swept hold gives its coupon use back. A failure is logged, never fails the new hold.
  private async releaseSweptCoupons(params: { readonly tenantId: string; readonly reservationIds: readonly string[] }): Promise<void> {
    for (const reservationId of params.reservationIds) {
      await this.dependencies.reservationsService.releaseCoupon({ tenantId: params.tenantId, reservationId })
        .catch((error: unknown) => logger.warn('swept hold kept its coupon use', { reservationId, error: describeError(error) }));
    }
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
      person: { phone: input.guestPhone, email: input.guestEmail, guestAccountId: params.guestAccountId },
    });
    return quote.status === QUOTE_STATUS.PRICED && quote.willHold ? quote : undefined;
  }

  private assertConvertible(params: { readonly row: ReservationRow; readonly rules: { readonly isPrepaidBookingEnabled: boolean }; readonly totalCents: number | undefined }): void {
    const { row } = params;
    if (!params.rules.isPrepaidBookingEnabled) throw new ValidationError(MESSAGE.NOT_ENABLED);
    if (row.packageId === null && row.status === 'pending') throw new ValidationError(MESSAGE.NO_PACKAGE, { field: 'packageId' });
    if (!isConvertibleRequest(row)) throw new ValidationError(MESSAGE.NOT_PENDING);
    if (isQuoteRequest(row)) return assertNegotiatedQuote({ row, totalCents: params.totalCents });
    const settled = row.discountedPriceCents ?? row.estimatedPriceCents;
    if (settled === null && params.totalCents === undefined) throw new ValidationError(MESSAGE.PRICE_NEEDED, { field: 'totalCents' });
    if (settled !== null && params.totalCents !== undefined) throw new ValidationError(MESSAGE.PRICE_ALREADY_SET, { field: 'totalCents' });
  }

  // The stored estimate (server-made when the request came in, coupon included) or the value the team set: both are fixed totals.
  private async quoteOf(params: { readonly row: ReservationRow; readonly totalCents: number | undefined }): Promise<PricedStayQuote> {
    const { row } = params;
    const isNegotiated = isQuoteRequest(row);
    const quote = await this.dependencies.quotes.quoteStay({
      tenantId: row.tenantId, packageId: row.packageId ?? '', checkIn: row.checkIn, checkOut: row.checkOut, adults: row.adults, childrenAges: row.childrenAges,
      priceOptionKey: row.priceOptionKey, channel: QUOTE_CHANNEL.PANEL,
      fixedTotalCents: isNegotiated ? params.totalCents : row.discountedPriceCents ?? row.estimatedPriceCents ?? params.totalCents, isTeamOverride: isNegotiated,
    });
    if (quote.status !== QUOTE_STATUS.PRICED) throw new ValidationError(MESSAGE.PRICE_NEEDED, { field: 'totalCents' });
    return quote;
  }
}

// The team's negotiated price is the whole price: no stored estimate to compare, and the request becomes a reservation (confirmation mail, reminders and the guest area treat it as one).
function negotiatedColumns(totalCents: number) {
  return { requestType: 'reservation' as const, estimatedPriceCents: totalCents, listPriceCents: totalCents, discountedPriceCents: null };
}

function assertNegotiatedQuote(params: { readonly row: ReservationRow; readonly totalCents: number | undefined }): void {
  if (params.totalCents === undefined) throw new ValidationError(MESSAGE.QUOTE_PRICE_NEEDED, { field: 'totalCents' });
  if (params.row.kind === 'lodging' && (params.row.checkOut === null || params.row.checkOut <= params.row.checkIn)) throw new ValidationError(MESSAGE.QUOTE_NEEDS_CHECK_OUT, { field: 'checkOut' });
}

function withoutHoldFields(params: PlaceHoldParams) {
  const { paymentMethod: _paymentMethod, isPayingInFull: _isPayingInFull, payerDocument: _payerDocument, securityDepositTermVersion: _securityDepositTermVersion, userAgent: _userAgent, ...rest } = params;
  return rest;
}
