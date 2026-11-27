// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import type { Application } from '@/app';
import type { MessagePayloadView } from '@/modules/whatsapp/conversationViews';

import type { DemoPerson } from './demoPeople';
import { toPreviewNumber } from './demoPeople';

type PreviewCommand = Parameters<Application['whatsapp']['module']['webhook']['buildPreviewPayload']>[0];
type ChatOption = { readonly id: string; readonly title: string };

const SIGNATURE_PREFIX = 'sha256=';
const RECENT_BOT_MESSAGES = 3;

export class DemoScriptError extends Error {
  // Shown by describeError, so a failed scenario says which option was missing (option ids carry no personal data).
  constructor(readonly code: string) {
    super(code);
    this.name = 'DemoScriptError';
  }
}

export type DemoChatParams = { readonly application: Application; readonly tenantId: string; readonly person: DemoPerson };

// One caller on the test WhatsApp line: every message goes through the signed inbound path the simulator uses, and the real bot answers.
export class DemoChat {
  readonly phone: string;

  constructor(private readonly params: DemoChatParams) {
    this.phone = toPreviewNumber(params.person);
  }

  async say(text: string): Promise<void> {
    await this.deliver({ kind: 'text', from: this.phone, text });
  }

  async pick(match: string | RegExp): Promise<void> {
    const isMatch = (option: ChatOption): boolean => (typeof match === 'string' ? option.id === match : match.test(option.title) || match.test(option.id));
    const found = await this.findOffer(isMatch);
    if (!found) throw new DemoScriptError(`option-not-offered:${String(match)}`);
    await this.deliver(found.message.payload?.type === 'button' ? { kind: 'buttonReply', from: this.phone, reply: found.option } : { kind: 'listReply', from: this.phone, reply: found.option });
  }

  async offers(optionId: string): Promise<boolean> {
    return (await this.findOffer((option) => option.id === optionId)) !== undefined;
  }

  async pickFirst(): Promise<void> {
    const first = await this.findOffer(() => true);
    if (!first) throw new DemoScriptError('option-not-offered:first');
    await this.pick(first.option.id);
  }

  async sendFile(file: { readonly mediaType: 'image' | 'document'; readonly buffer: Buffer; readonly mimeType: string; readonly filename: string; readonly caption?: string }): Promise<void> {
    const { module } = this.params.application.whatsapp;
    if (!module.previewMedia) throw new DemoScriptError('preview media is off');
    const stored = await module.previewMedia.execute({ companyId: this.params.tenantId, buffer: file.buffer, mimeType: file.mimeType, filename: file.filename });
    await this.deliver({
      kind: 'media', from: this.phone, mediaType: file.mediaType, mediaId: stored.mediaId, mimeType: file.mimeType, filename: file.filename,
      ...(file.caption ? { caption: file.caption } : {}),
    });
  }

  async sessionId(): Promise<string> {
    const session = await this.params.application.services.conversationsService.sessionForPhone({ tenantId: this.params.tenantId, phone: this.phone });
    if (!session) throw new DemoScriptError('conversation was not created');
    return session.id;
  }

  async messages(): Promise<MessagePayloadView[]> {
    const { conversationsService } = this.params.application.services;
    const session = await conversationsService.sessionForPhone({ tenantId: this.params.tenantId, phone: this.phone });
    return session ? conversationsService.messages({ tenantId: this.params.tenantId, conversationId: session.id, limit: 200 }) : [];
  }

  // Messages sent in the same millisecond have no reliable order, so the answer's options are looked for in the bot's last few messages.
  private async findOffer(isMatch: (option: ChatOption) => boolean): Promise<{ readonly message: MessagePayloadView; readonly option: ChatOption } | undefined> {
    const recent = (await this.messages()).filter((message) => message.direction === 'outbound' && message.sender === 'bot').slice(-RECENT_BOT_MESSAGES).reverse();
    for (const message of recent) {
      const option = this.optionsOf(message).find(isMatch);
      if (option) return { message, option: { id: option.id, title: option.title } };
    }
    return undefined;
  }

  private optionsOf(message: MessagePayloadView | undefined): ChatOption[] {
    const action = message?.payload?.action;
    if (!action) return [];
    return [...(action.buttons ?? []).map((button) => button.reply), ...(action.sections ?? []).flatMap((section) => section.rows)];
  }

  private async deliver(command: PreviewCommand): Promise<void> {
    const { whatsapp } = this.params.application;
    const payload = whatsapp.module.webhook.buildPreviewPayload(command, { profileName: this.params.person.name });
    const rawBody = JSON.stringify(payload);
    const signatureHeader = `${SIGNATURE_PREFIX}${createHmac('sha256', whatsapp.appSecret).update(rawBody).digest('hex')}`;
    await whatsapp.module.webhook.receive.execute({ companyId: this.params.tenantId, rawBody, signatureHeader });
    await whatsapp.worker.drain();
  }
}
