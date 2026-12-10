// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Where a conversation came from, in the names the conversations screen of the SDK knows.
export const CHAT_CHANNEL = { WHATSAPP: 'whatsapp', WEBCHAT: 'webchat', PORTAL: 'portal' } as const;
export type ChatChannel = (typeof CHAT_CHANNEL)[keyof typeof CHAT_CHANNEL];

// The robot runs on the WhatsApp module; a site conversation is a contact whose "number" starts with 0 (no real WhatsApp id does),
// so every reply is answered by the preview channel and never reaches Meta. The next three digits tell the channel apart from the staff simulator.
export const SITE_CHAT_NUMBER_PREFIX = { webchat: '0900', portal: '0901' } as const;
export type SiteChatChannel = keyof typeof SITE_CHAT_NUMBER_PREFIX;
export const SITE_CHAT_NUMBER_DIGITS = 10;

export function chatChannelOf(whatsappNumber: string): ChatChannel {
  if (whatsappNumber.startsWith(SITE_CHAT_NUMBER_PREFIX.webchat)) return CHAT_CHANNEL.WEBCHAT;
  if (whatsappNumber.startsWith(SITE_CHAT_NUMBER_PREFIX.portal)) return CHAT_CHANNEL.PORTAL;
  return CHAT_CHANNEL.WHATSAPP;
}

export function isSiteChatNumber(whatsappNumber: string): boolean {
  return chatChannelOf(whatsappNumber) !== CHAT_CHANNEL.WHATSAPP;
}
