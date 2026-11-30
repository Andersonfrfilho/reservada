// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';

import { UNANSWERED_LOOKBACK_SECONDS } from './unansweredWatchdog';

export const QUEUE_STALE_AFTER_SECONDS = 5 * 60;
// Jobs that gave up are not "pending": the customer already got the contingency reply and the team the alert.
const INBOUND_MAXIMUM_ATTEMPTS = 8;

export type QueueHealth = {
  readonly oldestPendingInboundJobSeconds: number | null;
  readonly oldestUnansweredMessageSeconds: number | null;
  readonly isStale: boolean;
};

type HealthRow = { readonly job_seconds: string | null; readonly message_seconds: string | null };

function toSeconds(value: string | null | undefined): number | null {
  return value === null || value === undefined ? null : Math.max(0, Math.round(Number(value)));
}

// One query: the oldest inbound job still waiting and the oldest customer message with nothing sent after it.
export async function readQueueHealth(database: Database): Promise<QueueHealth> {
  const rows = await database.execute(sql`
    SELECT
      (SELECT extract(epoch FROM now() - min(created_at)) FROM whatsapp_inbound_jobs WHERE attempts < ${INBOUND_MAXIMUM_ATTEMPTS}) AS job_seconds,
      (SELECT extract(epoch FROM now() - min(m.created_at))
         FROM meta_whatsapp.sessions s
         JOIN LATERAL (
           SELECT i.id, i.created_at, i.type FROM meta_whatsapp.messages i WHERE i.session_id = s.id AND i.direction = 'inbound' ORDER BY i.created_at DESC LIMIT 1
         ) m ON true
        WHERE s.last_inbound_at > now() - make_interval(secs => ${UNANSWERED_LOOKBACK_SECONDS}) AND m.type <> 'reaction'
          AND m.created_at > now() - make_interval(secs => ${UNANSWERED_LOOKBACK_SECONDS})
          AND NOT EXISTS (SELECT 1 FROM meta_whatsapp.messages o WHERE o.session_id = s.id AND o.direction = 'outbound' AND o.created_at > m.created_at)) AS message_seconds`);
  const row = rows[0] as HealthRow | undefined;
  const oldestPendingInboundJobSeconds = toSeconds(row?.job_seconds);
  const oldestUnansweredMessageSeconds = toSeconds(row?.message_seconds);
  const isStale = [oldestPendingInboundJobSeconds, oldestUnansweredMessageSeconds].some((seconds) => seconds !== null && seconds > QUEUE_STALE_AFTER_SECONDS);
  return { oldestPendingInboundJobSeconds, oldestUnansweredMessageSeconds, isStale };
}
