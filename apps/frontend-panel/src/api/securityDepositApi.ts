// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type SecurityDepositChannel = 'site' | 'whatsapp' | 'guest_area';

// `GET /reservations/:id/security-deposit`: what the reservation owes and the proof that the guest accepted the term.
export type SecurityDepositView = {
  isRequired: boolean;
  amountCents: number;
  charge: { id: string; status: string; amountCents: number; refundedCents: number } | null;
  acceptance: {
    acceptedAt: string;
    channel: SecurityDepositChannel;
    termVersion: string;
    termSha256: string;
    ip: string | null;
    userAgent: string | null;
    isGuestAccount: boolean;
    termUrl: string;
  } | null;
};

export function getSecurityDeposit(reservationId: string): Promise<SecurityDepositView> {
  return request(`/reservations/${reservationId}/security-deposit`);
}

// A 5-minute signed link to the printable dossier (the owner saves it as PDF for the Stripe dispute answer).
export async function getDisputeEvidenceLink(reservationId: string): Promise<string> {
  return (await request<{ url: string }>(`/reservations/${reservationId}/dispute-evidence/link`, { method: 'POST' })).url;
}

export function retainSecurityDeposit(params: { chargeId: string; reason: string }): Promise<unknown> {
  return request(`/payments/charges/${params.chargeId}/retention`, { method: 'POST', body: { reason: params.reason } });
}
