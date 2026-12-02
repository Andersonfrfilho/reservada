// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type postgres from 'postgres';

import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

const CHANNEL = 'reservada_events';
// Postgres refuses NOTIFY payloads from 8000 bytes; events carry ids only, so anything bigger is a bug, not data to split.
const MAXIMUM_PAYLOAD_BYTES = 7_500;
const logger = createLogger('event-relay');

type RelayEnvelope = { readonly origin: string; readonly topic: string; readonly body: unknown };
type RelayHandler = (body: unknown) => void;

// Live events between processes (api, worker): the panel's stream is held by the api, the bot runs in the worker.
export interface EventRelay {
  send(topic: string, body: unknown): void;
  onMessage(topic: string, handler: RelayHandler): void;
}

function parseEnvelope(payload: string): RelayEnvelope | undefined {
  try {
    const value = JSON.parse(payload) as Partial<RelayEnvelope>;
    return typeof value.origin === 'string' && typeof value.topic === 'string' ? (value as RelayEnvelope) : undefined;
  } catch {
    return undefined;
  }
}

export function createPostgresEventRelay(params: { readonly sql: postgres.Sql }): EventRelay {
  const origin = randomUUID();
  const handlers = new Map<string, Set<RelayHandler>>();
  let listening: Promise<unknown> | undefined;

  function dispatch(payload: string): void {
    const envelope = parseEnvelope(payload);
    // Own events were already delivered in this process before being sent.
    if (!envelope || envelope.origin === origin) return;
    for (const handler of handlers.get(envelope.topic) ?? []) handler(envelope.body);
  }

  function ensureListening(): void {
    listening ??= params.sql.listen(CHANNEL, dispatch).catch((error: unknown) => {
      listening = undefined;
      logger.error('relay listen failed', { error: describeError(error) });
    });
  }

  return {
    send(topic, body) {
      const payload = JSON.stringify({ origin, topic, body });
      if (Buffer.byteLength(payload) > MAXIMUM_PAYLOAD_BYTES) {
        logger.error('relay event too large, not sent', { topic });
        return;
      }
      params.sql.notify(CHANNEL, payload).catch((error: unknown) => logger.error('relay send failed', { topic, error: describeError(error) }));
    },
    onMessage(topic, handler) {
      const set = handlers.get(topic) ?? new Set<RelayHandler>();
      set.add(handler);
      handlers.set(topic, set);
      ensureListening();
    },
  };
}
