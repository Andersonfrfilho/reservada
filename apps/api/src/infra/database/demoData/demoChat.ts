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
const MAXIMUM_PAGES = 8;
const MAXIMUM_REPORTED_IDS = 12;
const MORE_OPTION_ID = '__more__';
const PAGINATION_OPTION_IDS: readonly string[] = [MORE_OPTION_ID, '__previous__'];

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

  // Follows "Ver mais" pages until the option shows up, so a long list (many packages, a long menu) is no obstacle.
  async pick(match: string | RegExp): Promise<void> {
    const isMatch = (option: ChatOption): boolean => (typeof match === 'string' ? option.id === match : match.test(option.title) || match.test(option.id));
    for (let page = 0; page < MAXIMUM_PAGES; page += 1) {
      const found = await this.findOffer(isMatch);
      if (found) return this.reply(found);
      const more = await this.findOffer((option) => option.id === MORE_OPTION_ID);
      if (!more) break;
      await this.reply(more);
    }
    throw new DemoScriptError(`option-not-offered:${String(match)}:offered=${(await this.offeredIds()).join(',')}`);
  }

  async offers(optionId: string): Promise<boolean> {
    return (await this.findOffer((option) => option.id === optionId)) !== undefined;
  }

  async pickFirst(): Promise<void> {
    const first = await this.findOffer((option) => !PAGINATION_OPTION_IDS.includes(option.id));
    if (!first) throw new DemoScriptError(`option-not-offered:first:offered=${(await this.offeredIds()).join(',')}`);
    await this.reply(first);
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

  // What the bot said in answer to the last thing the caller sent (same-millisecond messages have no reliable order, so only the turn is trusted).
  private async currentTurn(): Promise<MessagePayloadView[]> {
    const all = await this.messages();
    const lastInbound = all.map((message) => message.direction).lastIndexOf('inbound');
    const answered = all.slice(lastInbound + 1).filter((message) => message.direction === 'outbound' && message.sender === 'bot');
    return answered.length > 0 ? answered : all.filter((message) => message.direction === 'outbound' && message.sender === 'bot').slice(-RECENT_BOT_MESSAGES);
  }

  private async findOffer(isMatch: (option: ChatOption) => boolean): Promise<{ readonly message: MessagePayloadView; readonly option: ChatOption } | undefined> {
    for (const message of (await this.currentTurn()).reverse()) {
      const option = this.optionsOf(message).find(isMatch);
      if (option) return { message, option: { id: option.id, title: option.title } };
    }
    return undefined;
  }

  private async offeredIds(): Promise<string[]> {
    return (await this.currentTurn()).flatMap((message) => this.optionsOf(message).map((option) => option.id)).slice(0, MAXIMUM_REPORTED_IDS);
  }

  private async reply(found: { readonly message: MessagePayloadView; readonly option: ChatOption }): Promise<void> {
    const kind = found.message.payload?.type === 'button' ? 'buttonReply' : 'listReply';
    await this.deliver({ kind, from: this.phone, reply: found.option });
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
