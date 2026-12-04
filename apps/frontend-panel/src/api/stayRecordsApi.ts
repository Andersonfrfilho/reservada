// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type StayRecordKind = 'check_in' | 'check_out';
export type StayRecord = { kind: StayRecordKind; recordedAt: string; recordedBy: string | null; isDocumentChecked: boolean; note: string };

export function getStayRecords(reservationId: string): Promise<StayRecord[]> {
  return request(`/reservations/${reservationId}/stay-records`);
}

export function recordStay(params: { reservationId: string; kind: StayRecordKind; isDocumentChecked: boolean; note: string }): Promise<StayRecord[]> {
  return request(`/reservations/${params.reservationId}/stay-records`, { method: 'POST', body: { kind: params.kind, isDocumentChecked: params.isDocumentChecked, note: params.note } });
}
