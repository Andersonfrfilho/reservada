// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from './http';
import type {
  AdvanceOrder, OrderStatus, Pagination, ReplySuggestion, Message, Reservation, ReservationDetail,
  ReservationInput, ReservationStatus, AuditEntry, Companion, CompanionInput,
} from './types';

export type ListQuery = Record<string, string | number | undefined>;
export function listReservations(query: ListQuery): Promise<{ data: Reservation[]; pagination: Pagination }> {
  return requestPaged('/reservations', query);
}
export function getReservation(id: string): Promise<ReservationDetail> {
  return request(`/reservations/${id}`);
}
export type ReservationPaymentView = {
  state: string;
  charges: { status: string }[];
  // The creation job while it retries (attempt N of M, next try), and why it failed as a stable code (never the provider's text).
  creation?: { attempts: number; maxAttempts: number; nextAttemptAt: string | null } | null;
  failureReason?: string | null;
  // Where each charge lives in Stripe (ids and the dashboard link of the connection's mode); team only.
  installments?: number | null;
  // What the Pix discount took off the stay's Pix charge (0 when none).
  pixDiscountCents?: number;
  stripe?: { environment: 'test' | 'live' | null; references: { provider?: string; chargeId: string; purpose: string; status: string; paymentId: string | null; dashboardUrl: string | null }[] };
};
export function getReservationPayment(id: string): Promise<ReservationPaymentView> {
  return request(`/reservations/${id}/payment`);
}
export function createReservation(input: ReservationInput & { companions?: CompanionInput[] }): Promise<Reservation> {
  return request('/reservations', { method: 'POST', body: input });
}
export function updateReservation(id: string, input: Partial<ReservationInput>): Promise<Reservation> {
  return request(`/reservations/${id}`, { method: 'PATCH', body: input });
}
export function changeReservationStatus(id: string, params: { status: ReservationStatus; note?: string }): Promise<Reservation> {
  return request(`/reservations/${id}/status`, { method: 'POST', body: params });
}
export function placeReservationHold(id: string, params: { totalCents?: number }): Promise<Reservation> {
  return request(`/reservations/${id}/hold`, { method: 'POST', body: params });
}
export function replaceCompanions(id: string, companions: CompanionInput[]): Promise<Companion[]> {
  return request(`/reservations/${id}/companions`, { method: 'PUT', body: { companions } });
}
export function getReplySuggestion(id: string): Promise<ReplySuggestion> {
  return request(`/reservations/${id}/reply-suggestion`);
}
export function sendReservationReply(id: string, text: string): Promise<Message> {
  return request(`/reservations/${id}/reply`, { method: 'POST', body: { text } });
}

export function listOrders(query: ListQuery): Promise<{ data: AdvanceOrder[]; pagination: Pagination }> {
  return requestPaged('/orders', query);
}
export function changeOrderStatus(id: string, status: OrderStatus): Promise<AdvanceOrder> {
  return request(`/orders/${id}/status`, { method: 'POST', body: { status } });
}
export function confirmOrderPreparation(id: string): Promise<AdvanceOrder> {
  return request(`/orders/${id}/prepare`, { method: 'POST' });
}

export function listAudit(query: ListQuery): Promise<{ data: AuditEntry[]; pagination: Pagination }> {
  return requestPaged('/audit', query);
}

export type BirthdaySuggestions = { suggestions: Record<string, string>; defaults: Record<string, string> };

export function fetchBirthdaySuggestions(): Promise<BirthdaySuggestions> {
  return request('/birthday-suggestions');
}

export function saveBirthdaySuggestions(suggestions: Record<string, string>): Promise<BirthdaySuggestions> {
  return request('/birthday-suggestions', { method: 'PUT', body: { suggestions } });
}

export type ReplyTemplateOption = { readonly name: string; readonly label: string; readonly preview: string };

export function getReplyTemplates(id: string): Promise<ReplyTemplateOption[]> {
  return request(`/reservations/${id}/reply-templates`);
}
export function sendReplyTemplate(id: string, templateName: string): Promise<{ conversationId: string | null }> {
  return request(`/reservations/${id}/reply-template`, { method: 'POST', body: { templateName } });
}
