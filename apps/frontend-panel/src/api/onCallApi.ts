// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type OnCallContact = { isEnabled: boolean; phone: string; label: string };

export function getOnCallContact(): Promise<OnCallContact> { return request('/bot/on-call'); }
export function saveOnCallContact(input: OnCallContact): Promise<OnCallContact> { return request('/bot/on-call', { method: 'PUT', body: input }); }
