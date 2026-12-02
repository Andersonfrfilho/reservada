// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { WindowExpiredError } from '@adatechnology/meta-whatsapp-contracts';
import type { MetaWhatsAppModule } from '@adatechnology/meta-whatsapp-module';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';
import { runWithBotLocale, setBotLocale } from '@/modules/bot/shared/botLocale';
import { localeOfContact } from '@/modules/contacts/contacts.repository';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';
import { maskPhone } from '@/shared/logging/redact';

import { DEFAULT_FLOW_TIMEOUT_MINUTES } from './flowTimeout';

const logger = createLogger('whatsapp.idle-flow-closer');
export const IDLE_FLOW_CLOSER_INTERVAL_MS = 60_000;
// WhatsApp's customer service window is 24 h; ten minutes of margin keep the free text from landing just outside it.
const SERVICE_WINDOW_SECONDS = 24 * 60 * 60 - 10 * 60;
// Only conversations that stopped at most this long after the timeout: the first run after a deploy does not close old ones in bulk.
const LOOKBACK_AFTER_TIMEOUT_MINUTES = 60;
const BATCH_LIMIT = 50;
const ADVISORY_LOCK_NAME = 'whatsapp:idle-flow-closer';

type IdleConversation = { readonly session_id: string; readonly company_id: string; readonly whatsapp_number: string; readonly sends_closing: boolean; readonly is_window_open: boolean };

// Conversations with the robot, stopped in the middle of a flow for longer than the company's timeout (0 = never).
export async function findIdleFlows(database: Database): Promise<IdleConversation[]> {
  const rows = await database.execute(sql`
    WITH settings AS (
      SELECT id AS company_id,
        COALESCE((site_settings->>'flowTimeoutMinutes')::int, ${DEFAULT_FLOW_TIMEOUT_MINUTES}) AS timeout_minutes,
        COALESCE((site_settings->>'flowTimeoutClosingEnabled')::boolean, true) AS sends_closing
      FROM tenants
    )
    SELECT s.id AS session_id, s.company_id, s.whatsapp_number, t.sends_closing,
      COALESCE(s.last_inbound_at > now() - make_interval(secs => ${SERVICE_WINDOW_SECONDS}), false) AS is_window_open
    FROM meta_whatsapp.sessions s
    JOIN settings t ON t.company_id = s.company_id
    JOIN LATERAL (SELECT max(m.created_at) AS last_at FROM meta_whatsapp.messages m WHERE m.session_id = s.id) last ON true
    WHERE t.timeout_minutes > 0
      AND s.mode <> 'human' AND s.human_requested_at IS NULL
      AND (s.flow_key IS NOT NULL OR s.current_node_id IS NOT NULL)
      AND last.last_at < now() - make_interval(mins => t.timeout_minutes)
      AND last.last_at > now() - make_interval(mins => t.timeout_minutes + ${LOOKBACK_AFTER_TIMEOUT_MINUTES})
    ORDER BY last.last_at LIMIT ${BATCH_LIMIT}`);
  return rows as unknown as IdleConversation[];
}

export type IdleFlowCloserParams = {
  readonly database: Database;
  readonly getModule: () => MetaWhatsAppModule | undefined;
  readonly renderClosing: (params: { readonly companyId: string }) => Promise<string>;
};

// Closes conversations left in the middle of a flow: the closing text (only inside the 24 h window, never a paid template) and the flow back to the start.
export class IdleFlowCloser {
  private isRunning = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly params: IdleFlowCloserParams) {}

  async runOnce(): Promise<number | false> {
    return this.params.database.transaction(async (transaction) => {
      const [lock] = await transaction.execute(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${ADVISORY_LOCK_NAME}, 0)) AS acquired`);
      if (!lock?.['acquired']) return false;
      const idle = await findIdleFlows(this.params.database);
      for (const conversation of idle) await this.close(conversation);
      return idle.length;
    });
  }

  private async close(conversation: IdleConversation): Promise<void> {
    if (conversation.sends_closing && conversation.is_window_open) await this.sendClosing(conversation);
    await this.params.database.execute(sql`UPDATE meta_whatsapp.sessions SET flow_key = NULL, current_node_id = NULL WHERE id = ${conversation.session_id}`);
  }

  private async sendClosing(conversation: IdleConversation): Promise<void> {
    const module = this.params.getModule();
    if (!module) return;
    const { company_id: companyId, whatsapp_number: whatsappNumber } = conversation;
    try {
      const body = await runWithBotLocale(async () => {
        const [contact] = await this.params.database.select({ locale: contacts.locale }).from(contacts)
          .where(and(eq(contacts.tenantId, companyId), eq(contacts.phone, whatsappNumber)));
        setBotLocale(contact ? localeOfContact(contact) : undefined);
        return this.params.renderClosing({ companyId });
      });
      await module.conversations.send.sendText({ companyId, whatsappNumber, body, sender: 'bot', startState: 'start' });
    } catch (error: unknown) {
      if (error instanceof WindowExpiredError) return;
      logger.error('closing text not sent', { contact: maskPhone(whatsappNumber), error: describeError(error) });
    }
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
    await this.runOnce().catch((error: unknown) => logger.error('idle flow closer failed', { error: describeError(error) }));
    if (this.isRunning) this.schedule(IDLE_FLOW_CLOSER_INTERVAL_MS);
  }
}
