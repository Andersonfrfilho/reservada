// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ConversationEventSource, SSEProvider } from '@adatechnology/conversations-ui';

import { createRealtimeTicket } from '@/api/conversationsApi';

type Listener = (event: MessageEvent) => void;
type Subscription = { readonly key: string | undefined; readonly listeners: Set<Listener> };
type ConversationEvent = { readonly conversationId?: string; readonly whatsappNumber?: string };

const RECONNECT_DELAY_MS = 4000;
const SDK_EVENT = 'message';
const subscriptions = new Set<Subscription>();
let source: EventSource | undefined;
let isConnecting = false;
let reconnectTimer: number | undefined;

function dispatch(raw: MessageEvent<string>): void {
  const payload = JSON.parse(raw.data) as ConversationEvent;
  const event = new MessageEvent(SDK_EVENT, { data: raw.data });
  for (const subscription of subscriptions) {
    // A conversation stream is keyed by the session id (inbox) or by the test number (simulator).
    if (subscription.key && subscription.key !== payload.conversationId && subscription.key !== payload.whatsappNumber) continue;
    for (const listener of subscription.listeners) listener(event);
  }
}

async function connect(): Promise<void> {
  if (source || isConnecting || subscriptions.size === 0) return;
  isConnecting = true;
  try {
    const { ticket } = await createRealtimeTicket();
    source = new EventSource(`/v1/realtime/stream?ticket=${encodeURIComponent(ticket)}`);
    source.addEventListener('conversation', (event) => dispatch(event as MessageEvent<string>));
    source.onerror = () => {
      source?.close();
      source = undefined;
      reconnectTimer = window.setTimeout(() => void connect(), RECONNECT_DELAY_MS);
    };
  } catch {
    reconnectTimer = window.setTimeout(() => void connect(), RECONNECT_DELAY_MS);
  } finally {
    isConnecting = false;
  }
}

function disconnectIfIdle(): void {
  if (subscriptions.size > 0) return;
  window.clearTimeout(reconnectTimer);
  source?.close();
  source = undefined;
}

function openStream(key: string | undefined): ConversationEventSource {
  const subscription: Subscription = { key, listeners: new Set() };
  subscriptions.add(subscription);
  void connect();
  return {
    addEventListener: (_type, listener) => subscription.listeners.add(listener),
    removeEventListener: (_type, listener) => subscription.listeners.delete(listener),
    close: () => {
      subscriptions.delete(subscription);
      disconnectIfIdle();
    },
  };
}

export const conversationsRealtime: SSEProvider = {
  connectGlobalStream: () => openStream(undefined),
  connectConversationStream: (conversationId) => openStream(conversationId),
};
