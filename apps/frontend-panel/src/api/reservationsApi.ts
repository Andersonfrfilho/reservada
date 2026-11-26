// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from './http';
import type {
  AdvanceOrder, OrderStatus, Pagination, ReplySuggestion, Message, Reservation, ReservationDetail,
  ReservationInput, ReservationStatus, AuditEntry,
} from './types';

export type ReservationFilters = { status?: string; channel?: string; search?: string; from?: string; to?: string; page?: number };
export function listReservations(filters: ReservationFilters): Promise<{ data: Reservation[]; pagination: Pagination }> {
  return requestPaged('/reservations', { ...filters, perPage: 20 });
}
export function getReservation(id: string): Promise<ReservationDetail> {
  return request(`/reservations/${id}`);
}
export function createReservation(input: ReservationInput): Promise<Reservation> {
  return request('/reservations', { method: 'POST', body: input });
}
export function updateReservation(id: string, input: Partial<ReservationInput>): Promise<Reservation> {
  return request(`/reservations/${id}`, { method: 'PATCH', body: input });
}
export function changeReservationStatus(id: string, params: { status: ReservationStatus; note?: string }): Promise<Reservation> {
  return request(`/reservations/${id}/status`, { method: 'POST', body: params });
}
export function getReplySuggestion(id: string): Promise<ReplySuggestion> {
  return request(`/reservations/${id}/reply-suggestion`);
}
export function sendReservationReply(id: string, text: string): Promise<Message> {
  return request(`/reservations/${id}/reply`, { method: 'POST', body: { text } });
}

export function listOrders(params: { status?: string; search?: string; from?: string; to?: string }): Promise<AdvanceOrder[]> {
  return request('/orders', { query: params });
}
export function changeOrderStatus(id: string, status: OrderStatus): Promise<AdvanceOrder> {
  return request(`/orders/${id}/status`, { method: 'POST', body: { status } });
}

export function listAudit(period: { from?: string; to?: string }, page: number): Promise<{ data: AuditEntry[]; pagination: Pagination }> {
  return requestPaged('/audit', { ...period, page });
}
