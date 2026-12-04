// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// The same contract as `planBookingSync` and `nextPushWindow` of `@adatechnology/channel-sync-module` (adatechnology-packages#109, not published yet).
// Once it is, this file goes away and the importers point at the package: nothing else changes.
import { CHANNEL_BOOKING_STATUS, type ChannelBooking } from '@adatechnology/scheduling-contracts';

export type KnownChannelBooking = {
  readonly externalBookingId: string; readonly status: 'active' | 'cancelled'; readonly checkIn: string; readonly checkOut: string; readonly externalRoomId: string;
};

export const BOOKING_SYNC_IGNORE_REASON = {
  UNCHANGED: 'unchanged', PENDING: 'pending', BLOCKED: 'blocked', UNKNOWN_CANCELLED: 'unknown_cancelled', ALREADY_CANCELLED: 'already_cancelled', CANCELLED_LOCALLY: 'cancelled_locally',
} as const;
export type BookingSyncIgnoreReason = (typeof BOOKING_SYNC_IGNORE_REASON)[keyof typeof BOOKING_SYNC_IGNORE_REASON];

export type BookingSyncAction =
  | { readonly kind: 'create'; readonly booking: ChannelBooking }
  | { readonly kind: 'update'; readonly booking: ChannelBooking; readonly previous: KnownChannelBooking }
  | { readonly kind: 'cancel'; readonly booking: ChannelBooking; readonly previous: KnownChannelBooking }
  | { readonly kind: 'ignore'; readonly booking: ChannelBooking; readonly reason: BookingSyncIgnoreReason };

const ignore = (booking: ChannelBooking, reason: BookingSyncIgnoreReason): BookingSyncAction => ({ kind: 'ignore', booking, reason });

function keepLatestPerBooking(external: readonly ChannelBooking[]): ChannelBooking[] {
  const latest = new Map<string, ChannelBooking>();
  for (const booking of external) {
    const current = latest.get(booking.externalBookingId);
    if (!current || (booking.modifiedAt?.getTime() ?? 0) >= (current.modifiedAt?.getTime() ?? 0)) latest.set(booking.externalBookingId, booking);
  }
  return [...latest.values()];
}

function planConfirmed(booking: ChannelBooking, known: KnownChannelBooking | undefined): BookingSyncAction {
  if (!known) return { kind: 'create', booking };
  if (known.status === 'cancelled') return ignore(booking, BOOKING_SYNC_IGNORE_REASON.CANCELLED_LOCALLY);
  const isUnchanged = booking.checkIn === known.checkIn && booking.checkOut === known.checkOut && booking.externalRoomId === known.externalRoomId;
  return isUnchanged ? ignore(booking, BOOKING_SYNC_IGNORE_REASON.UNCHANGED) : { kind: 'update', booking, previous: known };
}

function planCancelled(booking: ChannelBooking, known: KnownChannelBooking | undefined): BookingSyncAction {
  if (!known) return ignore(booking, BOOKING_SYNC_IGNORE_REASON.UNKNOWN_CANCELLED);
  return known.status === 'cancelled' ? ignore(booking, BOOKING_SYNC_IGNORE_REASON.ALREADY_CANCELLED) : { kind: 'cancel', booking, previous: known };
}

export function planBookingSync(params: { readonly external: readonly ChannelBooking[]; readonly known: readonly KnownChannelBooking[] }): BookingSyncAction[] {
  const knownById = new Map(params.known.map((known) => [known.externalBookingId, known]));
  return keepLatestPerBooking(params.external).map((booking) => {
    const known = knownById.get(booking.externalBookingId);
    if (booking.status === CHANNEL_BOOKING_STATUS.CONFIRMED) return planConfirmed(booking, known);
    if (booking.status === CHANNEL_BOOKING_STATUS.CANCELLED) return planCancelled(booking, known);
    return ignore(booking, booking.status === CHANNEL_BOOKING_STATUS.BLOCKED ? BOOKING_SYNC_IGNORE_REASON.BLOCKED : BOOKING_SYNC_IGNORE_REASON.PENDING);
  });
}

// Changes of one window share a bucket (the idempotency key) and the push runs when the bucket has closed.
export function nextPushWindow(params: { readonly now: Date; readonly windowSeconds: number }): { readonly bucket: number; readonly runAt: Date } {
  const windowMilliseconds = params.windowSeconds * 1000;
  const bucket = Math.floor(params.now.getTime() / windowMilliseconds);
  return { bucket, runAt: new Date((bucket + 1) * windowMilliseconds) };
}
