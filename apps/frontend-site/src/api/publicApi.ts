// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { TENANT_SLUG } from '../lib/tenant';
import { request } from './request';
import type { GuestMe, GuestReservation, ReservationRequestBody, ReservationRequestResult, ShowcaseData, SiteData } from './types';

const BASE_PATH = `/v1/public/${TENANT_SLUG}`;

export type RegisterGuestBody = { name: string; email: string; phone: string; password: string };
export type LoginGuestBody = { email: string; password: string };

export const publicApi = {
  fetchSite: (): Promise<SiteData> => request<SiteData>(`${BASE_PATH}/site`),
  fetchShowcase: (): Promise<ShowcaseData> => request<ShowcaseData>(`${BASE_PATH}/showcase`),
  submitReservationRequest: (body: ReservationRequestBody): Promise<ReservationRequestResult> =>
    request<ReservationRequestResult>(`${BASE_PATH}/reservation-requests`, { method: 'POST', body }),
  registerGuest: (body: RegisterGuestBody): Promise<GuestMe> =>
    request<GuestMe>(`${BASE_PATH}/guests`, { method: 'POST', body }),
  loginGuest: (body: LoginGuestBody): Promise<GuestMe> =>
    request<GuestMe>(`${BASE_PATH}/guests/login`, { method: 'POST', body }),
  logoutGuest: (): Promise<void> => request<void>(`${BASE_PATH}/guests/logout`, { method: 'POST' }),
  fetchGuest: (): Promise<GuestMe> => request<GuestMe>(`${BASE_PATH}/guests/me`),
  claimReservation: (token: string): Promise<{ code: string }> =>
    request<{ code: string }>(`${BASE_PATH}/guests/me/reservations/claim`, { method: 'POST', body: { token } }),
  fetchGuestReservations: (): Promise<GuestReservation[]> =>
    request<GuestReservation[]>(`${BASE_PATH}/guests/me/reservations`),
};
