// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHash } from 'node:crypto';

import { GOOGLE_SCOPES } from './googleCalendar.constant';
import { GoogleCalendarError, type GoogleCalendarPort, type GoogleEventBody } from './googleCalendar.port';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const API_URL = 'https://www.googleapis.com/calendar/v3';
const REQUEST_TIMEOUT_MS = 10_000;
const TOKEN_SAFETY_MS = 60_000;
const RATE_LIMIT_REASONS: ReadonlySet<string> = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'backendError']);

export type GoogleFetch = (url: string, init: RequestInit) => Promise<Response>;

// Maps what Google answered to what the queue can act on: a gone grant stops the job, a rate limit or outage retries, anything else is a refusal.
export function classifyGoogleFailure(params: { readonly status: number; readonly body: string }): GoogleCalendarError {
  let reason = '';
  let oauthError = '';
  try {
    const parsed = JSON.parse(params.body) as { error?: string | { errors?: { reason?: string }[] }; };
    if (typeof parsed.error === 'string') oauthError = parsed.error;
    else reason = parsed.error?.errors?.[0]?.reason ?? '';
  } catch {
    // an HTML or empty body: the status decides
  }
  // A wrong or rotated client secret is OUR configuration problem, not the person's grant: it retries and never tells staff to reconnect.
  if (oauthError === 'invalid_client' || oauthError === 'unauthorized_client') return new GoogleCalendarError('temporary', `google client not accepted (${oauthError})`);
  if (oauthError === 'invalid_grant' || params.status === 401) return new GoogleCalendarError('auth', `google ${params.status} ${oauthError || 'unauthorized'}`);
  if (params.status === 429 || params.status >= 500 || RATE_LIMIT_REASONS.has(reason)) return new GoogleCalendarError('temporary', `google ${params.status} ${reason}`.trim());
  if (params.status === 403 && reason !== '') return new GoogleCalendarError('rejected', `google 403 ${reason}`);
  if (params.status === 403) return new GoogleCalendarError('rejected', 'google 403');
  return new GoogleCalendarError('rejected', `google ${params.status} ${reason}`.trim());
}

function bodyOf(event: GoogleEventBody): Record<string, unknown> {
  return { summary: event.summary, description: event.description, start: event.start, end: event.end, status: 'confirmed', reminders: { useDefault: false } };
}

// Real Google over HTTP (no new SDK: five calls). The narrow `calendar.app.created` scope only reaches calendars this app created; secrets never reach a log or an error message.
export function createGoogleCalendarAdapter(params: { readonly clientId: string; readonly clientSecret: string; readonly fetch?: GoogleFetch | undefined; readonly now?: (() => number) | undefined }): GoogleCalendarPort {
  const send: GoogleFetch = params.fetch ?? ((url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }));
  const now = params.now ?? Date.now;
  const accessTokens = new Map<string, { readonly token: string; readonly expiresAt: number }>();

  async function call(url: string, init: RequestInit): Promise<Response> {
    try {
      return await send(url, init);
    } catch {
      throw new GoogleCalendarError('temporary', 'google unreachable');
    }
  }

  async function tokenRequest(form: Record<string, string>): Promise<{ readonly access_token: string; readonly expires_in: number; readonly refresh_token?: string; readonly id_token?: string; readonly scope?: string }> {
    const response = await call(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: params.clientId, client_secret: params.clientSecret, ...form }) });
    const text = await response.text();
    if (!response.ok) throw classifyGoogleFailure({ status: response.status, body: text });
    return JSON.parse(text) as { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope?: string };
  }

  async function accessTokenOf(refreshToken: string): Promise<string> {
    const key = createHash('sha256').update(refreshToken).digest('hex');
    const cached = accessTokens.get(key);
    if (cached && cached.expiresAt > now()) return cached.token;
    const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
    accessTokens.set(key, { token: fresh.access_token, expiresAt: now() + fresh.expires_in * 1000 - TOKEN_SAFETY_MS });
    return fresh.access_token;
  }

  async function api(refreshToken: string, path: string, init: RequestInit & { readonly json?: unknown }, isRetry = false): Promise<Response> {
    const token = await accessTokenOf(refreshToken);
    const response = await send401(refreshToken, path, init, token, isRetry);
    return response;
  }

  // A cached access token revoked on Google's side answers 401 once: drop it and try again with a fresh one before calling the grant lost.
  async function send401(refreshToken: string, path: string, init: RequestInit & { readonly json?: unknown }, token: string, isRetry: boolean): Promise<Response> {
    const response = await raw(path, init, token);
    if (response.status !== 401 || isRetry) return response;
    accessTokens.delete(createHash('sha256').update(refreshToken).digest('hex'));
    return api(refreshToken, path, init, true);
  }

  function raw(path: string, init: RequestInit & { readonly json?: unknown }, token: string): Promise<Response> {
    return call(`${API_URL}${path}`, { method: init.method ?? 'GET', headers: { authorization: `Bearer ${token}`, ...(init.json === undefined ? {} : { 'content-type': 'application/json' }) }, ...(init.json === undefined ? {} : { body: JSON.stringify(init.json) }) });
  }

  async function ensureOk(response: Response, accepted: readonly number[] = []): Promise<Response> {
    if (response.ok || accepted.includes(response.status)) return response;
    throw classifyGoogleFailure({ status: response.status, body: await response.text() });
  }

  return {
    buildAuthUrl: ({ state, redirectUri }) => `${AUTH_URL}?${new URLSearchParams({
      client_id: params.clientId, redirect_uri: redirectUri, response_type: 'code', scope: GOOGLE_SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
    }).toString()}`,
    async exchangeCode({ code, redirectUri }) {
      const granted = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
      // Granular consent lets the person untick the calendar permission: without it nothing can work.
      if (!(granted.scope ?? '').split(' ').includes(CALENDAR_SCOPE)) throw new GoogleCalendarError('rejected', 'google did not grant the calendar scope');
      if (!granted.refresh_token) throw new GoogleCalendarError('rejected', 'google gave no refresh token');
      // The id token came straight from Google over TLS, so reading its e-mail needs no signature check.
      const payload = granted.id_token?.split('.')[1];
      const email = payload ? (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { email?: string }).email : undefined;
      return { refreshToken: granted.refresh_token, accountEmail: email };
    },
    async createCalendar({ refreshToken, name, timeZone }) {
      const response = await ensureOk(await api(refreshToken, '/calendars', { method: 'POST', json: { summary: name, timeZone } }));
      return { calendarId: ((await response.json()) as { id: string }).id };
    },
    async upsertEvent({ refreshToken, calendarId, eventId, event }) {
      const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
      const body = bodyOf(event);
      const updated = await api(refreshToken, `${base}/${eventId}`, { method: 'PUT', json: body });
      if (updated.ok) return;
      if (updated.status !== 404) return void (await ensureOk(updated));
      const created = await api(refreshToken, base, { method: 'POST', json: { id: eventId, ...body } });
      // 409: the id exists as a deleted event; updating it brings it back.
      if (created.status === 409) return void (await ensureOk(await api(refreshToken, `${base}/${eventId}`, { method: 'PUT', json: body })));
      if (created.status === 404) throw new GoogleCalendarError('calendar_gone', 'google calendar not found');
      await ensureOk(created);
    },
    async deleteEvent({ refreshToken, calendarId, eventId }) {
      await ensureOk(await api(refreshToken, `/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`, { method: 'DELETE' }), [404, 410]);
    },
    async deleteCalendar({ refreshToken, calendarId }) {
      await ensureOk(await api(refreshToken, `/calendars/${encodeURIComponent(calendarId)}`, { method: 'DELETE' }), [404, 410]);
    },
    async revoke({ refreshToken }) {
      await call(REVOKE_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refreshToken }) });
    },
  };
}
