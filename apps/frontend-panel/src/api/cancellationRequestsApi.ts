// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type CancellationStatus = 'requested' | 'approved' | 'declined';

export type CancellationRequest = {
  id: string; status: CancellationStatus; reservationId: string; guestAccountId: string | null; reservationCode: string; guestName: string; packageName: string | null; checkIn: string; checkOut: string | null;
  daysBeforeCheckIn: number; paidCents: number; suggestedPercent: number; suggestedRefundCents: number; approvedRefundCents: number | null; guestReason: string | null; decisionNote: string | null;
  createdAt: string; decidedAt: string | null;
};

export function listCancellationRequests(): Promise<CancellationRequest[]> { return request('/cancellation-requests'); }

export function decideCancellation(id: string, body: { decision: 'approve' | 'decline'; approvedRefundCents?: number; note: string }): Promise<CancellationRequest> {
  return request(`/cancellation-requests/${id}/decision`, { method: 'POST', body });
}

export function releaseCancelBlock(guestAccountId: string): Promise<{ released: boolean }> {
  return request('/cancellation-requests/release-block', { method: 'POST', body: { guestAccountId } });
}
