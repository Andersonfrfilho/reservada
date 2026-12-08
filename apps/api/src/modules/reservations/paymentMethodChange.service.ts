// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { ReservationChargeService } from '@/modules/payments/reservationCharge.service';
import { QUOTE_STATUS } from '@/modules/quotes/quote.constant';
import type { QuoteService } from '@/modules/quotes/quoteStay.service';
import type { PricedStayQuote } from '@/modules/quotes/quoteStay.types';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import { PAYMENT_METHOD, QUOTE_CHANNEL, type PaymentMethod } from '@/shared/booking/paymentTerms';
import { NotFoundError, PaymentAlreadyReceivedError, ReservationChangedMeanwhileError, ValidationError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { HOLD_STATUS } from './holdGuards';
import { scheduleExpiry } from './holdTerms';
import type { ReservationRow } from './reservation.types';
import type { ReservationsService } from './reservations.service';

const logger = createLogger('payment-method-change');
// A guest cannot keep a boleto window open for ever by swapping back and forth: a few changes per reservation, then the team.
export const MAX_PAYMENT_METHOD_CHANGES = 3;
const MESSAGE = {
  NOT_OPEN: 'Esta reserva não está aguardando pagamento: não dá para trocar a forma de pagamento.',
  UNAVAILABLE: 'Esta forma de pagamento não está disponível para estas datas',
  SAME: 'Esta já é a forma de pagamento escolhida',
  CANCEL_FAILED: 'Não foi possível desfazer o pagamento anterior agora. Ele continua valendo; tente de novo em instantes ou fale com a equipe.',
  LIMIT: 'Você já trocou a forma de pagamento o máximo de vezes. Fale com a equipe.',
} as const;

export type PaymentMethodOptions = {
  readonly current: PaymentMethod | null;
  // The other ways that still fit these dates; empty when the reservation can no longer be changed.
  readonly allowed: readonly PaymentMethod[];
  readonly changesLeft: number;
};

type Dependencies = {
  readonly database: Database;
  readonly quotes: Pick<QuoteService, 'quoteStay'>;
  readonly scheduler: ReservationJobScheduler;
  readonly charges: Pick<ReservationChargeService, 'isEnabled' | 'scheduleCreation' | 'tryCreateNow' | 'methodChangesOf' | 'hasStayChargeToPay' | 'assertNoStayPayment' | 'cancelStayChargesForChange'>;
  readonly reservationsService: Pick<ReservationsService, 'publish'>;
  readonly now?: (() => Date) | undefined;
};

// The guest swaps Pix, card and boleto while nothing was paid. The hold keeps its price; the deadline follows the way to pay (a boleto takes days, Pix and card
// are quick), the old open charge is taken off the provider and the new one is made, so there is never more than one charge to pay.
export class PaymentMethodChangeService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async optionsOf(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<PaymentMethodOptions> {
    const row = await this.rowOf(params);
    const changes = await this.dependencies.charges.methodChangesOf({ tenantId: params.tenantId, reservationId: row.id });
    const changesLeft = Math.max(0, MAX_PAYMENT_METHOD_CHANGES - changes);
    const current = (row.paymentMethod ?? null) as PaymentMethod | null;
    if (!this.isOpen(row) || changesLeft === 0 || !(await this.dependencies.charges.isEnabled(params.tenantId))) return { current, allowed: [], changesLeft };
    const quote = await this.quoteOf(row);
    // Nothing left to pay (the charge expired or was never made): the current way is offered again, which makes a new charge.
    const isChargeMissing = !(await this.dependencies.charges.hasStayChargeToPay({ tenantId: params.tenantId, reservationId: row.id }));
    return { current, allowed: quote === undefined ? [] : this.allowedOf({ quote, current, isChargeMissing }), changesLeft };
  }

  async change(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly paymentMethod: PaymentMethod; readonly ip: string }): Promise<{ readonly code: string; readonly paymentMethod: PaymentMethod }> {
    const { charges, database, scheduler } = this.dependencies;
    const row = await this.rowOf(params);
    if (!this.isOpen(row) || !(await charges.isEnabled(params.tenantId))) throw new ValidationError(MESSAGE.NOT_OPEN);
    const isChargeMissing = !(await charges.hasStayChargeToPay({ tenantId: params.tenantId, reservationId: row.id }));
    if (row.paymentMethod === params.paymentMethod && !isChargeMissing) throw new ValidationError(MESSAGE.SAME, { field: 'paymentMethod' });
    if (await charges.methodChangesOf({ tenantId: params.tenantId, reservationId: row.id }) >= MAX_PAYMENT_METHOD_CHANGES) throw new ValidationError(MESSAGE.LIMIT);
    const current = (row.paymentMethod ?? null) as PaymentMethod | null;
    const quote = await this.quoteOf(row);
    if (quote === undefined || !this.allowedOf({ quote, current, isChargeMissing }).includes(params.paymentMethod)) throw new ValidationError(MESSAGE.UNAVAILABLE, { field: 'paymentMethod' });
    // Money already involved (paid, held on the card, reversed): refused before anything changes.
    await charges.assertNoStayPayment({ tenantId: params.tenantId, reservationId: row.id });
    // A boleto holds the dates for days, Pix and card for a short window: leaving a boleto starts the short one now; moving between Pix and card keeps the deadline; going to a boleto takes its own.
    const deadline = params.paymentMethod === PAYMENT_METHOD.BOLETO ? new Date(quote.boletoHoldExpiresAt ?? '') : current === PAYMENT_METHOD.BOLETO ? new Date(quote.holdExpiresAt ?? '') : row.holdExpiresAt;
    if (deadline === null || Number.isNaN(deadline.getTime()) || deadline.getTime() <= this.now().getTime()) throw new ValidationError(MESSAGE.UNAVAILABLE, { field: 'paymentMethod' });
    // The old open charge leaves the provider BEFORE anything changes here: when the provider refuses (it did with a boleto voucher), the reservation keeps the way the guest
    // had and its charge, instead of ending with a new way and no charge. A payment that landed meanwhile stops here and the webhook settles it.
    await charges.cancelStayChargesForChange({ tenantId: params.tenantId, reservationId: row.id }).catch((error: unknown) => {
      if (error instanceof PaymentAlreadyReceivedError) throw error;
      logger.warn('old charge could not leave the provider; the way to pay is unchanged', { reservationId: row.id, error: describeError(error) });
      throw new ValidationError(MESSAGE.CANCEL_FAILED);
    });
    await database.transaction(async (transaction) => {
      const [locked] = await transaction.select().from(reservations).where(eq(reservations.id, row.id)).for('update');
      if (!locked || locked.status !== HOLD_STATUS.AWAITING_PAYMENT) throw new ValidationError(MESSAGE.NOT_OPEN);
      if (locked.updatedAt.getTime() !== row.updatedAt.getTime()) throw new ReservationChangedMeanwhileError();
      await transaction.update(reservations).set({ paymentMethod: params.paymentMethod, holdExpiresAt: deadline, updatedAt: new Date() }).where(eq(reservations.id, row.id));
      if (deadline.getTime() !== row.holdExpiresAt?.getTime()) {
        const kept = Object.values(RESERVATION_JOB_KIND).filter((kind) => kind !== RESERVATION_JOB_KIND.EXPIRE_HOLD);
        await scheduler.cancelPending({ reservationId: row.id, keepKinds: kept }, { transaction });
        await scheduleExpiry({ scheduler, tenantId: params.tenantId, reservationId: row.id, terms: { holdExpiresAt: deadline }, transaction });
      }
      // The durable job makes the new charge even if the provider is down right now.
      await charges.scheduleCreation({ tenantId: params.tenantId, reservationId: row.id, suffix: randomUUID(), transaction });
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorKind: AUDIT_ACTOR.GUEST, actorId: params.guestAccountId, ip: params.ip, action: AUDIT_ACTION.RESERVATION_PAYMENT_METHOD_CHANGED,
        targetKind: 'reservation', targetId: row.id, metadata: { from: current, to: params.paymentMethod, holdExpiresAt: deadline.toISOString() },
      });
    });
    // After the commit: the new charge is made.
    await charges.tryCreateNow({ tenantId: params.tenantId, reservationId: row.id }).catch((error: unknown) => logger.warn('new charge left to the retry job', { reservationId: row.id, error: describeError(error) }));
    this.dependencies.reservationsService.publish({ tenantId: params.tenantId, reservationId: row.id });
    return { code: row.code, paymentMethod: params.paymentMethod };
  }

  private isOpen(row: ReservationRow): boolean {
    return row.status === HOLD_STATUS.AWAITING_PAYMENT && row.holdExpiresAt !== null && row.holdExpiresAt.getTime() > this.now().getTime() && row.paymentTotalCents !== null;
  }

  private allowedOf(params: { readonly quote: PricedStayQuote; readonly current: PaymentMethod | null; readonly isChargeMissing: boolean }): readonly PaymentMethod[] {
    return params.quote.paymentMethods.filter((method) => (params.isChargeMissing || method !== params.current) && (method !== PAYMENT_METHOD.BOLETO || params.quote.boletoHoldExpiresAt !== null));
  }

  // The hold's own price, fixed: the same quote the hold used, so the methods and deadlines follow the same rules as a new reservation made today.
  private async quoteOf(row: ReservationRow): Promise<PricedStayQuote | undefined> {
    if (row.packageId === null || row.paymentTotalCents === null) return undefined;
    const quote = await this.dependencies.quotes.quoteStay({
      tenantId: row.tenantId, packageId: row.packageId, checkIn: row.checkIn, checkOut: row.checkOut, adults: row.adults, childrenAges: row.childrenAges,
      priceOptionKey: row.priceOptionKey, channel: QUOTE_CHANNEL.SITE, fixedTotalCents: row.paymentTotalCents,
    });
    return quote.status === QUOTE_STATUS.PRICED && quote.willHold ? quote : undefined;
  }

  private async rowOf(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}
