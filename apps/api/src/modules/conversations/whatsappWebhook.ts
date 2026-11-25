// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import type { InboundInput } from '@/modules/bot/engine/engine.types';

const SIGNATURE_PREFIX = 'sha256=';
const UNSUPPORTED_DISPLAY_TEXT = '[mensagem sem texto]';

export function verifyWebhookSignature(params: {
  readonly rawBody: string;
  readonly signatureHeader: string | null;
  readonly appSecret: string;
}): boolean {
  if (!params.signatureHeader?.startsWith(SIGNATURE_PREFIX)) return false;
  const received = Buffer.from(params.signatureHeader.slice(SIGNATURE_PREFIX.length), 'hex');
  const expected = createHmac('sha256', params.appSecret).update(params.rawBody, 'utf8').digest();
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export function verifyChallengeToken(params: { readonly expected: string; readonly received: string | null }): boolean {
  if (!params.received) return false;
  const expectedDigest = createHmac('sha256', 'challenge').update(params.expected).digest();
  const receivedDigest = createHmac('sha256', 'challenge').update(params.received).digest();
  return timingSafeEqual(expectedDigest, receivedDigest);
}

const messageSchema = z.object({
  id: z.string().min(1),
  from: z.string().regex(/^\d{8,15}$/),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  button: z.object({ text: z.string(), payload: z.string().optional() }).optional(),
  interactive: z.object({
    type: z.string(),
    button_reply: z.object({ id: z.string(), title: z.string() }).optional(),
    list_reply: z.object({ id: z.string(), title: z.string() }).optional(),
  }).optional(),
});

const webhookSchema = z.object({
  entry: z.array(z.object({
    changes: z.array(z.object({
      value: z.object({
        metadata: z.object({ phone_number_id: z.string() }).optional(),
        contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).optional() })).optional(),
        messages: z.array(z.unknown()).optional(),
        statuses: z.array(z.object({ id: z.string(), status: z.string() })).optional(),
      }),
    })).default([]),
  })).default([]),
});

export type ParsedInbound = {
  readonly waMessageId: string;
  readonly phone: string;
  readonly profileName: string | undefined;
  readonly input: InboundInput;
  readonly displayText: string;
};

export type ParsedStatus = { readonly waMessageId: string; readonly status: string };

export function parseWebhookPayload(params: { readonly payload: unknown; readonly phoneNumberId: string | undefined }): { inbound: ParsedInbound[]; statuses: ParsedStatus[] } {
  const parsed = webhookSchema.safeParse(params.payload);
  if (!parsed.success) return { inbound: [], statuses: [] };
  const inbound: ParsedInbound[] = [];
  const statuses: ParsedStatus[] = [];
  for (const change of parsed.data.entry.flatMap((entry) => entry.changes)) {
    const receivingNumber = change.value.metadata?.phone_number_id;
    if (params.phoneNumberId && receivingNumber && receivingNumber !== params.phoneNumberId) continue;
    const names = new Map((change.value.contacts ?? []).map((contact) => [contact.wa_id, contact.profile?.name]));
    for (const raw of change.value.messages ?? []) {
      const message = messageSchema.safeParse(raw);
      if (message.success) inbound.push(toInbound({ message: message.data, profileName: names.get(message.data.from) }));
    }
    for (const status of change.value.statuses ?? []) statuses.push({ waMessageId: status.id, status: status.status });
  }
  return { inbound, statuses };
}

function toInbound(params: { readonly message: z.infer<typeof messageSchema>; readonly profileName: string | undefined }): ParsedInbound {
  const { message } = params;
  const base = { waMessageId: message.id, phone: message.from, profileName: params.profileName };
  const reply = message.interactive?.button_reply ?? message.interactive?.list_reply;
  if (reply) return { ...base, input: { kind: 'reply', replyId: reply.id, title: reply.title }, displayText: reply.title };
  if (message.type === 'button' && message.button) {
    return { ...base, input: { kind: 'text', text: message.button.text }, displayText: message.button.text };
  }
  if (message.type === 'text' && message.text) return { ...base, input: { kind: 'text', text: message.text.body }, displayText: message.text.body };
  return { ...base, input: { kind: 'unsupported' }, displayText: UNSUPPORTED_DISPLAY_TEXT };
}
