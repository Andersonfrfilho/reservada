// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { captureException } from '@sentry/react';

import { getReservationPayment } from '@/api/reservationsApi';
import { journeyFactsOfCharges, type JourneyPaymentFacts } from '@/lib/reservationJourney';

// What the charges say about the money (a refund, a chargeback, or no payment at all) is told by the charges themselves;
// a failed read is unknown (the full path, never "no payment") and is reported; it never hides the reservation.
export async function loadPaymentFacts(reservationId: string, reservation: { readonly hold: unknown } | undefined): Promise<JourneyPaymentFacts | undefined> {
  if (reservation === undefined || reservation.hold === null) return undefined;
  try {
    return journeyFactsOfCharges((await getReservationPayment(reservationId)).charges);
  } catch (error) {
    captureException(error);
    return undefined;
  }
}
