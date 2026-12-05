// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { ChargeHookParams, StoredCharge } from '@adatechnology/payment-module';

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

import type { RecordPaymentReversal } from './paymentReversalAudit';
import { HOLD_SETTLING_PURPOSES, RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

const logger = createLogger('payment-settlement');
const TIMERS_THAT_END_WITH_PAYMENT: ReadonlySet<string> = new Set([RESERVATION_JOB_KIND.EXPIRE_HOLD, RESERVATION_JOB_KIND.CREATE_CHARGE]);
const KEPT_TIMER_KINDS = Object.values(RESERVATION_JOB_KIND).filter((kind) => !TIMERS_THAT_END_WITH_PAYMENT.has(kind));

export const SETTLEMENT_OUTCOME = { CONFIRMED: 'confirmed', ALREADY_CONFIRMED: 'already_confirmed', CONFIRMING: 'confirming', ALREADY_CONFIRMING: 'already_confirming', REOPENED_CONFIRMING: 'reopened_confirming', REOPENED: 'reopened', DATES_TAKEN: 'dates_taken', NOT_WAITING: 'not_waiting', CLEARED_ON_CLOSED: 'cleared_on_closed', BALANCE_PAID: 'balance_paid', SECURITY_DEPOSIT_PAID: 'security_deposit_paid', UNRELATED: 'unrelated' } as const;
export type SettlementOutcome = (typeof SETTLEMENT_OUTCOME)[keyof typeof SETTLEMENT_OUTCOME];

// The money cleared and the reservation stands: the guest hears about the payment (a closed or taken reservation is the team's to explain).
const PAID_OUTCOMES: ReadonlySet<SettlementOutcome> = new Set([SETTLEMENT_OUTCOME.CONFIRMED, SETTLEMENT_OUTCOME.REOPENED, SETTLEMENT_OUTCOME.ALREADY_CONFIRMED]);

const NOTICE_OF_OUTCOME: Readonly<Partial<Record<SettlementOutcome, PaymentNoticeKind>>> = {
  confirmed: PAYMENT_NOTICE_KIND.CONFIRMED, already_confirmed: PAYMENT_NOTICE_KIND.CONFIRMED, confirming: PAYMENT_NOTICE_KIND.CONFIRMING, already_confirming: PAYMENT_NOTICE_KIND.CONFIRMING, reopened_confirming: PAYMENT_NOTICE_KIND.REOPENED_CONFIRMING, reopened: PAYMENT_NOTICE_KIND.REOPENED,
  dates_taken: PAYMENT_NOTICE_KIND.DATES_TAKEN, not_waiting: PAYMENT_NOTICE_KIND.NOT_WAITING, cleared_on_closed: PAYMENT_NOTICE_KIND.CLEARED_ON_CLOSED,
};

// The provider did not say the payment is paid: the notice is not applied (the charge stays pending) and it is tried again by the module's retry and the recovery.
export class PaymentNotConfirmedError extends Error {
  constructor(reason: string) {
    super(`payment not confirmed by the provider: ${reason}`);
    this.name = 'PaymentNotConfirmedError';
  }
}

type Dependencies = {
  readonly scheduler: ReservationJobScheduler;
  readonly reservationsService: Pick<ReservationsService, 'setStatusBySystem' | 'publish' | 'findRow'>;
  readonly notifyStaff: NotifyStaff;
  // Whether the approval came from a notice that says the money cleared (PAYMENT_RECEIVED, or a local operation such as the front desk); false for a PAYMENT_CONFIRMED (approved, not cleared).
  readonly isSettledApproval: (params: { readonly charge: StoredCharge; readonly eventId: string }) => Promise<boolean>;
  // The reservation history entry of a refund or chargeback (one per notice).
  readonly recordReversal: RecordPaymentReversal;
  // The guest's e-mail about a refund (deduped per notice); never for a chargeback, which the guest started.
  readonly notifyGuestOfRefund: (params: { readonly row: ReservationRow; readonly eventId: string }) => Promise<void>;
  // The balance timers of a reservation the deposit just confirmed (idempotent: a repeated notice schedules the same jobs).
  readonly scheduleBalance: (params: { readonly tenantId: string; readonly reservationId: string }) => Promise<void>;
  // The guest's "payment received" e-mail (amount paid, balance left and its due date); deduped per charge, so a repeated notice sends nothing new.
  readonly notifyGuestOfPayment?: ((params: { readonly tenantId: string; readonly reservationId: string; readonly charge: StoredCharge }) => Promise<void>) | undefined;
  // Runs after every approved charge is settled (the NFS-e requested by itself); idempotent like the rest of the hook.
  readonly onApproved?: ((charge: StoredCharge) => Promise<void>) | undefined;
};

export function reservationIdOfReference(reference: string): string | undefined {
  return reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
}

// What the charge module's hooks do to the reservation, in the worker. Each call is idempotent (the module repeats a hook until it concludes): the outcome comes from the status found now,
// under the row lock, so two workers or a repeated notice confirm once. Late payment (D1): the dates free again, the reservation comes back confirmed; taken (the exclusion constraint says),
// it stays expired and the team decides the refund. Nothing here is a refund, and a declined card never reaches this class (a failed charge keeps the hold).
// Owner decision 2026-12-03: a PAYMENT_CONFIRMED (approved, not cleared) only moves the reservation to `payment_confirming` (dates stay blocked, the expiry timer is gone); the PAYMENT_RECEIVED (cleared) confirms it.
// Owner decision 2026-12-05: a credit card's approval counts as cleared (`isSettledApproval`), so a card confirms at once; `payment_confirming` stays for any other approved-not-cleared notice.
export class PaymentSettlementService {
  constructor(private readonly dependencies: Dependencies) {}

  async settleApproved(params: ChargeHookParams): Promise<SettlementOutcome> {
    const outcome = await this.settleApprovedCharge(params);
    await this.dependencies.onApproved?.(params.charge);
    return outcome;
  }

  private async settleApprovedCharge(params: ChargeHookParams): Promise<SettlementOutcome> {
    const { charge } = params;
    const reservationId = reservationIdOfReference(charge.reference);
    if (reservationId && charge.purpose === RESERVATION_CHARGE_PURPOSE.BALANCE) {
      await this.tellGuestOfPayment({ tenantId: charge.tenantKey, reservationId, charge });
      return this.announceSidePayment({ tenantId: charge.tenantKey, reservationId, chargeId: charge.id, kind: PAYMENT_NOTICE_KIND.BALANCE_PAID });
    }
    // The security deposit never confirms the stay (it is not the stay's money): the team is told and the screens refresh.
    if (reservationId && charge.purpose === RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT) {
      await this.announceSidePayment({ tenantId: charge.tenantKey, reservationId, chargeId: charge.id, kind: PAYMENT_NOTICE_KIND.SECURITY_DEPOSIT_PAID });
      return SETTLEMENT_OUTCOME.SECURITY_DEPOSIT_PAID;
    }
    if (!reservationId || !HOLD_SETTLING_PURPOSES.has(charge.purpose)) return SETTLEMENT_OUTCOME.UNRELATED;
    const tenantId = charge.tenantKey;
    const isSettled = await this.dependencies.isSettledApproval({ charge, eventId: params.eventId });
    const { outcome, row } = isSettled ? await this.confirmOrExplain({ tenantId, reservationId, chargeId: charge.id }) : await this.moveToConfirming({ tenantId, reservationId, chargeId: charge.id });
    logger.info('approved charge settled', { reservationId, chargeId: charge.id, outcome });
    if (PAID_OUTCOMES.has(outcome)) await this.tellGuestOfPayment({ tenantId, reservationId, charge });
    await this.announce({ tenantId, reservationId, outcome, row, dedupeId: charge.id });
    return outcome;
  }

  // The cleared notice that the charge module ignores (the charge was already approved by a PAYMENT_CONFIRMED, whose hook may still be pending): no hook fires for it, so the processor calls this.
  // It settles from every waiting status like the cleared hook does, so the order of the two notices does not matter; a reservation that is closed is explained to the team, never reported as confirmed.
  async settleCleared(params: { readonly charge: StoredCharge }): Promise<SettlementOutcome> {
    const { charge } = params;
    const reservationId = reservationIdOfReference(charge.reference);
    if (!reservationId || !HOLD_SETTLING_PURPOSES.has(charge.purpose)) return SETTLEMENT_OUTCOME.UNRELATED;
    const tenantId = charge.tenantKey;
    const { outcome, row } = await this.confirmOrExplain({ tenantId, reservationId, chargeId: charge.id });
    logger.info('cleared payment settled', { reservationId, chargeId: charge.id, outcome });
    if (PAID_OUTCOMES.has(outcome)) await this.tellGuestOfPayment({ tenantId, reservationId, charge });
    await this.announce({ tenantId, reservationId, outcome, row, dedupeId: charge.id });
    return outcome;
  }

  // A refund or a chargeback is already on the charge's status (the module records it): the reservation history keeps it, the team is told so it can look at the reservation,
  // and a refund (not a chargeback) is told to the guest by e-mail.
  async noticeRefunded(params: ChargeHookParams): Promise<void> {
    const reservationId = reservationIdOfReference(params.charge.reference);
    if (!reservationId) return;
    const row = await this.dependencies.reservationsService.findRow({ tenantId: params.charge.tenantKey, reservationId });
    await this.dependencies.recordReversal({ row, charge: params.charge, previousStatus: params.previousStatus, eventId: params.eventId });
    if (params.charge.status === CHARGE_STATUS.REFUNDED) await this.dependencies.notifyGuestOfRefund({ row, eventId: params.eventId });
    // Money that was approved but never cleared and is now gone: the reservation keeps its dates (no rule cancels by itself), so the team must be told to act.
    const kind = row.status === HOLD_STATUS.PAYMENT_CONFIRMING ? PAYMENT_NOTICE_KIND.REFUNDED_CONFIRMING : PAYMENT_NOTICE_KIND.REFUNDED;
    await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: row.tenantId, kind, reservationCode: row.code, dedupeId: params.eventId }));
  }

  // Best effort: a mail that cannot be queued never holds the settlement (the module would repeat the hook and the team notice).
  private async tellGuestOfPayment(params: { readonly tenantId: string; readonly reservationId: string; readonly charge: StoredCharge }): Promise<void> {
    await this.dependencies.notifyGuestOfPayment?.(params).catch((error: unknown) => logger.warn('payment received e-mail not queued', { reservationId: params.reservationId, error: error instanceof Error ? error.name : 'unknown' }));
  }

  // The balance (or the security deposit) is paid beside the stay's payment: nothing changes in the reservation, the team is told once per charge and the guest's screens refresh.
  private async announceSidePayment(params: { readonly tenantId: string; readonly reservationId: string; readonly chargeId: string; readonly kind: PaymentNoticeKind }): Promise<SettlementOutcome> {
    const row = await this.dependencies.reservationsService.findRow({ tenantId: params.tenantId, reservationId: params.reservationId });
    this.dependencies.reservationsService.publish({ tenantId: params.tenantId, reservationId: params.reservationId });
    await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: params.tenantId, kind: params.kind, reservationCode: row.code, dedupeId: params.chargeId }));
    return SETTLEMENT_OUTCOME.BALANCE_PAID;
  }

  private async announce(params: { readonly tenantId: string; readonly reservationId: string; readonly outcome: SettlementOutcome; readonly row: ReservationRow; readonly dedupeId: string }): Promise<void> {
    const { tenantId, reservationId, outcome } = params;
    const changesStatus = outcome === SETTLEMENT_OUTCOME.CONFIRMED || outcome === SETTLEMENT_OUTCOME.REOPENED || outcome === SETTLEMENT_OUTCOME.CONFIRMING || outcome === SETTLEMENT_OUTCOME.REOPENED_CONFIRMING;
    // The guest's e-mail and the panel's live update ride on the publish; the mail dedupes, so a repeat sends nothing new.
    if (changesStatus || outcome === SETTLEMENT_OUTCOME.ALREADY_CONFIRMED || outcome === SETTLEMENT_OUTCOME.ALREADY_CONFIRMING) this.dependencies.reservationsService.publish({ tenantId, reservationId });
    const kind = NOTICE_OF_OUTCOME[outcome];
    if (kind) await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId, kind, reservationCode: params.row.code, dedupeId: params.dedupeId }));
    if (outcome === SETTLEMENT_OUTCOME.CONFIRMED || outcome === SETTLEMENT_OUTCOME.REOPENED || outcome === SETTLEMENT_OUTCOME.ALREADY_CONFIRMED) await this.dependencies.scheduleBalance({ tenantId, reservationId });
  }

  // Approved, not cleared: the reservation waits for the money with its dates blocked and no deadline running. Already confirmed (the cleared notice came first) or already waiting: nothing changes.
  private async moveToConfirming(params: { readonly tenantId: string; readonly reservationId: string; readonly chargeId: string }): Promise<{ readonly outcome: SettlementOutcome; readonly row: ReservationRow }> {
    const { tenantId, reservationId } = params;
    try {
      const { changed, before } = await this.dependencies.reservationsService.setStatusBySystem({
        tenantId, reservationId, from: [HOLD_STATUS.AWAITING_PAYMENT, HOLD_STATUS.EXPIRED], to: HOLD_STATUS.PAYMENT_CONFIRMING, origin: CHANGE_ORIGIN.ASAAS, reason: `charge:${params.chargeId}`,
        inTransaction: (transaction) => this.dependencies.scheduler.cancelPending({ reservationId, keepKinds: KEPT_TIMER_KINDS }, { transaction }).then(() => undefined),
      });
      if (changed) return { outcome: before.status === HOLD_STATUS.EXPIRED ? SETTLEMENT_OUTCOME.REOPENED_CONFIRMING : SETTLEMENT_OUTCOME.CONFIRMING, row: before };
      if (before.status === 'confirmed') return { outcome: SETTLEMENT_OUTCOME.ALREADY_CONFIRMED, row: before };
      return { outcome: before.status === HOLD_STATUS.PAYMENT_CONFIRMING ? SETTLEMENT_OUTCOME.ALREADY_CONFIRMING : SETTLEMENT_OUTCOME.NOT_WAITING, row: before };
    } catch (error) {
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      return { outcome: SETTLEMENT_OUTCOME.DATES_TAKEN, row: await this.dependencies.reservationsService.findRow({ tenantId, reservationId }) };
    }
  }

  private async confirmOrExplain(params: { readonly tenantId: string; readonly reservationId: string; readonly chargeId: string }): Promise<{ readonly outcome: SettlementOutcome; readonly row: ReservationRow }> {
    const { tenantId, reservationId } = params;
    try {
      const { changed, before } = await this.dependencies.reservationsService.setStatusBySystem({
        tenantId, reservationId, from: [HOLD_STATUS.AWAITING_PAYMENT, HOLD_STATUS.PAYMENT_CONFIRMING, HOLD_STATUS.EXPIRED], to: 'confirmed', origin: CHANGE_ORIGIN.ASAAS, reason: `charge:${params.chargeId}`,
        inTransaction: (transaction) => this.dependencies.scheduler.cancelPending({ reservationId, keepKinds: KEPT_TIMER_KINDS }, { transaction }).then(() => undefined),
      });
      if (changed) return { outcome: before.status === HOLD_STATUS.EXPIRED ? SETTLEMENT_OUTCOME.REOPENED : SETTLEMENT_OUTCOME.CONFIRMED, row: before };
      return { outcome: before.status === 'confirmed' ? SETTLEMENT_OUTCOME.ALREADY_CONFIRMED : SETTLEMENT_OUTCOME.CLEARED_ON_CLOSED, row: before };
    } catch (error) {
      if (!(error instanceof ReservationDatesUnavailableError)) throw error;
      return { outcome: SETTLEMENT_OUTCOME.DATES_TAKEN, row: await this.dependencies.reservationsService.findRow({ tenantId, reservationId }) };
    }
  }
}
