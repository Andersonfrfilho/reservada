// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request, requestPaged } from '@/api/http';

export type RecordTabName = 'reservations' | 'orders' | 'conversations' | 'documents';

export type CustomerSummary = {
  readonly stays: number;
  readonly reservations: number;
  readonly orders: number;
  readonly estimatedCents: number;
  readonly withoutPrice: number;
  readonly firstContactAt: string | null;
  readonly lastContactAt: string | null;
  readonly email: string | null;
  readonly maskedCpf: string | null;
  readonly tags: string[];
  readonly notes: string;
};

export type RecordReservation = {
  readonly id: string; readonly code: string; readonly kind: 'lodging' | 'event' | 'restaurant'; readonly requestType: string; readonly packageName: string | null;
  readonly checkIn: string; readonly checkOut: string | null; readonly guests: number; readonly status: string; readonly estimatedCents: number | null;
  readonly companyTradeName: string | null;
};
export type RecordOrder = {
  readonly id: string; readonly code: string; readonly scheduledFor: string; readonly scheduledTime: string; readonly channel: string; readonly status: string;
  readonly totalCents: number; readonly itemsSummary: string;
};
export type RecordConversation = { readonly id: string; readonly mode: 'bot' | 'human'; readonly lastActivity: string };
export type RecordDocument = { readonly id: string; readonly conversationId: string; readonly filename: string; readonly mimeType: string; readonly sizeBytes: number; readonly source: string; readonly linkedAt: string };

const customerPath = (customerId: string): string => `/clients/customers/${encodeURIComponent(customerId)}`;

export function fetchSummary(customerId: string): Promise<CustomerSummary> {
  return request<CustomerSummary>(`${customerPath(customerId)}/summary`);
}

export function fetchRecordPage<TRow>(params: { readonly customerId: string; readonly tab: RecordTabName; readonly query: Record<string, string | number | undefined> }) {
  return requestPaged<TRow>(`${customerPath(params.customerId)}/${params.tab}`, params.query);
}

export function saveAnnotations(params: { readonly customerId: string; readonly tags: readonly string[]; readonly notes: string }): Promise<{ tags: string[]; notes: string }> {
  return request(`${customerPath(params.customerId)}/annotations`, { method: 'PUT', body: { tags: params.tags, notes: params.notes } });
}

export async function openDocument(params: { readonly uploadId: string; readonly disposition: 'inline' | 'attachment' }): Promise<void> {
  const { url } = await request<{ url: string }>('/whatsapp/documents/url', { query: params });
  window.open(url, '_blank', 'noopener');
}
