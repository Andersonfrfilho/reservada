// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundInteractivePayload, buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';

import { environment } from '@/config/environment';

import type { SentMessage, TestContext } from './testApplication';

export type BotChat = {
  readonly phone: string;
  readonly text: (text: string) => Promise<SentMessage[]>;
  readonly tap: (id: string, kind?: 'button' | 'list') => Promise<SentMessage[]>;
};

let messageCounter = 0;
let phoneCounter = 0;

// A chat with a fresh fictitious number against the test application; sends go through the signed webhook and the real provider.
export function createChatOpener(params: { readonly getContext: () => TestContext; readonly phonePrefix: string }): () => BotChat {
  async function deliver(payload: unknown): Promise<void> {
    const message = (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]?.changes[0]?.value.messages[0];
    messageCounter += 1;
    if (message) message.id = `wamid.harness-${params.phonePrefix}-${messageCounter}`;
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
    const context = params.getContext();
    await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
    await context.application.whatsapp.worker.drain();
  }
  return () => {
    phoneCounter += 1;
    const phone = `${params.phonePrefix}${String(phoneCounter).padStart(4, '0')}`;
    const envelope = { from: phone, profileName: 'Maria Silva', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' };
    async function capture(payload: unknown): Promise<SentMessage[]> {
      const context = params.getContext();
      const before = context.sent.length;
      await deliver(payload);
      return context.sent.slice(before).filter((message) => message.to === phone && message.kind !== 'sticker');
    }
    return {
      phone,
      text: (text) => capture(buildInboundTextPayload({ ...envelope, text })),
      tap: (id, kind = 'button') => capture(buildInboundInteractivePayload(kind === 'button' ? { ...envelope, buttonReply: { id, title: id } } : { ...envelope, listReply: { id, title: id } })),
    };
  };
}

export const bodiesOf = (messages: readonly SentMessage[]): string => messages.map((message) => message.body).join('\n');
export const optionIdsOf = (message: SentMessage | undefined): string[] => (message?.options ?? []).map((option) => option.id);

// Lodging request with the package left undecided: the next question is the arrival date (the "Hospedagem" menu now lists packages first).
export async function reachArrivalQuestion(chat: BotChat): Promise<SentMessage[]> {
  await chat.tap('reservation_request', 'list');
  await chat.tap('lodging');
  return chat.tap('none', 'list');
}
