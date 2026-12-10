// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash, createHmac, randomInt } from 'node:crypto';

import { sessions } from '@adatechnology/meta-whatsapp-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { siteChatVisitors } from '@/infra/database/schema';
import type { ConversationsService } from '@/modules/whatsapp/conversations.service';
import type { MessagePayloadView } from '@/modules/whatsapp/conversationViews';
import type { SimulatorCommand } from '@/modules/whatsapp/simulatorIngress';
import type { WhatsAppModule } from '@/modules/whatsapp/whatsappModule';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';

import { SITE_CHAT_NUMBER_DIGITS, SITE_CHAT_NUMBER_PREFIX, type SiteChatChannel } from './chatChannel';
import { toWidgetMessages, type WidgetMessageView } from './siteChatTranscript';

const SIGNATURE_PREFIX = 'sha256=';
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60_000;
const SIGNING_CONTEXT = 'site-chat-session';
const TRANSCRIPT_LIMIT = 60;
// What the widget reads as "a person was called" (HANDOFF_OUTCOME of the SDK widget).
const OUTCOME = { BOT: 'bot', HUMAN: 'human' } as const;

export type SiteChatSession = { readonly tenantId: string; readonly whatsappNumber: string; readonly profileName: string };

type Dependencies = {
  readonly database: Database;
  readonly whatsapp: WhatsAppModule;
  readonly conversations: Pick<ConversationsService, 'messages'>;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

function randomDigits(length: number): string {
  return Array.from({ length }, () => String(randomInt(10))).join('');
}

// The robot of the WhatsApp module talking on the site: the visitor (or the signed-in guest) is a contact whose number starts with 0,
// every reply goes to the preview channel (never Meta) and the conversation shows in the panel, where the team takes over like on WhatsApp.
export class SiteChatService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): number {
    return (this.dependencies.now?.() ?? new Date()).getTime();
  }

  // A site visitor gets a fresh conversation; a guest always gets the same one (derived from the account), so the history follows them.
  async start(params: { readonly tenantId: string; readonly channel: SiteChatChannel; readonly profileName: string; readonly guestAccountId?: string | undefined }): Promise<string> {
    const digits = params.guestAccountId
      ? BigInt(`0x${createHash('sha256').update(`${params.tenantId}:${params.guestAccountId}`).digest('hex').slice(0, 15)}`).toString().slice(-SITE_CHAT_NUMBER_DIGITS).padStart(SITE_CHAT_NUMBER_DIGITS, '0')
      : randomDigits(SITE_CHAT_NUMBER_DIGITS);
    const whatsappNumber = `${SITE_CHAT_NUMBER_PREFIX[params.channel]}${digits}`;
    if (params.guestAccountId) {
      await this.dependencies.database.insert(siteChatVisitors).values({ tenantId: params.tenantId, whatsappNumber, guestAccountId: params.guestAccountId }).onConflictDoNothing();
    }
    return createMediaToken({ secret: this.dependencies.signingSecret, context: SIGNING_CONTEXT, claims: { key: `${params.tenantId}:${whatsappNumber}`, disposition: 'inline', filename: params.profileName.slice(0, 80), expiresAt: this.now() + SESSION_LIFETIME_MS } });
  }

  read(sessionId: string): SiteChatSession | undefined {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: SIGNING_CONTEXT, token: sessionId, now: this.now() });
    const [tenantId, whatsappNumber] = claims?.key.split(':') ?? [];
    return tenantId && whatsappNumber ? { tenantId, whatsappNumber, profileName: claims?.filename ?? '' } : undefined;
  }

  async transcript(session: SiteChatSession): Promise<WidgetMessageView[]> {
    const conversationId = await this.conversationIdOf(session);
    if (!conversationId) return [];
    return toWidgetMessages(await this.dependencies.conversations.messages({ tenantId: session.tenantId, conversationId, limit: TRANSCRIPT_LIMIT }));
  }

  // A tap on a button comes back as its title: it is turned into the same reply the WhatsApp button would send, so the flow reads it as such.
  async post(params: { readonly session: SiteChatSession; readonly text: string }): Promise<{ readonly outcome: string }> {
    const { session } = params;
    const option = await this.optionOfTitle({ session, title: params.text });
    const command: SimulatorCommand = option
      ? { kind: option.kind === 'list' ? 'listReply' : 'buttonReply', from: session.whatsappNumber, reply: { id: option.id, title: option.title } }
      : { kind: 'text', from: session.whatsappNumber, text: params.text };
    await this.deliver({ session, command, profileName: session.profileName });
    return { outcome: (await this.isWithPerson(session)) ? OUTCOME.HUMAN : OUTCOME.BOT };
  }

  // A cheap fingerprint of the conversation for the change stream: last activity and mode.
  async version(session: SiteChatSession): Promise<string> {
    const [row] = await this.dependencies.database.select({ lastActivity: sessions.lastActivity, mode: sessions.mode, humanRequestedAt: sessions.humanRequestedAt }).from(sessions)
      .where(and(eq(sessions.companyId, session.tenantId), eq(sessions.whatsappNumber, session.whatsappNumber)));
    return row ? `${row.lastActivity.getTime()}:${row.mode}:${row.humanRequestedAt?.getTime() ?? 0}` : 'none';
  }

  private async deliver(params: { readonly session: SiteChatSession; readonly command: SimulatorCommand; readonly profileName: string }): Promise<void> {
    const { module, appSecret } = this.dependencies.whatsapp.siteChat;
    const rawBody = JSON.stringify(module.webhook.buildPreviewPayload(params.command, { profileName: params.profileName }));
    const signatureHeader = `${SIGNATURE_PREFIX}${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
    await module.webhook.receive.execute({ companyId: params.session.tenantId, rawBody, signatureHeader });
    await this.dependencies.whatsapp.worker.drain();
  }

  private async optionOfTitle(params: { readonly session: SiteChatSession; readonly title: string }): Promise<{ readonly id: string; readonly title: string; readonly kind: 'button' | 'list' } | undefined> {
    const conversationId = await this.conversationIdOf(params.session);
    if (!conversationId) return undefined;
    const recent = await this.dependencies.conversations.messages({ tenantId: params.session.tenantId, conversationId, limit: 5 });
    const lastBot = [...recent].reverse().find((message: MessagePayloadView) => message.direction === 'outbound');
    const action = lastBot?.payload?.action;
    if (!lastBot?.payload || !action) return undefined;
    const buttons = action.buttons?.map((button) => ({ ...button.reply, kind: 'button' as const })) ?? [];
    const rows = action.sections?.flatMap((section) => section.rows.map((row) => ({ ...row, kind: 'list' as const }))) ?? [];
    const match = [...buttons, ...rows].find((option) => option.title.trim().toLowerCase() === params.title.trim().toLowerCase());
    return match ? { id: match.id, title: match.title, kind: match.kind } : undefined;
  }

  private async isWithPerson(session: SiteChatSession): Promise<boolean> {
    const [row] = await this.dependencies.database.select({ mode: sessions.mode, humanRequestedAt: sessions.humanRequestedAt }).from(sessions)
      .where(and(eq(sessions.companyId, session.tenantId), eq(sessions.whatsappNumber, session.whatsappNumber)));
    return row?.mode === 'human' || Boolean(row?.humanRequestedAt);
  }

  private async conversationIdOf(session: SiteChatSession): Promise<string | undefined> {
    const [row] = await this.dependencies.database.select({ id: sessions.id }).from(sessions)
      .where(and(eq(sessions.companyId, session.tenantId), eq(sessions.whatsappNumber, session.whatsappNumber)));
    return row?.id;
  }
}
