// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const INTEGRATION_PORTAL = { BOOKING: 'booking_com', AIRBNB: 'airbnb', EXPEDIA: 'expedia', DESPEGAR: 'despegar' } as const;
export type IntegrationPortal = (typeof INTEGRATION_PORTAL)[keyof typeof INTEGRATION_PORTAL];
export const INTEGRATION_PORTALS: readonly IntegrationPortal[] = Object.values(INTEGRATION_PORTAL);

// `receiving`: a booking from the portal arrived in the last window; `no_bookings_yet`: linked, none seen; `not_linked`: the product has no Beds24 room.
export const PORTAL_STATE = { RECEIVING: 'receiving', NO_BOOKINGS_YET: 'no_bookings_yet', NOT_LINKED: 'not_linked' } as const;
export type PortalState = (typeof PORTAL_STATE)[keyof typeof PORTAL_STATE];

export const PUSH_STATE = { OK: 'ok', ERROR: 'error', NEVER: 'never', NOT_LINKED: 'not_linked' } as const;
export type PushState = (typeof PUSH_STATE)[keyof typeof PUSH_STATE];

export const PORTAL_RECEIVING_WINDOW_DAYS = 90;
// Room names come from Beds24: asked at most once an hour per company, and never waited on for long (the page renders from our own data when Beds24 is down).
export const ROOM_NAMES_CACHE_MILLISECONDS = 60 * 60 * 1000;
export const ROOM_NAMES_FAILURE_CACHE_MILLISECONDS = 5 * 60 * 1000;
export const ROOM_NAMES_TIMEOUT_MILLISECONDS = 2500;
