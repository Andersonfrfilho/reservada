// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveTenantSlug } from '../lib/tenant';
import { request } from './request';
import type { WelcomeBody } from '../lib/welcome';
import type { GuestInvoice, GuestOrder, GuestPayment, GuestSecurityDeposit, SecurityDepositTerm, GuestSuggestion, SuggestionPreviewBody, ChangePhoneResult, PhoneVerificationStart, DeletionRequestState, LegalPageData, LegalPageKind, BookedRange, CouponCheck, StayQuoteBody, StayQuoteView, CouponGrant, CouponLeadBody, PublicCampaign, CompanyLookup, GuestCompanion, GuestCompanionBody, GuestMe, GuestReservation, RescheduleBody, RescheduleOptions, RescheduleResult, RescheduleState, MenuSections, PublicBusinessHours, QuoteRequestBody, SiteBookingResult, StayOrderBody, TableBookingBody, ReservationRequestBody, ReservationRequestResult, ShowcaseData, SiteData, VisitRequestBody, VisitRequestResult } from './types';

import type { CompanionHistoryEntry } from '../../../api/src/shared/booking/companionHistory';
import type { StayCalendar } from '../../../api/src/shared/booking/stayRules.types';

const basePath = async (): Promise<string> => `/v1/public/${await resolveTenantSlug()}`;

export type RegisterGuestBody = { name: string; phone: string; cpf: string; email: string; password: string };
export type LoginGuestBody = { identifier: string; password: string };
export type PasswordSetupBody = { phone: string; cpf: string; password: string; email: string };
export type PasswordResetBody = { token: string; password: string };

// The card typed on the site: sent once, straight to the server that hands it to the provider; never kept by the site.
export type CardPaymentBody = {
  readonly purpose?: string; readonly token?: string; readonly email?: string; readonly saveCard?: boolean; readonly document: string; readonly postalCode: string; readonly addressNumber: string;
  readonly card: { readonly holderName: string; readonly number: string; readonly expiryMonth: string; readonly expiryYear: string; readonly cvv: string };
};
// Only the summary of a saved card ever reaches the site: brand, last 4 digits and expiry, never the token.
export type SavedCard = { readonly id: string; readonly brand: string; readonly last4: string; readonly expiryMonth: number; readonly expiryYear: number; readonly isDefault: boolean; readonly isExpired: boolean };
export type CardPaymentResult = { readonly outcome: 'approved' | 'analysis'; readonly savedCard?: SavedCard | null };
export type SavedCardPaymentBody = { readonly savedCardId: string; readonly purpose?: string; readonly token?: string };

export const publicApi = {
  payCardWithToken: (code: string, body: CardPaymentBody): Promise<CardPaymentResult> =>
    basePath().then((base) => request<CardPaymentResult>(`${base}/reservation-requests/${encodeURIComponent(code)}/payment/card`, { method: 'POST', body })),
  payCardAsGuest: (code: string, body: CardPaymentBody): Promise<CardPaymentResult> =>
    basePath().then((base) => request<CardPaymentResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/card`, { method: 'POST', body })),
  paySavedCardWithToken: (code: string, body: SavedCardPaymentBody): Promise<CardPaymentResult> =>
    basePath().then((base) => request<CardPaymentResult>(`${base}/reservation-requests/${encodeURIComponent(code)}/payment/saved-card`, { method: 'POST', body })),
  paySavedCardAsGuest: (code: string, body: SavedCardPaymentBody): Promise<CardPaymentResult> =>
    basePath().then((base) => request<CardPaymentResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/saved-card`, { method: 'POST', body })),
  fetchSavedCards: (): Promise<SavedCard[]> => basePath().then((base) => request<SavedCard[]>(`${base}/guests/me/cards`)),
  setDefaultSavedCard: (cardId: string): Promise<SavedCard> =>
    basePath().then((base) => request<SavedCard>(`${base}/guests/me/cards/${encodeURIComponent(cardId)}/default`, { method: 'PUT' })),
  removeSavedCard: (cardId: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/cards/${encodeURIComponent(cardId)}`, { method: 'DELETE' })),
  fetchSite: (): Promise<SiteData> => basePath().then((base) => request<SiteData>(`${base}/site`)),
  fetchCampaign: (): Promise<PublicCampaign | null> => basePath().then((base) => request<PublicCampaign | null>(`${base}/campaign`)),
  requestCoupon: (body: CouponLeadBody): Promise<CouponGrant> =>
    basePath().then((base) => request<CouponGrant>(`${base}/campaign/leads`, { method: 'POST', body })),
  validateCoupon: (code: string): Promise<CouponCheck> =>
    basePath().then((base) => request<CouponCheck>(`${base}/coupons/validate`, { method: 'POST', body: { code } })),
  fetchStayQuote: (body: StayQuoteBody): Promise<StayQuoteView> =>
    basePath().then((base) => request<StayQuoteView>(`${base}/quotes`, { method: 'POST', body })),
  createAttribution: (body: Record<string, string | undefined>): Promise<{ readonly code: string }> =>
    basePath().then((base) => request<{ code: string }>(`${base}/attributions`, { method: 'POST', body })),
  fetchShowcase: (): Promise<ShowcaseData> => basePath().then((base) => request<ShowcaseData>(`${base}/showcase`)),
  submitReservationRequest: (body: ReservationRequestBody): Promise<ReservationRequestResult> =>
    basePath().then((base) => request<ReservationRequestResult>(`${base}/reservation-requests`, { method: 'POST', body })),
  fetchReservationRequestStatus: (params: { readonly code: string; readonly token: string }): Promise<{ readonly status: string; readonly paymentState: string }> =>
    basePath().then((base) => request<{ status: string; paymentState: string }>(`${base}/reservation-requests/${encodeURIComponent(params.code)}/status?token=${encodeURIComponent(params.token)}`)),
  submitQuoteRequest: (body: QuoteRequestBody): Promise<ReservationRequestResult> =>
    basePath().then((base) => request<ReservationRequestResult>(`${base}/quote-requests`, { method: 'POST', body })),
  submitVisitRequest: (body: VisitRequestBody): Promise<VisitRequestResult> =>
    basePath().then((base) => request<VisitRequestResult>(`${base}/visit-requests`, { method: 'POST', body })),
  submitTableBooking: (body: TableBookingBody): Promise<SiteBookingResult> =>
    basePath().then((base) => request<SiteBookingResult>(`${base}/table-bookings`, { method: 'POST', body })),
  submitStayOrder: (body: StayOrderBody): Promise<SiteBookingResult> =>
    basePath().then((base) => request<SiteBookingResult>(`${base}/guests/me/orders`, { method: 'POST', body })),
  fetchBusinessHours: (params: { readonly from: string; readonly to: string }): Promise<PublicBusinessHours> =>
    basePath().then((base) => request<PublicBusinessHours>(`${base}/business-hours?from=${params.from}&to=${params.to}`)),
  fetchMenu: (params: { readonly date: string; readonly time: string }): Promise<MenuSections> =>
    basePath().then((base) => request<MenuSections>(`${base}/menu?date=${params.date}&time=${params.time}`)),
  fetchBookedRanges: (params: { readonly packageId: string; readonly from: string; readonly to: string }): Promise<{ readonly ranges: readonly BookedRange[] }> =>
    basePath().then((base) => request<{ ranges: readonly BookedRange[] }>(`${base}/packages/${encodeURIComponent(params.packageId)}/booked-dates?from=${params.from}&to=${params.to}`)),
  fetchExchangeRates: (): Promise<unknown> => basePath().then((base) => request<unknown>(`${base}/exchange-rates`)),
  fetchStayCalendar: (): Promise<StayCalendar> => basePath().then((base) => request<StayCalendar>(`${base}/stay-calendar`)),
  fetchOccupiedPackageIds: (params: { readonly from: string; readonly to: string }): Promise<{ readonly packageIds: readonly string[] }> =>
    basePath().then((base) => request<{ packageIds: readonly string[] }>(`${base}/occupied-packages?from=${params.from}&to=${params.to}`)),
  registerGuest: (body: RegisterGuestBody): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests`, { method: 'POST', body })),
  loginGuest: (body: LoginGuestBody): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests/login`, { method: 'POST', body })),
  setupGuestPassword: (body: PasswordSetupBody): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests/password-setup`, { method: 'POST', body })),
  confirmGuestEmail: (token: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/email/confirm`, { method: 'POST', body: { token } })),
  optOutPostSale: (token: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/post-sale/opt-out`, { method: 'POST', body: { token } })),
  resendGuestEmailConfirmation: (): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/email/resend`, { method: 'POST' })),
  requestGuestPasswordReset: (email: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/password-reset/request`, { method: 'POST', body: { email } })),
  requestGuestPasswordLink: (identifier: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/password-link/request`, { method: 'POST', body: { identifier } })),
  confirmGuestPasswordReset: (body: PasswordResetBody): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/password-reset/confirm`, { method: 'POST', body })),
  logoutGuest: (): Promise<void> => basePath().then((base) => request<void>(`${base}/guests/logout`, { method: 'POST' })),
  updateGuestName: (name: string): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests/me`, { method: 'PATCH', body: { name } })),
  changeGuestPassword: (body: { readonly currentPassword: string; readonly newPassword: string }): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/password`, { method: 'POST', body })),
  requestGuestEmailChange: (body: { readonly currentPassword: string; readonly newEmail: string }): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/email/change`, { method: 'POST', body })),
  confirmGuestEmailChange: (token: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/email/change/confirm`, { method: 'POST', body: { token } })),
  changeGuestPhone: (body: { readonly currentPassword: string; readonly phone: string; readonly cpf: string }): Promise<ChangePhoneResult> =>
    basePath().then((base) => request<ChangePhoneResult>(`${base}/guests/me/phone`, { method: 'POST', body })),
  startGuestPhoneVerification: (): Promise<PhoneVerificationStart> =>
    basePath().then((base) => request<PhoneVerificationStart>(`${base}/guests/me/phone/verification`, { method: 'POST' })),
  verifyGuestPhone: (code: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/phone/verify`, { method: 'POST', body: { code } })),
  fetchGuest: (): Promise<GuestMe> => basePath().then((base) => request<GuestMe>(`${base}/guests/me`)),
  claimReservation: (token: string): Promise<{ code: string }> =>
    basePath().then((base) => request<{ code: string }>(`${base}/guests/me/reservations/claim`, { method: 'POST', body: { token } })),
  fetchRescheduleStates: (): Promise<Record<string, RescheduleState>> =>
    basePath().then((base) => request<Record<string, RescheduleState>>(`${base}/guests/me/reschedule-states`)),
  fetchRescheduleOptions: (code: string): Promise<RescheduleOptions> =>
    basePath().then((base) => request<RescheduleOptions>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/reschedule`)),
  submitReschedule: (code: string, body: RescheduleBody): Promise<RescheduleResult> =>
    basePath().then((base) => request<RescheduleResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/reschedule`, { method: 'POST', body })),
  lookupCompany: (cnpj: string): Promise<CompanyLookup> =>
    basePath().then((base) => request<CompanyLookup>(`${base}/company-lookup/${encodeURIComponent(cnpj)}`)),
  previewSuggestions: (body: SuggestionPreviewBody): Promise<GuestSuggestion[]> =>
    basePath().then((base) => request<GuestSuggestion[]>(`${base}/suggestions/preview`, { method: 'POST', body })),
  fetchSecurityDepositTerm: (): Promise<SecurityDepositTerm | null> => basePath().then((base) => request<SecurityDepositTerm | null>(`${base}/security-deposit-term`)),
  fetchReservationSecurityDeposit: (code: string): Promise<GuestSecurityDeposit> =>
    basePath().then((base) => request<GuestSecurityDeposit>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/security-deposit`)),
  acceptSecurityDepositTerm: (code: string, termVersion: string): Promise<GuestSecurityDeposit> =>
    basePath().then((base) => request<GuestSecurityDeposit>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/security-deposit/acceptance`, { method: 'POST', body: { termVersion } })),
  issueReservationBoleto: (code: string, cpf: string): Promise<GuestPayment> =>
    basePath().then((base) => request<GuestPayment>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/boleto`, { method: 'POST', body: { cpf } })),
  fetchReservationPayment: (code: string): Promise<GuestPayment> =>
    basePath().then((base) => request<GuestPayment>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment`)),
  fetchReservationSuggestions: (code: string): Promise<GuestSuggestion[]> =>
    basePath().then((base) => request<GuestSuggestion[]>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/suggestions`)),
  setOffersConsent: (isAccepted: boolean): Promise<GuestMe> =>
    basePath().then((base) => request<GuestMe>(`${base}/guests/me/offers-consent`, { method: 'PUT', body: { isAccepted } })),
  fetchGuestWelcome: (code: string): Promise<WelcomeBody & { readonly offersConsent?: boolean }> =>
    basePath().then((base) => request<WelcomeBody & { readonly offersConsent?: boolean }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/welcome`)),
  saveGuestWelcome: (code: string, welcome: WelcomeBody & { readonly offersConsent?: boolean }): Promise<WelcomeBody> =>
    basePath().then((base) => request<WelcomeBody>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/welcome`, { method: 'PUT', body: welcome })),
  fetchGuestCompanions: (code: string): Promise<GuestCompanion[]> =>
    basePath().then((base) => request<GuestCompanion[]>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/companions`)),
  fetchCompanionHistory: (): Promise<CompanionHistoryEntry[]> =>
    basePath().then((base) => request<CompanionHistoryEntry[]>(`${base}/guests/me/companions-history`)),
  saveGuestCompanions: (code: string, companions: readonly GuestCompanionBody[]): Promise<GuestCompanion[]> =>
    basePath().then((base) => request<GuestCompanion[]>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/companions`, { method: 'PUT', body: { companions } })),
  fetchLegalPage: (kind: LegalPageKind): Promise<LegalPageData> =>
    basePath().then((base) => request<LegalPageData>(`${base}/legal-pages/${kind}`)),
  fetchDeletionRequest: (): Promise<DeletionRequestState> =>
    basePath().then((base) => request<DeletionRequestState>(`${base}/guests/me/data-deletion-request`)),
  requestDeletion: (): Promise<DeletionRequestState> =>
    basePath().then((base) => request<DeletionRequestState>(`${base}/guests/me/data-deletion-request`, { method: 'POST' })),
  fetchPushPublicKey: (): Promise<{ readonly key: string | null }> => basePath().then((base) => request<{ key: string | null }>(`${base}/push/vapid-public-key`)),
  registerPushDevice: (subscription: string): Promise<unknown> =>
    basePath().then((base) => request<unknown>(`${base}/guests/me/push-devices`, { method: 'POST', body: { subscription } })),
  startGuestChat: (): Promise<{ readonly sessionId: string }> => basePath().then((base) => request<{ sessionId: string }>(`${base}/guests/me/chat-session`, { method: 'POST' })),
  fetchGuestInvoices: (code: string): Promise<GuestInvoice[]> => basePath().then((base) => request<GuestInvoice[]>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/invoices`)),
  fetchGuestOrders: (): Promise<GuestOrder[]> => basePath().then((base) => request<GuestOrder[]>(`${base}/guests/me/orders`)),
  fetchGuestReservations: (): Promise<GuestReservation[]> =>
    basePath().then((base) => request<GuestReservation[]>(`${base}/guests/me/reservations`)),
};
