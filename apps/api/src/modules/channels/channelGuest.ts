// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelBooking } from '@adatechnology/scheduling-contracts';
import { z } from 'zod';

import { normalizePhone } from '@/shared/text/formatters';

import { CHANNEL_GUEST_NAME_PREFIX, CHANNEL_PLACEHOLDER_PHONE, CHANNEL_PORTAL_LABEL } from './channelConnection.constant';

const MAXIMUM_NAME_LENGTH = 120;
const MAXIMUM_EMAIL_LENGTH = 200;
const emailSchema = z.string().trim().toLowerCase().max(MAXIMUM_EMAIL_LENGTH).email();

// Only what the portal really sent and is valid here; anything else stays as the placeholder. A portal relay address (`@guest.booking.com`) is a valid e-mail: it reaches the guest.
export type ChannelGuestContact = { readonly name: string | undefined; readonly email: string | undefined; readonly phone: string | undefined };

export function readChannelGuest(booking: ChannelBooking): ChannelGuestContact {
  const name = booking.guest?.name?.replace(/\s+/g, ' ').trim().slice(0, MAXIMUM_NAME_LENGTH) || undefined;
  const email = booking.guest?.email ? emailSchema.safeParse(booking.guest.email).data : undefined;
  const phone = booking.guest?.phone ? normalizePhone(booking.guest.phone) : undefined;
  return { name, email, phone };
}

const PLACEHOLDER_NAMES: ReadonlySet<string> = new Set(Object.values(CHANNEL_PORTAL_LABEL).map((label) => `${CHANNEL_GUEST_NAME_PREFIX} ${label}`));

// The fields a portal update may fill: only the ones still holding the placeholder, so whatever the team typed in the panel wins.
export function guestFieldsToFill(params: {
  readonly current: { readonly guestName: string; readonly guestPhone: string; readonly guestEmail: string | null };
  readonly guest: ChannelGuestContact;
}): { guestName?: string; guestPhone?: string; guestEmail?: string } {
  const { current, guest } = params;
  return {
    ...(guest.name && PLACEHOLDER_NAMES.has(current.guestName) ? { guestName: guest.name } : {}),
    ...(guest.phone && current.guestPhone === CHANNEL_PLACEHOLDER_PHONE ? { guestPhone: guest.phone } : {}),
    ...(guest.email && !current.guestEmail ? { guestEmail: guest.email } : {}),
  };
}

export const hasGuestContact = (row: { readonly guestPhone: string; readonly guestEmail: string | null }): boolean => row.guestPhone !== CHANNEL_PLACEHOLDER_PHONE || Boolean(row.guestEmail);
