// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestReservation } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { addDays, parseIso, toIso } from '../stayDates';

const LIVE_STATUSES: ReadonlySet<string> = new Set(['pending', 'awaiting_payment', 'payment_confirming', 'confirmed']);
const NO_DAYS: ReadonlySet<string> = new Set();

// The nights (ISO days) the guest's own open stays cover; the departure day stays free to book. Only for stays, never table bookings.
export function ownStayDaysOf(reservations: readonly GuestReservation[]): ReadonlySet<string> {
  const days = new Set<string>();
  for (const reservation of reservations) {
    if (reservation.kind === 'restaurant' || !LIVE_STATUSES.has(reservation.status)) continue;
    const start = parseIso(reservation.checkIn);
    if (start === undefined) continue;
    const end = reservation.checkOut === null ? undefined : parseIso(reservation.checkOut);
    if (end === undefined || end <= start) { days.add(toIso(start)); continue; }
    for (let day = start; day < end; day = addDays(day, 1)) days.add(toIso(day));
  }
  return days;
}

// A visitor without a session (or a failed read) simply has none, so the calendar looks as before.
export function useOwnStayDays(isEnabled: boolean): ReadonlySet<string> {
  const { guest } = useGuest();
  const guestId = guest?.id;
  const [days, setDays] = useState<ReadonlySet<string>>(NO_DAYS);

  useEffect(() => {
    if (!isEnabled || guestId === undefined) return undefined;
    let isActive = true;
    publicApi.fetchGuestReservations()
      .then((reservations) => { if (isActive) setDays(ownStayDaysOf(reservations)); })
      .catch(() => { if (isActive) setDays(NO_DAYS); });
    return () => { isActive = false; };
  }, [guestId, isEnabled]);

  return isEnabled && guestId !== undefined ? days : NO_DAYS;
}
