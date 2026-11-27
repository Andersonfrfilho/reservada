// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';

import { PANEL_LINK } from '@/modules/notification/staffNotification.constant';

import type { Database } from '../connection';
import { MILLISECONDS_PER_HOUR, SECONDS_BETWEEN_MESSAGES } from './demoData.constant';

export type BackdateConversationParams = {
  readonly database: Database;
  readonly tenantId: string;
  readonly sessionId: string;
  readonly hoursAgo: number;
  // Read by the team (nothing unread), or left unread.
  readonly isRead: boolean;
};

// Moves a freshly driven conversation into the past, spacing its messages out like a real chat; only timestamps change.
export async function backdateConversation(params: BackdateConversationParams): Promise<void> {
  const { database, sessionId } = params;
  const startedAt = new Date(Date.now() - params.hoursAgo * MILLISECONDS_PER_HOUR);
  await database.execute(sql`UPDATE meta_whatsapp.messages AS target
    SET created_at = ${startedAt.toISOString()}::timestamptz + (ordered.position - 1) * (${SECONDS_BETWEEN_MESSAGES} * interval '1 second')
    FROM (SELECT id, row_number() OVER (ORDER BY created_at) AS position FROM meta_whatsapp.messages WHERE session_id = ${sessionId}) AS ordered
    WHERE target.id = ordered.id`);
  await database.execute(sql`UPDATE meta_whatsapp.sessions SET
      created_at = ${startedAt.toISOString()}::timestamptz,
      last_activity = (SELECT max(created_at) FROM meta_whatsapp.messages WHERE session_id = ${sessionId}),
      updated_at = (SELECT max(created_at) FROM meta_whatsapp.messages WHERE session_id = ${sessionId}),
      last_inbound_at = (SELECT max(created_at) FROM meta_whatsapp.messages WHERE session_id = ${sessionId} AND direction = 'inbound'),
      human_requested_at = CASE WHEN human_requested_at IS NULL THEN NULL
        ELSE (SELECT max(created_at) FROM meta_whatsapp.messages WHERE session_id = ${sessionId} AND direction = 'inbound') END,
      last_agent_read_at = ${params.isRead ? sql`(SELECT max(created_at) + interval '1 minute' FROM meta_whatsapp.messages WHERE session_id = ${sessionId})` : sql`NULL`}
    WHERE id = ${sessionId}`);
  await database.execute(sql`UPDATE notification.notifications
    SET created_at = (SELECT last_inbound_at FROM meta_whatsapp.sessions WHERE id = ${sessionId}), updated_at = (SELECT last_inbound_at FROM meta_whatsapp.sessions WHERE id = ${sessionId})
    WHERE company_id = ${params.tenantId} AND payload->>'link' = ${PANEL_LINK.CONVERSATION(sessionId)}`);
}
