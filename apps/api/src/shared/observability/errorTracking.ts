// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import * as Sentry from '@sentry/bun';

import { AppError } from '@/shared/errors/AppError';
import { redact } from '@/shared/logging/redact';

const REDACTED = '[REDACTED]';
const FLUSH_TIMEOUT_MILLISECONDS = 2_000;
const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g;
// Eight or more digits (with common separators) is a phone, document or card number.
const LONG_NUMBER_PATTERN = /\+?\d[\d\s().-]{6,}\d/g;
// Drizzle writes the query values into the error message after the SQL.
const QUERY_PARAMS_PATTERN = /\nparams: [\s\S]*$/u;
const REDACTED_OBJECT_KEYS = ['extra', 'contexts', 'tags'] as const;

export type SentryEvent = Record<string, unknown>;

export type ErrorTrackingConfiguration = {
  readonly dsn: string | undefined;
  readonly environment: string;
  readonly release: string | undefined;
  readonly role: string;
};

export type SentryClientPort = {
  captureException(error: unknown): void;
  flush(timeoutMilliseconds: number): Promise<unknown>;
  init(options: Record<string, unknown>): void;
};

export type ErrorTracker = {
  readonly isEnabled: boolean;
  captureException(error: unknown): void;
  flush(): Promise<void>;
};

const sentrySdkClient: SentryClientPort = {
  captureException: (error) => void Sentry.captureException(error),
  flush: (timeoutMilliseconds) => Sentry.flush(timeoutMilliseconds),
  init: (options) => void Sentry.init(options as unknown as Parameters<typeof Sentry.init>[0]),
};

const DISABLED_TRACKER: ErrorTracker = { isEnabled: false, captureException: () => undefined, flush: async () => undefined };

let activeTracker: ErrorTracker = DISABLED_TRACKER;

export function scrubText(value: string): string {
  return value.replace(QUERY_PARAMS_PATTERN, `\nparams: ${REDACTED}`).replace(EMAIL_PATTERN, REDACTED).replace(LONG_NUMBER_PATTERN, REDACTED);
}

function stripQueryString(url: string): string {
  const queryStart = url.search(/[?#]/);
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

function scrubRequest(request: unknown): unknown {
  if (typeof request !== 'object' || request === null) return request;
  const { url, method } = request as { readonly url?: unknown; readonly method?: unknown };
  return { ...(typeof url === 'string' ? { url: stripQueryString(url) } : {}), ...(typeof method === 'string' ? { method } : {}) };
}

function scrubExceptions(exception: unknown): unknown {
  if (typeof exception !== 'object' || exception === null) return exception;
  const { values } = exception as { readonly values?: unknown };
  if (!Array.isArray(values)) return exception;
  return { ...exception, values: values.map((entry: Record<string, unknown>) => (typeof entry['value'] === 'string' ? { ...entry, value: scrubText(entry['value']) } : entry)) };
}

function scrubBreadcrumbs(breadcrumbs: unknown): unknown {
  if (!Array.isArray(breadcrumbs)) return breadcrumbs;
  return breadcrumbs.map((entry: Record<string, unknown>) => ({ ...entry, ...(typeof entry['message'] === 'string' ? { message: scrubText(entry['message']) } : {}), ...(entry['data'] === undefined ? {} : { data: redact(entry['data']) }) }));
}

// Nothing a visitor typed leaves the process: no body, cookie, header, query string or user; texts lose emails and long numbers.
export function scrubSentryEvent(event: SentryEvent): SentryEvent {
  const scrubbed: SentryEvent = { ...event };
  delete scrubbed['user'];
  if ('request' in scrubbed) scrubbed['request'] = scrubRequest(scrubbed['request']);
  if (typeof scrubbed['message'] === 'string') scrubbed['message'] = scrubText(scrubbed['message']);
  if ('exception' in scrubbed) scrubbed['exception'] = scrubExceptions(scrubbed['exception']);
  if ('breadcrumbs' in scrubbed) scrubbed['breadcrumbs'] = scrubBreadcrumbs(scrubbed['breadcrumbs']);
  for (const key of REDACTED_OBJECT_KEYS) if (key in scrubbed) scrubbed[key] = redact(scrubbed[key]);
  return scrubbed;
}

// Domain errors are the product answering a bad request; only 5xx AppErrors and unknown errors are defects.
export function isReportableError(error: unknown): boolean {
  return !(error instanceof AppError) || error.status >= 500;
}

export function createErrorTracker({ client = sentrySdkClient, configuration }: { readonly client?: SentryClientPort; readonly configuration: ErrorTrackingConfiguration }): ErrorTracker {
  const dsn = configuration.dsn?.trim() ?? '';
  if (dsn === '') return DISABLED_TRACKER;
  client.init({
    dsn,
    environment: configuration.environment,
    ...(configuration.release === undefined ? {} : { release: configuration.release }),
    initialScope: { tags: { role: configuration.role } },
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend: scrubSentryEvent,
  });
  return {
    isEnabled: true,
    captureException(error) {
      if (isReportableError(error)) client.captureException(error);
    },
    flush: async () => void (await client.flush(FLUSH_TIMEOUT_MILLISECONDS)),
  };
}

export function initErrorTracking(configuration: ErrorTrackingConfiguration): ErrorTracker {
  activeTracker = createErrorTracker({ configuration });
  return activeTracker;
}

export function reportUnexpectedError(error: unknown): void {
  activeTracker.captureException(error);
}

export function flushErrorTracking(): Promise<void> {
  return activeTracker.flush();
}
