// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MessagePayloadView } from '@/modules/whatsapp/conversationViews';

// The row the SDK web-chat widget reads (`toTranscript`): text, the options of the bot's last message as `payload.rows`, and the time.
export type WidgetMessageView = {
  readonly id: string;
  readonly direction: 'inbound' | 'outbound';
  readonly sender: string;
  readonly type: 'text';
  readonly content: string;
  readonly payload: { readonly rows: readonly { readonly id: string; readonly title: string }[] };
  readonly createdAt: string;
};

const MAPS_URL = 'https://www.google.com/maps/search/?api=1&query=';
// The welcome sticker and other files the robot sends are WhatsApp things; the site shows only words.
const SKIPPED_TYPES: ReadonlySet<string> = new Set(['sticker', 'image', 'video', 'audio', 'document']);

// WhatsApp shows ```text``` as a monospace block (the reservation code, to copy); the site widget knows only *bold* and _italic_, so the
// backticks would show as they are: the block becomes bold there.
export function forWidget(text: string): string {
  return text.replace(/```\s*([^`]+?)\s*```/g, '*$1*');
}

function contentOf(message: MessagePayloadView): string {
  const payload = message.payload;
  if (payload?.type === 'cta_url' && payload.action.parameters) return `${payload.body.text}\n${payload.action.parameters.display_text}: ${payload.action.parameters.url}`;
  if (payload) return payload.body.text;
  if (message.location) {
    const label = [message.location.name, message.location.address].filter(Boolean).join(' · ');
    return `${label ? `📍 ${label}\n` : '📍 '}${MAPS_URL}${message.location.latitude},${message.location.longitude}`;
  }
  return message.content ?? '';
}

function optionsOf(message: MessagePayloadView): { id: string; title: string }[] {
  const action = message.payload?.action;
  if (!action) return [];
  const buttons = action.buttons?.map((button) => ({ id: button.reply.id, title: button.reply.title })) ?? [];
  const rows = action.sections?.flatMap((section) => section.rows.map((row) => ({ id: row.id, title: row.title }))) ?? [];
  return [...buttons, ...rows];
}

export function toWidgetMessages(messages: readonly MessagePayloadView[]): WidgetMessageView[] {
  return messages
    .filter((message) => message.direction === 'inbound' || !SKIPPED_TYPES.has(message.type))
    .map((message) => ({
      id: message.id, direction: message.direction, sender: message.sender, type: 'text' as const,
      content: SKIPPED_TYPES.has(message.type) ? '📎' : forWidget(contentOf(message)), payload: { rows: optionsOf(message) }, createdAt: message.timestamp,
    }))
    .filter((message) => message.content !== '');
}
