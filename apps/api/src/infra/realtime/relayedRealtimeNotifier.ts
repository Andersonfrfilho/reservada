// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RealtimeNotifierPort } from '@adatechnology/notification-contracts';

import type { EventRelay } from './postgresEventRelay';

const RELAY_TOPIC = 'notification-inbox';

type InboxEvent = { readonly event: string; readonly data: Readonly<Record<string, unknown>> };
type InboxListener = (event: InboxEvent) => void;
type PublishParams = Parameters<RealtimeNotifierPort['publish']>[0];

function keyOf(companyId: string, userId: string): string {
  return `${companyId}:${userId}`;
}

function isPublishParams(value: unknown): value is PublishParams {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<PublishParams>;
  return typeof candidate.companyId === 'string' && typeof candidate.userId === 'string' && typeof candidate.event === 'string';
}

// The bell's stream lives in the api; the delivery that creates the notification may run in the worker.
export function createRelayedRealtimeNotifier(relay: EventRelay): RealtimeNotifierPort {
  const listenersByUser = new Map<string, Set<InboxListener>>();

  function deliverLocally(params: PublishParams): void {
    for (const listener of [...(listenersByUser.get(keyOf(params.companyId, params.userId)) ?? [])]) listener({ event: params.event, data: params.data });
  }

  relay.onMessage(RELAY_TOPIC, (body) => {
    if (isPublishParams(body)) deliverLocally(body);
  });

  return {
    async publish(params) {
      deliverLocally(params);
      relay.send(RELAY_TOPIC, params);
    },
    async subscribe(params) {
      const key = keyOf(params.companyId, params.userId);
      const listeners = listenersByUser.get(key) ?? new Set<InboxListener>();
      listeners.add(params.onEvent);
      listenersByUser.set(key, listeners);
      return {
        close() {
          listeners.delete(params.onEvent);
          if (listeners.size === 0) listenersByUser.delete(key);
        },
      };
    },
  };
}
