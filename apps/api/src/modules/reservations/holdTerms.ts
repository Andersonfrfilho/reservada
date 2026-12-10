// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { QUOTE_COUPON_STATUS } from '@/modules/quotes/quote.constant';
import type { PricedStayQuote } from '@/modules/quotes/quoteStay.types';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';
import { PAYMENT_METHOD, type PaymentMethod } from '@/shared/booking/paymentTerms';
import { HoldTimerNotLiveError, ValidationError } from '@/shared/errors/AppError';

import { CHANGE_ORIGIN, diffReservationRows } from './reservationChanges';
import type { ReservationHoldTerms, ReservationRow } from './reservation.types';
import type { QuotedDiscounts } from './reservations.service';

const PAYMENT_METHOD_UNAVAILABLE = 'Esta forma de pagamento não está disponível para estas datas';
const PENDING_JOB_STATUS = 'pending';
// Beyond the generic diff: the price the hold fixed and, when a quote request became a reservation, that change of type.
const PRICE_TRACKED_FIELDS = ['estimatedPriceCents', 'listPriceCents', 'requestType'] as const;

// The discounts a quote showed, which the stored request must repeat (the same decision, never a second calculation).
export function quotedDiscountsOf(quote: PricedStayQuote): QuotedDiscounts {
  return {
    listPriceCents: quote.listPriceCents,
    offer: quote.offer === null ? null : { campaignId: quote.offer.id, name: quote.offer.name, discountCents: quote.offer.discountCents },
    isCouponSuperseded: quote.coupon?.status === QUOTE_COUPON_STATUS.SUPERSEDED,
  };
}

// `isPayingInFull`: the guest chose to pay the whole total now, so the deposit is the total and no balance is left to wait for.
export function buildTerms(params: { readonly quote: PricedStayQuote; readonly paymentMethod: PaymentMethod | undefined; readonly isPayingInFull?: boolean | undefined }): ReservationHoldTerms {
  const { quote } = params;
  const paymentMethod = params.paymentMethod ?? quote.paymentMethods[0] ?? PAYMENT_METHOD.PIX;
  if (!quote.paymentMethods.includes(paymentMethod)) throw new ValidationError(PAYMENT_METHOD_UNAVAILABLE, { field: 'paymentMethod' });
  const deadline = paymentMethod === PAYMENT_METHOD.BOLETO ? quote.boletoHoldExpiresAt : quote.holdExpiresAt;
  if (deadline === null) throw new ValidationError(PAYMENT_METHOD_UNAVAILABLE, { field: 'paymentMethod' });
  return {
    holdExpiresAt: new Date(deadline), paymentTotalCents: quote.totalCents, depositCents: params.isPayingInFull === true ? quote.totalCents : quote.depositCents,
    balanceCents: params.isPayingInFull === true ? 0 : quote.balanceCents, balanceDueOn: params.isPayingInFull === true ? null : quote.balanceDueOn, paymentMethod, securityDepositCents: quote.securityDeposit?.amountCents ?? null, ...quotedDiscountsOf(quote),
  };
}

// The key of a timer that was cancelled or has run is never revived by the queue, and two holds of one reservation can share the same deadline
// (a reopened reservation converted again the same day): every hold gets a fresh nonce, and a timer that is not live is a failure, never a silent skip.
export async function scheduleExpiry(params: {
  readonly scheduler: ReservationJobScheduler; readonly tenantId: string; readonly reservationId: string; readonly terms: Pick<ReservationHoldTerms, 'holdExpiresAt'>; readonly transaction: DatabaseExecutor;
}): Promise<void> {
  const job = await params.scheduler.schedule({
    kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: params.tenantId, reservationId: params.reservationId, runAt: params.terms.holdExpiresAt, suffix: randomUUID(),
  }, { transaction: params.transaction });
  if (job.status !== PENDING_JOB_STATUS) throw new HoldTimerNotLiveError();
}

export async function recordHoldConversion(params: { readonly executor: DatabaseExecutor; readonly actor: ActorParams & { readonly actorKind?: 'staff' | 'guest' | undefined }; readonly before: ReservationRow; readonly after: ReservationRow }): Promise<void> {
  const { before, after } = params;
  const priceChange = PRICE_TRACKED_FIELDS.filter((field) => before[field] !== after[field]).map((field) => ({ field, from: before[field], to: after[field] }));
  await recordAudit({
    executor: params.executor, tenantId: params.actor.tenantId, actorId: params.actor.actorId, ...(params.actor.actorKind ? { actorKind: params.actor.actorKind } : {}), ip: params.actor.ip, action: AUDIT_ACTION.RESERVATION_STATUS_CHANGED, targetKind: 'reservation', targetId: after.id,
    metadata: {
      from: before.status, to: after.status, note: '', origin: CHANGE_ORIGIN.PANEL, changes: [...diffReservationRows({ before, after }), ...priceChange],
      hold: { totalCents: after.paymentTotalCents, depositCents: after.depositCents, balanceCents: after.balanceCents, paymentMethod: after.paymentMethod, expiresAt: after.holdExpiresAt?.toISOString() ?? null },
    },
  });
}
