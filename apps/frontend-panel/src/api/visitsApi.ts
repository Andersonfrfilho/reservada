// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type VisitStatus = 'pending' | 'confirmed' | 'declined';
export type VisitOccasion = 'wedding' | 'birthday' | 'party' | 'corporate' | 'other';

export type VisitRequest = {
  id: string; code: string; guestName: string; guestPhone: string; guestPhoneFormatted: string; eventDate: string; guests: number; occasionKind: VisitOccasion; occasionNote: string | null;
  visitDate: string | null; visitTime: string | null; message: string; status: VisitStatus; statusNote: string; createdAt: string;
};

export function listVisits(): Promise<VisitRequest[]> { return request('/visits'); }

export function changeVisitStatus(id: string, status: 'confirmed' | 'declined'): Promise<VisitRequest> {
  return request(`/visits/${id}/status`, { method: 'PATCH', body: { status, statusNote: '' } });
}
