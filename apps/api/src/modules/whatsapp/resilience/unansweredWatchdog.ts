// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CONTINGENCY_MAXIMUM_ATTEMPTS, CONTINGENCY_REASON, CONTINGENCY_STATUS } from './contingencyReply.constant';
import type { ContingencyReplyService } from './contingencyReply.service';

const logger = createLogger('whatsapp.watchdog');
export const WATCHDOG_INTERVAL_MS = 60_000;
export const UNANSWERED_AFTER_SECONDS = 120;
// Older than this the 24 h window is nearly gone and the text could not go anyway; it also bounds the first run after a deploy.
export const UNANSWERED_LOOKBACK_SECONDS = 60 * 60;
const BATCH_LIMIT = 50;
const ADVISORY_LOCK_NAME = 'whatsapp:unanswered-watchdog';

export type UnansweredCandidate = { readonly company_id: string; readonly whatsapp_number: string; readonly message_id: string };

// Latest inbound message of each conversation, old enough, with nothing sent after it and not yet handled for good.
export async function findUnansweredMessages(params: { readonly database: Database; readonly olderThanSeconds?: number }): Promise<UnansweredCandidate[]> {
  const olderThan = params.olderThanSeconds ?? UNANSWERED_AFTER_SECONDS;
  const rows = await params.database.execute(sql`
    SELECT m.company_id, m.whatsapp_number, m.id AS message_id
    FROM meta_whatsapp.sessions s
    JOIN LATERAL (
      SELECT i.id, i.company_id, i.whatsapp_number, i.created_at, i.type FROM meta_whatsapp.messages i
      WHERE i.session_id = s.id AND i.direction = 'inbound' ORDER BY i.created_at DESC LIMIT 1
    ) m ON true
    WHERE s.last_inbound_at > now() - make_interval(secs => ${UNANSWERED_LOOKBACK_SECONDS})
      AND m.created_at < now() - make_interval(secs => ${olderThan})
      AND m.created_at > now() - make_interval(secs => ${UNANSWERED_LOOKBACK_SECONDS})
      AND m.type <> 'reaction'
      AND NOT EXISTS (SELECT 1 FROM meta_whatsapp.messages o WHERE o.session_id = s.id AND o.direction = 'outbound' AND o.created_at > m.created_at)
      AND NOT EXISTS (
        SELECT 1 FROM whatsapp_contingency_replies c
        WHERE c.inbound_message_id = m.id AND (c.status <> ${CONTINGENCY_STATUS.PENDING} OR c.attempts >= ${CONTINGENCY_MAXIMUM_ATTEMPTS}))
    ORDER BY m.created_at LIMIT ${BATCH_LIMIT}`);
  return rows as unknown as UnansweredCandidate[];
}

export type UnansweredWatchdogParams = { readonly database: Database; readonly contingency: ContingencyReplyService };

// One loop (never setInterval) and one instance at a time (Postgres advisory lock, released on commit or crash).
export class UnansweredWatchdog {
  private isRunning = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly params: UnansweredWatchdogParams) {}

  // Returns how many customers were handled; false when another instance holds the lock.
  async runOnce(): Promise<number | false> {
    return this.params.database.transaction(async (transaction) => {
      const [lock] = await transaction.execute(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${ADVISORY_LOCK_NAME}, 0)) AS acquired`);
      if (!lock?.['acquired']) return false;
      const candidates = await findUnansweredMessages({ database: this.params.database });
      for (const candidate of candidates) {
        await this.params.contingency.replyOnce({
          companyId: candidate.company_id, whatsappNumber: candidate.whatsapp_number, inboundMessageId: candidate.message_id, reason: CONTINGENCY_REASON.UNANSWERED,
        });
      }
      if (candidates.length > 0) logger.warn('unanswered conversations handled', { count: candidates.length });
      return candidates.length;
    });
  }

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.schedule(0);
  }

  stop(): void {
    this.isRunning = false;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => void this.tick(), delay);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    if (!this.isRunning) return;
    await this.runOnce().catch((error: unknown) => logger.error('unanswered watchdog failed', { error: describeError(error) }));
    if (this.isRunning) this.schedule(WATCHDOG_INTERVAL_MS);
  }
}
