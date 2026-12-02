// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type FlowTimeout = { minutes: number; sendsClosingMessage: boolean };

export function getFlowTimeout(): Promise<FlowTimeout> { return request('/bot/flow-timeout'); }
export function saveFlowTimeout(input: FlowTimeout): Promise<FlowTimeout> { return request('/bot/flow-timeout', { method: 'PUT', body: input }); }
