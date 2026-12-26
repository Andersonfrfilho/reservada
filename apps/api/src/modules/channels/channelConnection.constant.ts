// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const CHANNEL_PROVIDER = { BEDS24: 'beds24' } as const;
export type ChannelProviderName = (typeof CHANNEL_PROVIDER)[keyof typeof CHANNEL_PROVIDER];

// `error`: the last push or pull failed for good (credentials, mapping): the team is told and a person has to look.
export const CHANNEL_CONNECTION_STATUS = { ACTIVE: 'active', ERROR: 'error' } as const;
export type ChannelConnectionStatus = (typeof CHANNEL_CONNECTION_STATUS)[keyof typeof CHANNEL_CONNECTION_STATUS];

export const CHANNEL_TEST_STATUS = { VALID: 'valid', REJECTED: 'rejected', UNREACHABLE: 'unreachable' } as const;
export type ChannelTestStatus = (typeof CHANNEL_TEST_STATUS)[keyof typeof CHANNEL_TEST_STATUS];

export const CHANNEL_REFRESH_TOKEN_AAD_PREFIX = 'channel-connection:refresh-token:v1:';
export const CHANNEL_WEBHOOK_SECRET_AAD_PREFIX = 'channel-connection:webhook-secret:v1:';

export const CHANNEL_WEBHOOK_PATH = '/v1/channels/beds24/webhook';
export const CHANNEL_WEBHOOK_SECRET_RANDOM_BYTES = 32;
export const CHANNEL_SECRET_MAXIMUM_LENGTH = 400;
export const CHANNEL_LINKS_MAXIMUM = 200;

// The window of days sent to the portals on every push.
export const CHANNEL_PUSH_WINDOW_DAYS = 365;
// Changes of one minute become one push; it runs one window after, when the bucket is closed.
export const CHANNEL_PUSH_COALESCE_SECONDS = 60;
// How often the worker looks for signals and due leases (a change reaches the portal within about 2 minutes: tick + window + queue poll).
export const CHANNEL_SYNC_TICK_MILLISECONDS = 15_000;
export const CHANNEL_PULL_INTERVAL_MINUTES = 10;
// The pull asks from a little before the last one, so a booking edited while it ran is never skipped.
export const CHANNEL_PULL_OVERLAP_MINUTES = 5;
export const CHANNEL_FULL_PUSH_INTERVAL_HOURS = 6;
export const CHANNEL_LEASE_MARGIN_MINUTES = 5;
export const CHANNEL_PUSH_MAX_ATTEMPTS = 6;

export const CHANNEL_JOB_REFERENCE_TYPE = 'channel_connection';

// What a portal booking is called while the channel manager sends no guest (no permission, or empty fields); a later update replaces only these placeholders.
export const CHANNEL_GUEST_NAME_PREFIX = 'Reserva';
export const CHANNEL_PLACEHOLDER_PHONE = '';
export const CHANNEL_PORTAL_LABEL: Readonly<Record<string, string>> = {
  booking_com: 'Booking.com', airbnb: 'Airbnb', expedia: 'Expedia', despegar: 'Decolar', vrbo: 'Vrbo', direct: 'Beds24', other: 'portal',
};

export const CHANNEL_LAST_ERROR_MAXIMUM_LENGTH = 300;
export const CHANNEL_SUMMARY_SAMPLE_SIZE = 20;
