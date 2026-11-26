// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { ReservationKind } from '../api/types';
import { PreReservationDialog } from './components/PreReservationDialog';

export type BookingRequest = {
  readonly kind: ReservationKind;
  readonly packageId?: string;
  readonly checkIn?: string;
  readonly checkOut?: string;
  readonly guests?: number;
};

type BookingContextValue = { readonly openBooking: (request: BookingRequest) => void };

const BookingContext = createContext<BookingContextValue>({ openBooking: () => undefined });

// Pacote A: every "Reservar" of the prototype opens the pre-reservation dialog (no live availability, no payment).
export function BookingProvider({ children }: { children: ReactNode }): ReactNode {
  const [request, setRequest] = useState<BookingRequest | undefined>(undefined);
  const openBooking = useCallback((next: BookingRequest) => setRequest(next), []);
  const handleClose = useCallback(() => setRequest(undefined), []);
  const value = useMemo(() => ({ openBooking }), [openBooking]);
  return (
    <BookingContext.Provider value={value}>
      {children}
      {request !== undefined && (
        <div className="showcase">
          <PreReservationDialog request={request} onClose={handleClose} />
        </div>
      )}
    </BookingContext.Provider>
  );
}

export function useBooking(): BookingContextValue {
  return useContext(BookingContext);
}
