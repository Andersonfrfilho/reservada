// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef } from 'react';

import { createRealtimeTicket } from '@/api/conversationsApi';

export type RealtimeEventName = 'conversation' | 'reservation' | 'order';
type RealtimeHandler = (eventName: RealtimeEventName, payload: { conversationId?: string; id?: string }) => void;

const RECONNECT_DELAY_MS = 4000;
const EVENT_NAMES: RealtimeEventName[] = ['conversation', 'reservation', 'order'];

export function useRealtime(onEvent: RealtimeHandler): void {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    let isActive = true;
    let source: EventSource | undefined;
    let reconnectTimer: number | undefined;

    function scheduleReconnect(): void {
      if (isActive) reconnectTimer = window.setTimeout(() => void connect(), RECONNECT_DELAY_MS);
    }

    async function connect(): Promise<void> {
      try {
        const { ticket } = await createRealtimeTicket();
        if (!isActive) return;
        source = new EventSource(`/v1/realtime/stream?ticket=${encodeURIComponent(ticket)}`);
        for (const eventName of EVENT_NAMES) {
          source.addEventListener(eventName, (event) => {
            const payload = JSON.parse((event as MessageEvent<string>).data) as { conversationId?: string; id?: string };
            handlerRef.current(eventName, payload);
          });
        }
        source.onerror = () => {
          source?.close();
          scheduleReconnect();
        };
      } catch {
        scheduleReconnect();
      }
    }

    void connect();
    return () => {
      isActive = false;
      source?.close();
      window.clearTimeout(reconnectTimer);
    };
  }, []);
}
