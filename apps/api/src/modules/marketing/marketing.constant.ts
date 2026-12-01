// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// No I, L, O, 0 or 1: a code read aloud or typed from a chat never gets mistaken.
export const ATTRIBUTION_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ATTRIBUTION_CODE_LENGTH = 6;
export const ATTRIBUTION_CODE_MAXIMUM_TRIES = 6;
export const ATTRIBUTION_KIND = { SITE: 'site', META_CTWA: 'meta_ctwa' } as const;
export type AttributionKind = (typeof ATTRIBUTION_KIND)[keyof typeof ATTRIBUTION_KIND];
// A conversation tags the reservations and orders made for its phone for this many days.
export const CONVERSATION_ATTRIBUTION_WINDOW_DAYS = 30;
// Messages of a conversation scanned for the code: the greeting is the first or second one.
export const ATTRIBUTION_CODE_MESSAGE_LIMIT = 3;

export const ORIGIN_LABEL = { META_ADS: 'Anúncio Meta', GOOGLE_ADS: 'Google Ads', SITE: 'Site' } as const;

export const CONVERSION_STATUS = { PENDING: 'pending', SENDING: 'sending', DONE: 'done', FAILED: 'failed' } as const;
export type ConversionStatus = (typeof CONVERSION_STATUS)[keyof typeof CONVERSION_STATUS];
export const CONVERSION_ENTITY = { RESERVATION: 'reservation', ADVANCE_ORDER: 'advance_order' } as const;
export type ConversionEntityKind = (typeof CONVERSION_ENTITY)[keyof typeof CONVERSION_ENTITY];
export const CONVERSION_FAILURE = { REJECTED: 'rejected', TEMPORARY: 'temporary', EXHAUSTED: 'exhausted', NOT_CONFIGURED: 'not_configured', ENTITY_MISSING: 'entity_missing' } as const;
export type ConversionFailureCode = (typeof CONVERSION_FAILURE)[keyof typeof CONVERSION_FAILURE];
export const CONVERSION_MAXIMUM_ATTEMPTS = 6;
export const CONVERSION_BACKOFF_BASE_SECONDS = 30;
export const CONVERSION_BACKOFF_CAP_SECONDS = 30 * 60;
export const CONVERSION_LEASE_SECONDS = 60;
export const CONVERSION_IDLE_WAIT_MS = 5_000;
export const CONVERSION_REQUEST_TIMEOUT_MS = 10_000;
export const CONVERSION_FAILED_NOTICE_TITLE = 'Conversão não enviada à Meta';
export const CONVERSION_FAILED_NOTICE_MESSAGE = 'Uma conversão de anúncio não chegou à Meta depois de várias tentativas. O pedido do cliente não foi afetado.';
export const META_GRAPH_HOST = 'https://graph.facebook.com';
