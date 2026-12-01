// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { CONVERSION_REQUEST_TIMEOUT_MS, META_GRAPH_HOST } from './marketing.constant';
import { MARKETING_EVENT, type MarketingEvent } from '@/modules/tenants/shared/marketingEvents.constant';

const BRAZIL_COUNTRY_CODE = '55';
const BRAZIL_LOCAL_LENGTHS: readonly number[] = [10, 11];

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// Meta wants the lower-case trimmed address, hashed.
export function hashEmail(email: string | null | undefined): string | undefined {
  const normalized = (email ?? '').trim().toLowerCase();
  return normalized === '' ? undefined : sha256Hex(normalized);
}

// Digits only with the country code (a Brazilian number typed without 55 gets it), hashed.
export function hashPhone(phone: string | null | undefined): string | undefined {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits === '') return undefined;
  return sha256Hex(BRAZIL_LOCAL_LENGTHS.includes(digits.length) ? `${BRAZIL_COUNTRY_CODE}${digits}` : digits);
}

export type MetaServerEventParams = {
  readonly eventId: string;
  readonly eventName: MarketingEvent;
  readonly eventTime: Date;
  readonly sourceUrl: string;
  readonly email?: string | null | undefined;
  readonly phone?: string | null | undefined;
  readonly browserId?: string | null | undefined;
  readonly clickId?: string | null | undefined;
};

export type MetaServerEvent = {
  readonly event_name: 'Lead';
  readonly event_time: number;
  readonly event_id: string;
  readonly action_source: 'website';
  readonly event_source_url: string;
  readonly user_data: Readonly<Record<string, readonly string[] | string>>;
  readonly custom_data: { readonly content_category: string };
};

const CONTENT_CATEGORY: Readonly<Record<MarketingEvent, string>> = {
  [MARKETING_EVENT.WHATSAPP_CLICK]: 'contact',
  [MARKETING_EVENT.RESERVATION_REQUEST_SENT]: 'reservation',
  [MARKETING_EVENT.ORDER_SENT]: 'order',
};

// The same shape and the same event id as the browser Pixel's Lead, so Meta counts one conversion; no IP or user agent is kept, only hashed contact data and Meta's own cookies.
export function buildMetaServerEvent(params: MetaServerEventParams): MetaServerEvent {
  const email = hashEmail(params.email);
  const phone = hashPhone(params.phone);
  const userData: Record<string, readonly string[] | string> = {
    ...(email === undefined ? {} : { em: [email] }),
    ...(phone === undefined ? {} : { ph: [phone] }),
    ...(params.browserId ? { fbp: params.browserId } : {}),
    ...(params.clickId ? { fbc: params.clickId } : {}),
  };
  return {
    event_name: 'Lead', event_time: Math.floor(params.eventTime.getTime() / 1000), event_id: params.eventId, action_source: 'website',
    event_source_url: params.sourceUrl, user_data: userData, custom_data: { content_category: CONTENT_CATEGORY[params.eventName] },
  };
}

export class MetaConversionsError extends Error {
  constructor(readonly isTemporary: boolean, readonly code: string) {
    super(`meta conversions ${code}`);
    this.name = 'MetaConversionsError';
  }
}

export type SendMetaEventParams = {
  readonly pixelId: string;
  readonly accessToken: string;
  readonly testEventCode?: string | undefined;
  readonly event: MetaServerEvent;
};

// The port: the queue talks to this, tests use a fake.
export type MetaConversionsClient = { send(params: SendMetaEventParams): Promise<void> };

const TEMPORARY_STATUS = /^(408|429|5\d\d)$/;

// The token travels in the POST body (never in the URL) and no message here ever carries it or the payload.
export function createFetchMetaConversionsClient(params: { readonly apiVersion: string; readonly fetchFunction?: typeof fetch }): MetaConversionsClient {
  const doFetch = params.fetchFunction ?? fetch;
  return {
    async send({ pixelId, accessToken, testEventCode, event }): Promise<void> {
      let response: Response;
      try {
        response = await doFetch(`${META_GRAPH_HOST}/${params.apiVersion}/${encodeURIComponent(pixelId)}/events`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(CONVERSION_REQUEST_TIMEOUT_MS),
          body: JSON.stringify({ data: [event], access_token: accessToken, ...(testEventCode ? { test_event_code: testEventCode } : {}) }),
        });
      } catch {
        throw new MetaConversionsError(true, 'network');
      }
      if (response.ok) return;
      throw new MetaConversionsError(TEMPORARY_STATUS.test(String(response.status)), `http_${response.status}`);
    },
  };
}
