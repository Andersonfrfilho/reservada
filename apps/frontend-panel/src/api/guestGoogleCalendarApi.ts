// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

// `isProviderConfigured` = the server has the Google credentials; the company switch alone does nothing without it.
export type GuestGoogleCalendarSwitch = { readonly isEnabled: boolean; readonly isProviderConfigured: boolean };

export function fetchGuestGoogleCalendarSwitch(): Promise<GuestGoogleCalendarSwitch> {
  return request('/company/guest-google-calendar');
}

export function saveGuestGoogleCalendarSwitch(isEnabled: boolean): Promise<GuestGoogleCalendarSwitch> {
  return request('/company/guest-google-calendar', { method: 'PUT', body: { isEnabled } });
}
