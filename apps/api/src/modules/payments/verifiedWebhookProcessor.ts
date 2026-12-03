// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS, PAYMENT_EVENT_TYPE } from '@adatechnology/payment-contracts';
import type { JobHandler } from '@adatechnology/job-queue-contracts';
import { WEBHOOK_EVENT_STATUS, type ChargeModule } from '@adatechnology/payment-module';

import { buildPaymentNotice, PAYMENT_NOTICE_KIND, type PaymentNoticeKind } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { AsaasPaymentVerifier } from './asaasPaymentVerifier';
import { ASAAS_NOTICE, EXPECTED_PAYMENT_STATE, type ExpectedPaymentState } from './paymentVerification.constant';
import { PaymentNotConfirmedError, reservationIdOfReference, type PaymentSettlementService } from './paymentSettlement.service';

const logger = createLogger('verified-webhook-processor');
const MAX_ERROR_LENGTH = 500;
// Every event that moves a charge's status, with what the account must say and the status that makes the notice moot.
type VerifiedRule = { readonly expected: ExpectedPaymentState; readonly alreadyIn: string | undefined; readonly alertKind: PaymentNoticeKind };
const VERIFIED_EVENTS: Readonly<Record<string, VerifiedRule>> = {
  [PAYMENT_EVENT_TYPE.PAYMENT_APPROVED]: { expected: EXPECTED_PAYMENT_STATE.PAID, alreadyIn: CHARGE_STATUS.APPROVED, alertKind: PAYMENT_NOTICE_KIND.UNCONFIRMED },
  [PAYMENT_EVENT_TYPE.PAYMENT_REFUNDED]: { expected: EXPECTED_PAYMENT_STATE.REFUNDED, alreadyIn: CHARGE_STATUS.REFUNDED, alertKind: PAYMENT_NOTICE_KIND.UNCONFIRMED_CHANGE },
  [PAYMENT_EVENT_TYPE.PAYMENT_CHARGEBACK]: { expected: EXPECTED_PAYMENT_STATE.CHARGEBACK, alreadyIn: CHARGE_STATUS.CHARGEBACK, alertKind: PAYMENT_NOTICE_KIND.UNCONFIRMED_CHANGE },
  [PAYMENT_EVENT_TYPE.PAYMENT_FAILED]: { expected: EXPECTED_PAYMENT_STATE.FAILED, alreadyIn: CHARGE_STATUS.FAILED, alertKind: PAYMENT_NOTICE_KIND.UNCONFIRMED_CHANGE },
};
// A PAYMENT_RECEIVED must be backed by cleared money (RECEIVED / RECEIVED_IN_CASH) and is never skipped for an already approved charge: it is what turns an approved-not-cleared reservation into a confirmed one.
const CLEARED_RULE: VerifiedRule = { expected: EXPECTED_PAYMENT_STATE.SETTLED, alreadyIn: undefined, alertKind: PAYMENT_NOTICE_KIND.UNCONFIRMED };
const NOT_YET_APPLIED: ReadonlySet<string> = new Set([WEBHOOK_EVENT_STATUS.RECEIVED, WEBHOOK_EVENT_STATUS.UNMATCHED, WEBHOOK_EVENT_STATUS.FAILED]);

type Dependencies = {
  readonly charges: Pick<ChargeModule, 'store' | 'jobHandlers'> & { readonly useCases: Pick<ChargeModule['useCases'], 'processWebhookEvent' | 'reprocessWebhookEvent'> };
  readonly verifier: Pick<AsaasPaymentVerifier, 'verify'>;
  readonly settlement: Pick<PaymentSettlementService, 'settleCleared'>;
  readonly reservationsService: Pick<ReservationsService, 'findRow'>;
  readonly notifyStaff: NotifyStaff;
  readonly now?: (() => Date) | undefined;
  readonly jobKind: string;
};

// A notice is only a claim (the token can leak). The charge module moves the charge to `approved` as soon as it applies a "paid" notice, so the company's own Asaas account must agree BEFORE the module sees it:
// otherwise a forged notice would leave the charge paid locally (the guest loses the Pix, the real payment is ignored, the hold expiry skips the charge). Unverified: the notice stays failed (the module's own
// retry/recovery with backoff and cap applies), the team is told once, and the charge is untouched. The same holds for refund, chargeback and failure notices (a forged refund would flip a genuine approved charge): each is checked against the account's current state. Follow-up for the SDK: a verification hook before the status transition, so this wrapper can go.
function ruleOf(event: { readonly type: string; readonly providerEventType: string }): VerifiedRule | undefined {
  if (event.type === PAYMENT_EVENT_TYPE.PAYMENT_APPROVED && event.providerEventType === ASAAS_NOTICE.PAYMENT_RECEIVED) return CLEARED_RULE;
  return VERIFIED_EVENTS[event.type];
}

export function createVerifiedWebhookProcessor(dependencies: Dependencies) {
  const { store } = dependencies.charges;

  async function markNotApplied(params: { readonly eventId: string; readonly chargeId: string | undefined; readonly error: string }): Promise<void> {
    await store.markWebhookEvent({ id: params.eventId, status: WEBHOOK_EVENT_STATUS.FAILED, chargeId: params.chargeId, lastError: params.error.slice(0, MAX_ERROR_LENGTH), at: (dependencies.now ?? (() => new Date()))() });
  }

  async function alertOnce(params: { readonly tenantKey: string; readonly reference: string; readonly eventId: string; readonly kind: PaymentNoticeKind }): Promise<void> {
    const reservationId = reservationIdOfReference(params.reference);
    if (!reservationId) return;
    const row = await dependencies.reservationsService.findRow({ tenantId: params.tenantKey, reservationId });
    await dependencies.notifyStaff(buildPaymentNotice({ tenantId: params.tenantKey, kind: params.kind, reservationCode: row.code, dedupeId: params.eventId }));
  }

  async function requireProviderConfirmation(eventId: string): Promise<void> {
    const event = await store.findWebhookEvent(eventId);
    const rule = event ? ruleOf(event) : undefined;
    if (!event || !rule || !NOT_YET_APPLIED.has(event.status)) return;
    const charge = await store.findChargeForEvent({ tenantKey: event.tenantKey, provider: event.provider, providerObjectId: event.providerObjectId, transactionId: event.transactionId, reference: event.reference });
    if (!charge || (rule.alreadyIn !== undefined && charge.status === rule.alreadyIn)) return;
    let verification;
    try {
      verification = await dependencies.verifier.verify(charge, { paymentId: event.transactionId ?? undefined, expected: rule.expected });
    } catch (error) {
      await markNotApplied({ eventId, chargeId: charge.id, error: describeError(error) });
      throw error;
    }
    if (verification.isConfirmed) return;
    logger.warn('notice not confirmed by the provider', { eventId, type: event.type, chargeId: charge.id, reason: verification.reason });
    const failure = new PaymentNotConfirmedError(verification.reason);
    await markNotApplied({ eventId, chargeId: charge.id, error: failure.message });
    await alertOnce({ tenantKey: charge.tenantKey, reference: charge.reference, eventId, kind: rule.alertKind });
    throw failure;
  }

  // The module ignores a notice for a charge that is already approved, so no hook runs for a PAYMENT_RECEIVED that follows a PAYMENT_CONFIRMED: the settlement is applied here (idempotent, verified above).
  async function settleClearedNotice(eventId: string): Promise<void> {
    const event = await store.findWebhookEvent(eventId);
    if (event?.providerEventType !== ASAAS_NOTICE.PAYMENT_RECEIVED) return;
    const charge = await store.findChargeForEvent({ tenantKey: event.tenantKey, provider: event.provider, providerObjectId: event.providerObjectId, transactionId: event.transactionId, reference: event.reference });
    if (charge?.status === CHARGE_STATUS.APPROVED) await dependencies.settlement.settleCleared({ charge });
  }

  const jobHandler: JobHandler = async (execution) => {
    const eventId = execution.job.payload['eventId'];
    if (typeof eventId === 'string') await requireProviderConfirmation(eventId);
    await dependencies.charges.jobHandlers[dependencies.jobKind]?.(execution);
    if (typeof eventId === 'string') await settleClearedNotice(eventId);
  };

  return {
    jobHandler,
    useCases: {
      reprocessWebhookEvent: async (params: { readonly eventId: string }) => {
        await requireProviderConfirmation(params.eventId);
        const result = await dependencies.charges.useCases.reprocessWebhookEvent(params);
        await settleClearedNotice(params.eventId);
        return result;
      },
    },
  };
}
