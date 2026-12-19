// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestPaymentOutcome } from '@/modules/payments/reservationCharge.constant';
import { RESERVATION_STATUS_DESCRIPTION, RESERVATION_STATUS_LABEL, type ReservationRow, type ReservationStatus } from '@/modules/reservations/reservation.types';

export type GuestReservationView = {
  readonly code: string;
  readonly kind: string;
  readonly packageId: string | null;
  readonly packageName: string | null;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly guests: number;
  readonly adults: number;
  readonly children: number;
  readonly childrenAges: readonly number[];
  readonly childrenMonths: readonly (number | null)[];
  readonly cribsNeeded: number;
  readonly reservedTime: string | null;
  readonly status: ReservationStatus;
  readonly statusLabel: string;
  readonly statusDescription: string;
  // Company bookings ask a document (and a mobile phone for adults) of every companion.
  readonly billingKind: 'person' | 'company';
  readonly companyTradeName: string | null;
  // The guest opted in to personalised offers on this booking (the guest area then lists the suggestions the owner allowed).
  readonly hasOffersConsent: boolean;
  // Set only for a prepaid hold (chosen payment method, deadline); null on the old path (request, team confirms): the journey diagram follows it.
  readonly paymentMethod: 'pix' | 'card' | 'boleto' | null;
  readonly holdExpiresAt: string | null;
  // The money of a prepaid hold that is waiting or already confirmed: `received`, `issue` (refunded or contested, none standing) or `unknown` (unreadable); null when nothing was paid. Lets the diagram stay truthful.
  readonly paymentOutcome: GuestPaymentOutcome | null;
  // Booked inside the cancellation deadline (T3.5): the deposit the reservation owes; the guest area asks for the term when it is still waiting.
  readonly securityDepositCents: number | null;
  readonly createdAt: string;
  // Last change of the reservation (ISO): the revision of the saved calendar file (SEQUENCE); no personal data.
  readonly updatedAt: string;
};

function guestPaymentMethodOf(method: string | null): 'pix' | 'card' | 'boleto' | null {
  return method === 'pix' || method === 'card' || method === 'boleto' ? method : null;
}

// What the guest's own list shows of one reservation (never the internal ids, the documents or the team's notes).
export function toGuestReservationView(params: { readonly row: ReservationRow; readonly paymentOutcome: GuestPaymentOutcome | null }): GuestReservationView {
  const { row, paymentOutcome } = params;
  const status = row.status as ReservationStatus;
  const isCompany = row.billingKind === 'company';
  return {
    code: row.code, kind: row.kind, packageId: row.packageId, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut,
    guests: row.guests, adults: row.adults, children: row.children, childrenAges: row.childrenAges, childrenMonths: row.childrenMonths, cribsNeeded: row.cribsNeeded, reservedTime: row.reservedTime,
    status, statusLabel: RESERVATION_STATUS_LABEL[status], statusDescription: RESERVATION_STATUS_DESCRIPTION[status],
    billingKind: isCompany ? 'company' : 'person', companyTradeName: isCompany ? row.billingTradeName : null, hasOffersConsent: row.offersConsentAt !== null,
    paymentMethod: guestPaymentMethodOf(row.paymentMethod), holdExpiresAt: row.holdExpiresAt?.toISOString() ?? null, paymentOutcome, securityDepositCents: row.securityDepositCents, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}
