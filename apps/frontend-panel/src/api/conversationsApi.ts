// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PreviewInboundCommand } from '@adatechnology/meta-whatsapp-contracts/testing';

import { request } from './http';

export function createRealtimeTicket(): Promise<{ ticket: string }> {
  return request('/realtime/tickets', { method: 'POST' });
}

export type SimulatorInboundBody = { readonly command: PreviewInboundCommand; readonly profileName?: string };
export function sendSimulatorInbound(body: SimulatorInboundBody): Promise<void> {
  return request('/simulator/inbound', { method: 'POST', body });
}
