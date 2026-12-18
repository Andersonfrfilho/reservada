// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { EventWhen } from './googleCalendarEvents';

export type GoogleEventBody = { readonly summary: string; readonly description: string; readonly start: EventWhen; readonly end: EventWhen };

// `auth`: the grant is gone (revoked, expired in test mode); `temporary`: network, 429, 5xx; `rejected`: Google refused this request.
// `calendar_gone`: the calendar no longer exists for this account (deleted, or another account was connected): the sync makes a new one.
export type GoogleCalendarErrorCode = 'auth' | 'temporary' | 'rejected' | 'calendar_gone';
export class GoogleCalendarError extends Error {
  constructor(readonly code: GoogleCalendarErrorCode, message: string) {
    super(message);
  }

  get isTemporary(): boolean {
    return this.code === 'temporary';
  }
}

// Everything the product needs from Google. The real adapter talks HTTP; tests and demos use the fake. Calls take the refresh token, opened just in time by the caller.
export type GoogleCalendarPort = {
  readonly buildAuthUrl: (params: { readonly state: string; readonly redirectUri: string }) => string;
  readonly exchangeCode: (params: { readonly code: string; readonly redirectUri: string }) => Promise<{ readonly refreshToken: string; readonly accountEmail: string | undefined }>;
  readonly createCalendar: (params: { readonly refreshToken: string; readonly name: string; readonly timeZone: string }) => Promise<{ readonly calendarId: string }>;
  // Idempotent: the same event id again updates it.
  readonly upsertEvent: (params: { readonly refreshToken: string; readonly calendarId: string; readonly eventId: string; readonly event: GoogleEventBody }) => Promise<void>;
  // An event already gone counts as deleted.
  readonly deleteEvent: (params: { readonly refreshToken: string; readonly calendarId: string; readonly eventId: string }) => Promise<void>;
  readonly deleteCalendar: (params: { readonly refreshToken: string; readonly calendarId: string }) => Promise<void>;
  readonly revoke: (params: { readonly refreshToken: string }) => Promise<void>;
};

export type FakeGoogleCalendar = GoogleCalendarPort & {
  // calendarId → eventId → body
  readonly calendars: Map<string, Map<string, GoogleEventBody>>;
  readonly calls: string[];
  readonly revoked: string[];
  // The next calls fail with this error (count down), or every call while `always`.
  failure: { error: GoogleCalendarError; remaining: number } | undefined;
};

// In-memory Google for tests and for a demonstration without credentials; refused in production by the environment schema.
export function createFakeGoogleCalendar(): FakeGoogleCalendar {
  const calendars = new Map<string, Map<string, GoogleEventBody>>();
  const calls: string[] = [];
  const revoked: string[] = [];
  let sequence = 0;
  const fake: FakeGoogleCalendar = {
    calendars, calls, revoked, failure: undefined,
    buildAuthUrl: ({ state, redirectUri }) => `https://accounts.example.test/auth?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirectUri)}`,
    async exchangeCode({ code }) {
      if (code === 'bad-code') throw new GoogleCalendarError('rejected', 'bad code');
      return { refreshToken: `refresh-${code}`, accountEmail: `${code}@example.test` };
    },
    async createCalendar() {
      fail();
      sequence += 1;
      const calendarId = `calendar-${sequence}`;
      calls.push('createCalendar');
      calendars.set(calendarId, new Map());
      return { calendarId };
    },
    async upsertEvent({ calendarId, eventId, event }) {
      fail();
      calls.push(`upsert:${eventId}`);
      const events = calendars.get(calendarId);
      if (!events) throw new GoogleCalendarError('calendar_gone', 'no such calendar');
      events.set(eventId, event);
    },
    async deleteEvent({ calendarId, eventId }) {
      fail();
      calls.push(`delete:${eventId}`);
      calendars.get(calendarId)?.delete(eventId);
    },
    async deleteCalendar({ calendarId }) {
      calls.push('deleteCalendar');
      calendars.delete(calendarId);
    },
    async revoke({ refreshToken }) {
      revoked.push(refreshToken);
    },
  };
  function fail(): void {
    if (!fake.failure || fake.failure.remaining <= 0) return;
    fake.failure.remaining -= 1;
    throw fake.failure.error;
  }
  return fake;
}
