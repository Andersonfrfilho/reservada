// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveTenantSlug } from '../lib/tenant';
import { request } from './request';
import type { GuestMe, GuestReservation, ReservationRequestBody, ReservationRequestResult, ShowcaseData, SiteData } from './types';

const basePath = async (): Promise<string> => `/v1/public/${await resolveTenantSlug()}`;

export type RegisterGuestBody = { name: string; email: string; phone: string; password: string };
export type LoginGuestBody = { email: string; password: string };

export const publicApi = {
  fetchSite: (): Promise<SiteData> => basePath().then((base) => request<SiteData>(`${base}/site`)),
  fetchShowcase: (): Promise<ShowcaseData> => basePath().then((base) => request<ShowcaseData>(`${base}/showcase`)),
  submitReservationRequest: (body: ReservationRequestBody): Promise<ReservationRequestResult> =>
    basePath().then((base) => request<ReservationRequestResult>(`${base}/reservation-requests`, { method: 'POST', body })),
  registerGuest: (body: RegisterGuestBody): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests`, { method: 'POST', body })),
  loginGuest: (body: LoginGuestBody): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests/login`, { method: 'POST', body })),
  logoutGuest: (): Promise<void> => basePath().then((base) => request<void>(`${base}/guests/logout`, { method: 'POST' })),
  fetchGuest: (): Promise<GuestMe> => basePath().then((base) => request<GuestMe>(`${base}/guests/me`)),
  claimReservation: (token: string): Promise<{ code: string }> =>
    basePath().then((base) => request<{ code: string }>(`${base}/guests/me/reservations/claim`, { method: 'POST', body: { token } })),
  fetchGuestReservations: (): Promise<GuestReservation[]> =>
    basePath().then((base) => request<GuestReservation[]>(`${base}/guests/me/reservations`)),
};
