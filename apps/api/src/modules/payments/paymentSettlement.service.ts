// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeHookParams } from '@adatechnology/payment-module';

import { buildPaymentNotice, PAYMENT_NOTICE_KIND, type PaymentNoticeKind } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { CHANGE_ORIGIN } from '@/modules/reservations/reservationChanges';
import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { ReservationDatesUnavailableError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import type { PaymentVerification } from './asaasPaymentVerifier';
import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

const logger = createLogger('payment-settlement');
const SETTLING_PURPOSES: ReadonlySet<string> = new Set(Object.values(RESERVATION_CHARGE_PURPOSE));
const TIMERS_THAT_END_WITH_PAYMENT: ReadonlySet<string> = new Set([RESERVATION_JOB_KIND.EXPIRE_HOLD, RESERVATION_JOB_KIND.CREATE_CHARGE]);
const KEPT_TIMER_KINDS = Object.values(RESERVATION_JOB_KIND).filter((kind) => !TIMERS_THAT_END_WITH_PAYMENT.has(kind));

export const SETTLEMENT_OUTCOME = { CONFIRMED: 'confirmed', ALREADY_CONFIRMED: 'already_confirmed', REOPENED: 'reopened', DATES_TAKEN: 'dates_taken', NOT_WAITING: 'not_waiting', UNRELATED: 'unrelated' } as const;
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOME)[keyof typeof SETTLEMENT_OUTCOME];

const NOTICE_OF_OUTCOME: Readonly<Partial<Record<SettlementOutcome, PaymentNoticeKind>>> = {
  confirmed: PAYMENT_NOTICE_KIND.CONFIRMED, already_confirmed: PAYMENT_NOTICE_KIND.CONFIRMED, reopened: PAYMENT_NOTICE_KIND.REOPENED,
  dates_taken: PAYMENT_NOTICE_KIND.DATES_TAKEN, not_waiting: PAYMENT_NOTICE_KIND.NOT_WAITING,
};

// The provider did not say the payment is paid: the hook fails on purpose so the notice stays pending and is tried again (the charge module keeps it for the retry and the recovery).
export class PaymentNotConfirmedError extends Error {
  constructor(reason: string) {
    super(`payment not confirmed by the provider: ${reason}`);
    this.name = 'PaymentNotConfirmedError';
  }
}

type Dependencies = {
  readonly verifier: { readonly verify: (charge: ChargeHookParams['charge']) => Promise<PaymentVerification> };
  readonly scheduler: ReservationJobScheduler;
  readonly reservationsService: Pick<ReservationsService, 'setStatusBySystem' | 'publish' | 'findRow'>;
  readonly notifyStaff: NotifyStaff;
};

export function reservationIdOfReference(reference: string): string | undefined {
  return reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
}

// What the charge module's hooks do to the reservation, in the worker. Each call is idempotent (the module repeats a hook until it concludes): the outcome comes from the status found now,
// under the row lock, so two workers or a repeated notice confirm once. Late payment (D1): the dates free again, the reservation comes back confirmed; taken (the exclusion constraint says),
// it stays expired and the team decides the refund. Nothing here is a refund, and a declined card never reaches this class (a failed charge keeps the hold).
export class PaymentSettlementService {
  constructor(private readonly dependencies: Dependencies) {}

  async settleApproved(params: ChargeHookParams): Promise<SettlementOutcome> {
    const { charge } = params;
    const reservationId = reservationIdOfReference(charge.reference);
    if (!reservationId || !SETTLING_PURPOSES.has(charge.purpose)) return SETTLEMENT_OUTCOME.UNRELATED;
    const tenantId = charge.tenantKey;
    await this.requireProviderConfirmation({ params, reservationId });
    const { outcome, row } = await this.confirmOrExplain({ tenantId, reservationId, chargeId: charge.id });
    logger.info('approved charge settled', { reservationId, chargeId: charge.id, outcome });
    const isConfirmed = outcome === SETTLEMENT_OUTCOME.CONFIRMED || outcome === SETTLEMENT_OUTCOME.ALREADY_CONFIRMED || outcome === SETTLEMENT_OUTCOME.REOPENED;
    // The confirmation e-mail and the panel's live update ride on the publish; the mail dedupes, so a repeat sends nothing new.
    if (isConfirmed) this.dependencies.reservationsService.publish({ tenantId, reservationId });
    const kind = NOTICE_OF_OUTCOME[outcome];
    if (kind) await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId, kind, reservationCode: row.code, dedupeId: charge.id }));
    return outcome;
  }

  // A notice is only a claim (the token can leak): the company's own Asaas account must agree before the reservation is confirmed. A network failure throws and retries; a "no" tells the team once.
  private async requireProviderConfirmation(input: { readonly params: ChargeHookParams; readonly reservationId: string }): Promise<void> {
    const { charge, eventId } = input.params;
    const verification = await this.dependencies.verifier.verify(charge);
    if (verification.isConfirmed) return;
    logger.warn('approved charge not confirmed by the provider', { reservationId: input.reservationId, chargeId: charge.id, eventId, reason: verification.reason });
    const row = await this.dependencies.reservationsService.findRow({ tenantId: charge.tenantKey, reservationId: input.reservationId });
    await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: charge.tenantKey, kind: PAYMENT_NOTICE_KIND.UNCONFIRMED, reservationCode: row.code, dedupeId: eventId }));
    throw new PaymentNotConfirmedError(verification.reason);
  }

  // A refund or a chargeback is already on the charge's status (the module records it); the team is told so it can look at the reservation.
  async noticeRefunded(params: ChargeHookParams): Promise<void> {
    const reservationId = reservationIdOfReference(params.charge.reference);
    if (!reservationId) return;
    const row = await this.dependencies.reservationsService.findRow({ tenantId: params.charge.tenantKey, reservationId });
    await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: row.tenantId, kind: PAYMENT_NOTICE_KIND.REFUNDED, reservationCode: row.code, dedupeId: params.eventId }));
  }

  private async confirmOrExplain(params: { readonly tenantId: string; readonly reservationId: string; readonly chargeId: string }): Promise<{ readonly outcome: SettlementOutcome; readonly row: ReservationRow }> {
    const { tenantId, reservationId } = params;
    try {
      const { changed, before } = await this.dependencies.reservationsService.setStatusBySystem({
        tenantId, reservationId, from: [HOLD_STATUS.AWAITING_PAYMENT, HOLD_STATUS.EXPIRED], to: 'confirmed', origin: CHANGE_ORIGIN.ASAAS, reason: `charge:${params.chargeId}`,
        inTransaction: (transaction) => this.dependencies.scheduler.cancelPending({ reservationId, keepKinds: KEPT_TIMER_KINDS }, { transaction }).then(() => undefined),
      });
      if (changed) return { outcome: before.status === HOLD_STATUS.EXPIRED ? SETTLEMENT_OUTCOME.REOPENED : SETTLEMENT_OUTCOME.CONFIRMED, row: before };
      return { outcome: before.status === 'confirmed' ? SETTLEMENT_OUTCOME.ALREADY_CONFIRMED : SETTLEMENT_OUTCOME.NOT_WAITING, row: before };
    } catch (error) {
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      return { outcome: SETTLEMENT_OUTCOME.DATES_TAKEN, row: await this.dependencies.reservationsService.findRow({ tenantId, reservationId }) };
    }
  }
}
