// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import type { Application } from '@/app';
import type { MessagePayloadView } from '@/modules/whatsapp/conversationViews';

import type { DemoPerson } from './demoPeople';
import { toPreviewNumber } from './demoPeople';

type PreviewCommand = Parameters<Application['whatsapp']['module']['webhook']['buildPreviewPayload']>[0];
type ChatOption = { readonly id: string; readonly title: string };

const SIGNATURE_PREFIX = 'sha256=';

export class DemoScriptError extends Error {}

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
    const last = await this.lastBotMessage();
    const found = this.optionsOf(last).find((option) => (typeof match === 'string' ? option.id === match : match.test(option.title) || match.test(option.id)));
    if (!found || !last) throw new DemoScriptError(`option ${String(match)} not offered`);
    const reply = { id: found.id, title: found.title };
    await this.deliver(last.payload?.type === 'button' ? { kind: 'buttonReply', from: this.phone, reply } : { kind: 'listReply', from: this.phone, reply });
  }

  async offers(optionId: string): Promise<boolean> {
    return this.optionsOf(await this.lastBotMessage()).some((option) => option.id === optionId);
  }

  async pickFirst(): Promise<void> {
    const first = this.optionsOf(await this.lastBotMessage())[0];
    if (!first) throw new DemoScriptError('no option to pick');
    await this.pick(first.id);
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

  private async lastBotMessage(): Promise<MessagePayloadView | undefined> {
    return (await this.messages()).filter((message) => message.direction === 'outbound' && message.sender === 'bot').at(-1);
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
