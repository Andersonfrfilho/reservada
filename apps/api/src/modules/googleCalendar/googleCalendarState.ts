// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';

import { GOOGLE_STATE_CONTEXT, GOOGLE_STATE_LIFETIME_MS } from './googleCalendar.constant';

// The signed OAuth `state` of the one Google client: `staff` keeps the original `<company>:<user>` key (tokens already issued stay valid), `guest` adds a prefix.
export const GOOGLE_STATE_KIND = { STAFF: 'staff', GUEST: 'guest' } as const;
export type GoogleStateKind = (typeof GOOGLE_STATE_KIND)[keyof typeof GOOGLE_STATE_KIND];
export type GoogleState = { readonly kind: GoogleStateKind; readonly tenantId: string; readonly subjectId: string };

const GUEST_PREFIX = 'guest:';

export function createGuestGoogleState(params: { readonly secret: string; readonly tenantId: string; readonly guestAccountId: string; readonly now: number }): string {
  return createMediaToken({ secret: params.secret, context: GOOGLE_STATE_CONTEXT, claims: { key: `${GUEST_PREFIX}${params.tenantId}:${params.guestAccountId}`, disposition: 'inline', expiresAt: params.now + GOOGLE_STATE_LIFETIME_MS } });
}

// Undefined for a forged, expired or malformed state: the callback treats it as a failed connection and says nothing more.
export function readGoogleState(params: { readonly secret: string; readonly state: string | undefined; readonly now: number }): GoogleState | undefined {
  if (!params.state) return undefined;
  const claims = readMediaToken({ secret: params.secret, context: GOOGLE_STATE_CONTEXT, token: params.state, now: params.now });
  if (!claims) return undefined;
  const isGuest = claims.key.startsWith(GUEST_PREFIX);
  const [tenantId, subjectId] = (isGuest ? claims.key.slice(GUEST_PREFIX.length) : claims.key).split(':');
  if (!tenantId || !subjectId) return undefined;
  return { kind: isGuest ? GOOGLE_STATE_KIND.GUEST : GOOGLE_STATE_KIND.STAFF, tenantId, subjectId };
}
