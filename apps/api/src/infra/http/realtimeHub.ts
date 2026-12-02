// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomBytes } from 'node:crypto';

import type { EventRelay } from '@/infra/realtime/postgresEventRelay';

export const REALTIME_EVENT = {
  CONVERSATION: 'conversation',
  RESERVATION: 'reservation',
  ORDER: 'order',
  PING: 'ping',
} as const;
export type RealtimeEvent = (typeof REALTIME_EVENT)[keyof typeof REALTIME_EVENT];

type Listener = (event: RealtimeEvent, payload: Record<string, string>) => void;

const TICKET_TTL_MS = 60_000;
const RELAY_TOPIC = 'realtime-hub';
const PING_INTERVAL_MS = 25_000;

export type PublishParams = {
  readonly tenantId: string;
  readonly event: RealtimeEvent;
  readonly payload: Record<string, string>;
};

export class RealtimeHub {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly tickets = new Map<string, { tenantId: string; expiresAt: number }>();

  // Plugged by the application: reacts to what the panel is told (e-mail for a status change), after the stream listeners ran.
  onPublish?: (params: PublishParams) => void;

  private relay: EventRelay | undefined;

  publish(params: PublishParams): void {
    this.deliverLocally(params);
    this.onPublish?.(params);
    this.relay?.send(RELAY_TOPIC, params);
  }

  // Events born in another process (the worker runs the bot) reach the streams this process holds; onPublish already ran there.
  attachRelay(relay: EventRelay): void {
    this.relay = relay;
    relay.onMessage(RELAY_TOPIC, (body) => {
      if (isPublishParams(body)) this.deliverLocally(body);
    });
  }

  private deliverLocally(params: PublishParams): void {
    for (const listener of this.listeners.get(params.tenantId) ?? []) listener(params.event, params.payload);
  }

  issueTicket(tenantId: string): string {
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, { tenantId, expiresAt: Date.now() + TICKET_TTL_MS });
    return ticket;
  }

  redeemTicket(ticket: string): string | undefined {
    const entry = this.tickets.get(ticket);
    this.tickets.delete(ticket);
    for (const [key, value] of this.tickets) if (value.expiresAt < Date.now()) this.tickets.delete(key);
    if (!entry || entry.expiresAt < Date.now()) return undefined;
    return entry.tenantId;
  }

  openStream(tenantId: string): Response {
    const encoder = new TextEncoder();
    let cleanup: () => void = () => undefined;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const send: Listener = (event, payload) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
          } catch {
            cleanup();
          }
        };
        const listeners = this.listeners.get(tenantId) ?? new Set<Listener>();
        listeners.add(send);
        this.listeners.set(tenantId, listeners);
        const pingTimer = setInterval(() => send(REALTIME_EVENT.PING, {}), PING_INTERVAL_MS);
        cleanup = () => {
          clearInterval(pingTimer);
          listeners.delete(send);
        };
        send(REALTIME_EVENT.PING, {});
      },
      cancel: () => cleanup(),
    });
    return new Response(stream, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' },
    });
  }
}

function isPublishParams(value: unknown): value is PublishParams {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<PublishParams>;
  return typeof candidate.tenantId === 'string' && typeof candidate.event === 'string' && typeof candidate.payload === 'object' && candidate.payload !== null;
}
