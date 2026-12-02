// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import * as Sentry from '@sentry/react';

const REDACTED = '[REDACTED]';
const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;
// Eight or more digits (with common separators) is a phone, document or card number.
const LONG_NUMBER_PATTERN = /\+?\d[\d\s().-]{6,}\d/g;
const URL_KEYS = ['url', 'from', 'to'] as const;

export type BrowserEvent = Record<string, unknown>;

export type BrowserErrorTrackingConfiguration = { readonly dsn: string | null | undefined; readonly environment: string };

export type BrowserSentryClientPort = { init(options: Record<string, unknown>): void };

const sentrySdkClient: BrowserSentryClientPort = { init: (options) => void Sentry.init(options as unknown as Parameters<typeof Sentry.init>[0]) };

function scrubText(value: string): string {
  return value.replace(EMAIL_PATTERN, REDACTED).replace(LONG_NUMBER_PATTERN, REDACTED);
}

function stripQueryString(url: string): string {
  const queryStart = url.search(/[?#]/);
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

function scrubBreadcrumb(breadcrumb: Record<string, unknown>): Record<string, unknown> {
  const data = breadcrumb['data'];
  const scrubbedData: Record<string, unknown> = {};
  if (typeof data === 'object' && data !== null) {
    for (const key of URL_KEYS) {
      const value = (data as Record<string, unknown>)[key];
      if (typeof value === 'string') scrubbedData[key] = stripQueryString(value);
    }
  }
  return { ...breadcrumb, ...(typeof breadcrumb['message'] === 'string' ? { message: scrubText(breadcrumb['message']) } : {}), data: scrubbedData };
}

function scrubExceptions(exception: unknown): unknown {
  if (typeof exception !== 'object' || exception === null) return exception;
  const { values } = exception as { readonly values?: unknown };
  if (!Array.isArray(values)) return exception;
  return { ...exception, values: values.map((entry: Record<string, unknown>) => (typeof entry['value'] === 'string' ? { ...entry, value: scrubText(entry['value']) } : entry)) };
}

// Nothing a visitor typed leaves the browser: no body, cookie, header, query string or user; texts lose emails and long numbers.
export function scrubBrowserEvent(event: BrowserEvent): BrowserEvent {
  const scrubbed: BrowserEvent = { ...event };
  delete scrubbed['user'];
  const request = scrubbed['request'];
  if (typeof request === 'object' && request !== null) {
    const { url } = request as { readonly url?: unknown };
    scrubbed['request'] = typeof url === 'string' ? { url: stripQueryString(url) } : {};
  }
  if (typeof scrubbed['message'] === 'string') scrubbed['message'] = scrubText(scrubbed['message']);
  if ('exception' in scrubbed) scrubbed['exception'] = scrubExceptions(scrubbed['exception']);
  if (Array.isArray(scrubbed['breadcrumbs'])) scrubbed['breadcrumbs'] = scrubbed['breadcrumbs'].map(scrubBreadcrumb);
  return scrubbed;
}

// No DSN (dev, tests, a deploy without Sentry) = nothing is initialised and nothing leaves the browser.
export function initBrowserErrorTracking({ configuration, client = sentrySdkClient }: { readonly configuration: BrowserErrorTrackingConfiguration; readonly client?: BrowserSentryClientPort }): boolean {
  const dsn = configuration.dsn?.trim() ?? '';
  if (dsn === '') return false;
  client.init({
    dsn,
    environment: configuration.environment,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: scrubBrowserEvent,
    beforeBreadcrumb: (breadcrumb: Record<string, unknown>) => scrubBreadcrumb(breadcrumb),
  });
  return true;
}
