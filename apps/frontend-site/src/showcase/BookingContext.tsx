// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { ReservationKind } from '../api/types';
import { PreReservationDialog } from './components/PreReservationDialog';
import { QuoteRequestDialog } from './components/QuoteRequestDialog';

export type BookingRequest = {
  readonly kind: ReservationKind;
  readonly packageId?: string;
  readonly checkIn?: string;
  readonly checkOut?: string;
  readonly guests?: number;
};

type BookingContextValue = { readonly openBooking: (request: BookingRequest) => void; readonly openQuote: (request: BookingRequest) => void };

const BookingContext = createContext<BookingContextValue>({ openBooking: () => undefined, openQuote: () => undefined });

// Pacote A: "Reservar" opens the pre-reservation dialog and "Pedir orçamento" the quote dialog (no payment, no held dates).
export function BookingProvider({ children }: { children: ReactNode }): ReactNode {
  const [request, setRequest] = useState<{ readonly mode: 'booking' | 'quote'; readonly booking: BookingRequest } | undefined>(undefined);
  const openBooking = useCallback((next: BookingRequest) => setRequest({ mode: 'booking', booking: next }), []);
  const openQuote = useCallback((next: BookingRequest) => setRequest({ mode: 'quote', booking: next }), []);
  const handleClose = useCallback(() => setRequest(undefined), []);
  const value = useMemo(() => ({ openBooking, openQuote }), [openBooking, openQuote]);
  return (
    <BookingContext.Provider value={value}>
      {children}
      {request !== undefined && (
        <div className="showcase">
          {request.mode === 'quote' ? <QuoteRequestDialog request={request.booking} onClose={handleClose} /> : <PreReservationDialog request={request.booking} onClose={handleClose} />}
        </div>
      )}
    </BookingContext.Provider>
  );
}

export function useBooking(): BookingContextValue {
  return useContext(BookingContext);
}
