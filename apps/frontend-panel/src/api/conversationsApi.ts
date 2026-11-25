// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';
import type { ConversationDetail, ConversationMode, ConversationSummary, Message, SimulatorResult } from './types';

export function listConversations(params: { mode?: ConversationMode; search?: string }): Promise<ConversationSummary[]> {
  return request('/conversations', { query: params });
}
export function getConversation(id: string): Promise<ConversationDetail> {
  return request(`/conversations/${id}`);
}
export function listMessages(id: string): Promise<Message[]> {
  return request(`/conversations/${id}/messages`, { query: { limit: 200 } });
}
export function takeOverConversation(id: string): Promise<ConversationDetail> {
  return request(`/conversations/${id}/takeover`, { method: 'POST' });
}
export function releaseConversation(id: string): Promise<ConversationDetail> {
  return request(`/conversations/${id}/release`, { method: 'POST' });
}
export function sendConversationMessage(id: string, text: string): Promise<Message> {
  return request(`/conversations/${id}/messages`, { method: 'POST', body: { text } });
}
export function markConversationRead(id: string): Promise<void> {
  return request(`/conversations/${id}/read`, { method: 'POST' });
}
export function createRealtimeTicket(): Promise<{ ticket: string }> {
  return request('/realtime/tickets', { method: 'POST' });
}

export type SimulatorSendParams = { phone: string; name: string; text?: string; replyId?: string; replyTitle?: string };
export function sendSimulatorMessage(params: SimulatorSendParams): Promise<SimulatorResult> {
  return request('/simulator/messages', { method: 'POST', body: params });
}
export function getSimulatorConversation(phone: string): Promise<SimulatorResult | null> {
  return request('/simulator/conversations', { query: { phone } });
}
export function resetSimulatorConversation(phone: string): Promise<void> {
  return request('/simulator/conversations', { method: 'DELETE', query: { phone } });
}
