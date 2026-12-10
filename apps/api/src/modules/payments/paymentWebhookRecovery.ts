// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeModule } from '@adatechnology/payment-module';
import { WEBHOOK_EVENT_STATUS, paymentWebhookEvents } from '@adatechnology/payment-module';
import { and, asc, eq, inArray, isNull, lt, not, or, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { buildPaymentWebhookGivenUpNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { describeWebhookEvent, WEBHOOK_AUTO_RETRY_BACKOFF_CAP_MINUTES, WEBHOOK_AUTO_RETRY_MAX_ATTEMPTS } from './paymentWebhookEventState';

const logger = createLogger('payment-webhook-recovery');
const RECOVERY_INTERVAL_MS = 60_000;
const DEFAULT_RECEIVED_AGE_MS = 5 * 60_000;
const BATCH_LIMIT = 50;
const ADVISORY_LOCK_NAME = 'payment-webhook-recovery';
const AMOUNT_MISMATCH_LIKE = 'valor divergente%';
// The same case caught by the verifier before the module (the account received less than the charge).
const BELOW_CHARGE_LIKE = '%provider value is below the charge%';

export type PaymentWebhookRecovery = { readonly runOnce: (options?: { readonly olderThanMs?: number }) => Promise<number>; readonly start: () => void; readonly stop: () => void };

type Dependencies = { readonly database: Database; readonly charges: Pick<ChargeModule['useCases'], 'reprocessWebhookEvent'>; readonly notifyStaff: NotifyStaff };

const events = paymentWebhookEvents;
// The wait after the last try doubles with each attempt up to a cap, so a notice that cannot settle does not hit the provider every minute.
const hasWaitedEnough = sql`coalesce(${events.processedAt}, ${events.receivedAt}) + least(power(2, ${events.attempts}), ${WEBHOOK_AUTO_RETRY_BACKOFF_CAP_MINUTES}) * interval '1 minute' <= now()`;

// Notices stuck in the middle, found again every minute by one instance at a time (a Postgres advisory lock held for the whole pass, released on commit or crash): stored but never queued (the process died),
// not matching a charge yet, failed, or applied whose reservation update never concluded. Each is tried again with a growing wait and a cap of attempts; a value that disagrees with the charge is never retried
// by itself. When the cap is reached the team is told once, and from then on only a person (the reprocess routes) moves it.
export function createPaymentWebhookRecovery(dependencies: Dependencies): PaymentWebhookRecovery {
  const { database } = dependencies;
  let timer: ReturnType<typeof setInterval> | undefined;

  function selectCandidates(receivedBefore: Date) {
    const isUnderCap = lt(events.attempts, WEBHOOK_AUTO_RETRY_MAX_ATTEMPTS);
    return database.select({ id: events.id }).from(events).where(or(
      and(eq(events.status, WEBHOOK_EVENT_STATUS.RECEIVED), lt(events.receivedAt, receivedBefore)),
      and(inArray(events.status, [WEBHOOK_EVENT_STATUS.UNMATCHED, WEBHOOK_EVENT_STATUS.FAILED]), not(sql`coalesce(${events.lastError}, '') like ${AMOUNT_MISMATCH_LIKE}`), not(sql`coalesce(${events.lastError}, '') like ${BELOW_CHARGE_LIKE}`), isUnderCap, hasWaitedEnough),
      and(eq(events.status, WEBHOOK_EVENT_STATUS.APPLIED), isNull(events.hookedAt), isUnderCap, hasWaitedEnough),
    )).orderBy(asc(sql`coalesce(${events.processedAt}, ${events.receivedAt})`)).limit(BATCH_LIMIT);
  }

  // One at a time on purpose: each pass holds the event's own lock and a second connection for the hook.
  async function retry(eventId: string): Promise<void> {
    try {
      await dependencies.charges.reprocessWebhookEvent({ eventId });
    } catch (error) {
      logger.warn('webhook event could not be reprocessed', { eventId, error: describeError(error) });
    }
    const [row] = await database.select().from(events).where(eq(events.id, eventId));
    if (row && describeWebhookEvent(row).isGivenUp) await dependencies.notifyStaff(buildPaymentWebhookGivenUpNotice({ tenantId: row.tenantKey, eventId: row.id }));
  }

  async function runOnce(options: { readonly olderThanMs?: number } = {}): Promise<number> {
    try {
      return await database.transaction(async (transaction) => {
        const [lock] = await transaction.execute(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${ADVISORY_LOCK_NAME}, 0)) AS acquired`);
        if (!lock?.['acquired']) return 0;
        const candidates = await selectCandidates(new Date(Date.now() - (options.olderThanMs ?? DEFAULT_RECEIVED_AGE_MS)));
        for (const candidate of candidates) await retry(candidate.id);
        return candidates.length;
      });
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
