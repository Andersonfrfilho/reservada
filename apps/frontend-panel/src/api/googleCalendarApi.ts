// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type GoogleCalendarKind = 'arrivals' | 'departures' | 'tables' | 'orders' | 'visits' | 'birthdays';
export type GoogleCalendarState = {
  readonly isAvailable: boolean;
  readonly kindOptions: readonly { readonly kind: GoogleCalendarKind; readonly label: string }[];
  readonly connection: null | {
    readonly status: 'connected' | 'needs_reconnect'; readonly accountHint: string | null; readonly hasCalendar: boolean; readonly kinds: readonly GoogleCalendarKind[]; readonly lastSyncedAt: string | null; readonly problem: string | null;
  };
  readonly queue: { readonly pending: number; readonly retrying: number; readonly failed: number; readonly nextAttemptAt: string | null };
  readonly waiting: readonly { readonly id: string; readonly what: string; readonly attempts: number; readonly maximumAttempts: number; readonly nextAttemptAt: string }[];
  readonly failedJobs: readonly { readonly id: string; readonly what: string; readonly reason: string; readonly attempts: number; readonly failedAt: string }[];
};

export const googleCalendarApi = {
  state: (): Promise<GoogleCalendarState> => request<GoogleCalendarState>('/me/google-calendar'),
  connect: (): Promise<{ readonly url: string }> => request('/me/google-calendar/connect', { method: 'POST' }),
  setKinds: (kinds: readonly GoogleCalendarKind[]): Promise<GoogleCalendarState> => request('/me/google-calendar/kinds', { method: 'PUT', body: { kinds } }),
  reprocess: (): Promise<{ readonly retried: number }> => request('/me/google-calendar/reprocess', { method: 'POST' }),
  retry: (jobId: string): Promise<{ readonly retried: number }> => request(`/me/google-calendar/jobs/${jobId}/retry`, { method: 'POST' }),
  disconnect: (removeCalendar: boolean): Promise<void> => request(`/me/google-calendar?removeCalendar=${removeCalendar}`, { method: 'DELETE' }),
};
