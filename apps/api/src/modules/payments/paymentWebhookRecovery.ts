// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeModule } from '@adatechnology/payment-module';

import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

const logger = createLogger('payment-webhook-recovery');
const RECOVERY_INTERVAL_MS = 60_000;

export type PaymentWebhookRecovery = { readonly runOnce: (options?: { readonly olderThanMs?: number }) => Promise<number>; readonly start: () => void; readonly stop: () => void };

// A notice stored by a process that died before enqueueing it (or whose hook never concluded) is found here and queued again. The module's own queue idempotency and per-event lock make
// two instances running this at once harmless: the same job key, the same event, one settlement.
export function createPaymentWebhookRecovery(params: { readonly charges: Pick<ChargeModule['useCases'], 'recoverPendingWebhookEvents'> }): PaymentWebhookRecovery {
  let timer: ReturnType<typeof setInterval> | undefined;

  async function runOnce(options: { readonly olderThanMs?: number } = {}): Promise<number> {
    try {
      const result = await params.charges.recoverPendingWebhookEvents(options);
      for (const failure of result.failures) logger.warn('webhook event could not be recovered', { eventId: failure.eventId });
      return result.attempted;
    } catch (error) {
      logger.error('webhook recovery failed', { error: describeError(error) });
      return 0;
    }
  }

  return {
    runOnce,
    start: () => { timer ??= setInterval(() => void runOnce(), RECOVERY_INTERVAL_MS); },
    stop: () => { if (timer) clearInterval(timer); timer = undefined; },
  };
}
