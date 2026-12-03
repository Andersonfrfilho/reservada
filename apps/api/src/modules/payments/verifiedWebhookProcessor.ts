// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS, PAYMENT_EVENT_TYPE } from '@adatechnology/payment-contracts';
import type { JobHandler } from '@adatechnology/job-queue-contracts';
import { WEBHOOK_EVENT_STATUS, type ChargeModule } from '@adatechnology/payment-module';

import { buildPaymentNotice, PAYMENT_NOTICE_KIND } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import type { AsaasPaymentVerifier } from './asaasPaymentVerifier';
import { PaymentNotConfirmedError, reservationIdOfReference } from './paymentSettlement.service';

const logger = createLogger('verified-webhook-processor');
const MAX_ERROR_LENGTH = 500;
const NOT_YET_APPLIED: ReadonlySet<string> = new Set([WEBHOOK_EVENT_STATUS.RECEIVED, WEBHOOK_EVENT_STATUS.UNMATCHED, WEBHOOK_EVENT_STATUS.FAILED]);

type Dependencies = {
  readonly charges: Pick<ChargeModule, 'store' | 'jobHandlers'> & { readonly useCases: Pick<ChargeModule['useCases'], 'processWebhookEvent' | 'reprocessWebhookEvent'> };
  readonly verifier: Pick<AsaasPaymentVerifier, 'verify'>;
  readonly reservationsService: Pick<ReservationsService, 'findRow'>;
  readonly notifyStaff: NotifyStaff;
  readonly now?: (() => Date) | undefined;
  readonly jobKind: string;
};

// A notice is only a claim (the token can leak). The charge module moves the charge to `approved` as soon as it applies a "paid" notice, so the company's own Asaas account must agree BEFORE the module sees it:
// otherwise a forged notice would leave the charge paid locally (the guest loses the Pix, the real payment is ignored, the hold expiry skips the charge). Unverified: the notice stays failed (the module's own
// retry/recovery with backoff and cap applies), the team is told once, and the charge is untouched. Follow-up for the SDK: a verification hook before the status transition, so this wrapper can go.
export function createVerifiedWebhookProcessor(dependencies: Dependencies) {
  const { store } = dependencies.charges;

  async function markNotApplied(params: { readonly eventId: string; readonly chargeId: string | undefined; readonly error: string }): Promise<void> {
    await store.markWebhookEvent({ id: params.eventId, status: WEBHOOK_EVENT_STATUS.FAILED, chargeId: params.chargeId, lastError: params.error.slice(0, MAX_ERROR_LENGTH), at: (dependencies.now ?? (() => new Date()))() });
  }

  async function alertOnce(params: { readonly tenantKey: string; readonly reference: string; readonly eventId: string }): Promise<void> {
    const reservationId = reservationIdOfReference(params.reference);
    if (!reservationId) return;
    const row = await dependencies.reservationsService.findRow({ tenantId: params.tenantKey, reservationId });
    await dependencies.notifyStaff(buildPaymentNotice({ tenantId: params.tenantKey, kind: PAYMENT_NOTICE_KIND.UNCONFIRMED, reservationCode: row.code, dedupeId: params.eventId }));
  }

  async function requireProviderConfirmation(eventId: string): Promise<void> {
    const event = await store.findWebhookEvent(eventId);
    if (!event || !NOT_YET_APPLIED.has(event.status) || event.type !== PAYMENT_EVENT_TYPE.PAYMENT_APPROVED) return;
    const charge = await store.findChargeForEvent({ tenantKey: event.tenantKey, provider: event.provider, providerObjectId: event.providerObjectId, transactionId: event.transactionId, reference: event.reference });
    if (!charge || charge.status === CHARGE_STATUS.APPROVED) return;
    let verification;
    try {
      verification = await dependencies.verifier.verify(charge, { paymentId: event.transactionId ?? undefined });
    } catch (error) {
      await markNotApplied({ eventId, chargeId: charge.id, error: describeError(error) });
      throw error;
    }
    if (verification.isConfirmed) return;
    logger.warn('paid notice not confirmed by the provider', { eventId, chargeId: charge.id, reason: verification.reason });
    const failure = new PaymentNotConfirmedError(verification.reason);
    await markNotApplied({ eventId, chargeId: charge.id, error: failure.message });
    await alertOnce({ tenantKey: charge.tenantKey, reference: charge.reference, eventId });
    throw failure;
  }

  const jobHandler: JobHandler = async (execution) => {
    const eventId = execution.job.payload['eventId'];
    if (typeof eventId === 'string') await requireProviderConfirmation(eventId);
    await dependencies.charges.jobHandlers[dependencies.jobKind]?.(execution);
  };

  return {
    jobHandler,
    useCases: {
      reprocessWebhookEvent: async (params: { readonly eventId: string }) => {
        await requireProviderConfirmation(params.eventId);
        return dependencies.charges.useCases.reprocessWebhookEvent(params);
      },
    },
  };
}
