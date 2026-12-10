// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { ReservationKind } from '../api/types';
import { PreReservationDialog } from './components/PreReservationDialog';
import { QuoteRequestDialog } from './components/QuoteRequestDialog';
import { TableBookingDialog } from './components/TableBookingDialog';
import { VisitRequestDialog } from './components/VisitRequestDialog';

export type BookingRequest = {
  readonly kind: ReservationKind;
  readonly packageId?: string;
  readonly checkIn?: string;
  readonly checkOut?: string;
  readonly guests?: number;
  readonly adults?: number;
  readonly children?: number;
};

type BookingContextValue = { readonly openBooking: (request: BookingRequest) => void; readonly openQuote: (request: BookingRequest) => void; readonly openTable: () => void; readonly openVisit: () => void };

const BookingContext = createContext<BookingContextValue>({ openBooking: () => undefined, openQuote: () => undefined, openTable: () => undefined, openVisit: () => undefined });

// "Reservar" opens the pre-reservation dialog (online payment, coupon). "Pedir orçamento" opens the quote dialog (no payment,
// no held dates) and is offered only when there is no price: an event without one, dates the package does not sell, or
// whole-house dates outside its rules.
export function BookingProvider({ children }: { children: ReactNode }): ReactNode {
  const [request, setRequest] = useState<{ readonly mode: 'booking' | 'quote' | 'table' | 'visit'; readonly booking?: BookingRequest } | undefined>(undefined);
  const openBooking = useCallback((next: BookingRequest) => setRequest({ mode: 'booking', booking: next }), []);
  const openQuote = useCallback((next: BookingRequest) => setRequest({ mode: 'quote', booking: next }), []);
  const openTable = useCallback(() => setRequest({ mode: 'table' }), []);
  const openVisit = useCallback(() => setRequest({ mode: 'visit' }), []);
  const handleClose = useCallback(() => setRequest(undefined), []);
  const value = useMemo(() => ({ openBooking, openQuote, openTable, openVisit }), [openBooking, openQuote, openTable, openVisit]);
  return (
    <BookingContext.Provider value={value}>
      {children}
      {request !== undefined && (
        <div className="showcase">
          {request.mode === 'table' && <TableBookingDialog onClose={handleClose} />}
          {request.mode === 'visit' && <VisitRequestDialog onClose={handleClose} />}
          {request.mode === 'quote' && request.booking !== undefined && <QuoteRequestDialog request={request.booking} onClose={handleClose} />}
          {request.mode === 'booking' && request.booking !== undefined && <PreReservationDialog request={request.booking} onClose={handleClose} />}
        </div>
      )}
    </BookingContext.Provider>
  );
}

export function useBooking(): BookingContextValue {
  return useContext(BookingContext);
}
