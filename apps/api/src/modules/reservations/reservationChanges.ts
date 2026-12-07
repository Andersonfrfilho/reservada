// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationRow } from './reservation.types';

// Where a change came from, as the history line shows it ("pelo painel · Maria", "pelo hóspede", "pelo WhatsApp").
export const CHANGE_ORIGIN = { PANEL: 'panel', GUEST: 'guest', WHATSAPP: 'whatsapp', STRIPE: 'stripe', CHANNEL: 'channel', SYSTEM: 'system' } as const;
export type ChangeOrigin = (typeof CHANGE_ORIGIN)[keyof typeof CHANGE_ORIGIN];

// `from` and `to` are left out for fields whose values are personal data or free text: the entry says only that it changed.
export type ReservationChange = {
  readonly field: string;
  readonly from?: string | number | null;
  readonly to?: string | number | null;
};

type TrackedField = { readonly field: keyof ReservationRow & string; readonly isValueHidden: boolean };

const TRACKED_FIELDS: readonly TrackedField[] = [
  { field: 'checkIn', isValueHidden: false },
  { field: 'checkOut', isValueHidden: false },
  { field: 'reservedTime', isValueHidden: false },
  { field: 'guests', isValueHidden: false },
  { field: 'adults', isValueHidden: false },
  { field: 'children', isValueHidden: false },
  { field: 'cribsNeeded', isValueHidden: false },
  { field: 'packageName', isValueHidden: false },
  { field: 'guestName', isValueHidden: false },
  { field: 'notes', isValueHidden: true },
  { field: 'guestPhone', isValueHidden: true },
  { field: 'guestEmail', isValueHidden: true },
  { field: 'status', isValueHidden: false },
];

export function diffReservationRows(params: { readonly before: ReservationRow; readonly after: ReservationRow }): ReservationChange[] {
  const changes: ReservationChange[] = [];
  for (const { field, isValueHidden } of TRACKED_FIELDS) {
    const from = params.before[field] as string | number | null;
    const to = params.after[field] as string | number | null;
    if (from === to) continue;
    changes.push(isValueHidden ? { field } : { field, from, to });
  }
  return changes;
}
