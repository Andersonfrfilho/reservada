// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { resolveTenantSlug } from '../lib/tenant';
import { downloadInvoiceFile } from './invoiceDownload';
import { request } from './request';
import type { WelcomeBody } from '../lib/welcome';
import type { GuestGoogleCalendar, GuestInvoice, CancellationOptions, CancellationRequest, GuestOrder, GuestPayment, OrderPayMethod, OrderPayment, GuestSecurityDeposit, SecurityDepositTerm, GuestSuggestion, SuggestionPreviewBody, ChangePhoneResult, PhoneVerificationStart, DeletionRequestState, LegalPageData, LegalPageKind, BookedRange, CouponCheck, CouponEligibility, CouponEligibilityBody, StayQuoteBody, StayQuoteView, CouponGrant, CouponLeadBody, PublicCampaign, CompanyLookup, GuestCompanion, GuestCompanionBody, GuestMe, GuestReservation, RescheduleBody, RescheduleOptions, RescheduleResult, RescheduleState, MenuSections, PublicBusinessHours, QuoteRequestBody, SiteBookingResult, StayOrderBody, TableBookingBody, ReservationRequestBody, ReservationRequestResult, PaymentLinkView, ShowcaseData, SiteData, VisitRequestBody, VisitRequestResult } from './types';

import type { CompanionHistoryEntry } from '../../../api/src/shared/booking/companionHistory';
import type { StayCalendar } from '../../../api/src/shared/booking/stayRules.types';

const basePath = async (): Promise<string> => `/v1/public/${await resolveTenantSlug()}`;

export type RegisterGuestBody = { name: string; phone: string; cpf: string; email: string; password: string };
export type LoginGuestBody = { identifier: string; password: string };
export type PasswordSetupBody = { phone: string; cpf: string; password: string; email: string };
export type PasswordResetBody = { token: string; password: string };

// Only the summary of a saved card ever reaches the site: brand, last 4 digits and expiry, never the token.
export type SavedCard = { readonly id: string; readonly brand: string; readonly last4: string; readonly expiryMonth: number; readonly expiryYear: number; readonly isDefault: boolean; readonly isExpired: boolean };
// `action`: the bank asks the guest to authenticate (3-D Secure); the browser finishes it with this client secret.
export type CardPaymentResult = { readonly outcome: 'approved' | 'analysis' } | { readonly outcome: 'action'; readonly clientSecret: string };
// Who pays: right after the hold (the status token, plus the guest's session for a saved card) or the signed-in guest in "Minha conta".
export type CardPayer = { readonly mode: 'token'; readonly code: string; readonly token: string } | { readonly mode: 'guest'; readonly code: string };
export type PostalCodeLookup = { readonly status: 'found'; readonly street: string; readonly district: string; readonly city: string; readonly state: string } | { readonly status: 'not-found' | 'unavailable' };
export type PayMethod = 'pix' | 'card' | 'boleto';
export type PaymentMethodOptions = { readonly current: PayMethod | null; readonly allowed: readonly PayMethod[]; readonly changesLeft: number };
export type BoletoPayer = { readonly kind: 'person' } | { readonly kind: 'company'; readonly cnpjMasked: string; readonly legalName: string | null; readonly address: BoletoAddress | null };
export type BillingProfile = { readonly hasCpf: boolean; readonly cpfMasked: string | null; readonly address: BoletoAddress | null; readonly consentedAt: string | null };
// The card typed on our own form and paid through Asaas, with installments: sent once, straight to the server that hands it to the provider; never kept by the site.
export type AsaasCardPaymentBody = {
  readonly purpose?: string; readonly token?: string; readonly captchaToken?: string; readonly email?: string; readonly saveCard?: boolean; readonly installments?: number; readonly document: string; readonly postalCode: string; readonly addressNumber: string;
  readonly card: { readonly holderName: string; readonly number: string; readonly expiryMonth: string; readonly expiryYear: string; readonly cvv: string };
};
export type AsaasSavedCardPaymentBody = { readonly savedCardId: string; readonly purpose?: string; readonly token?: string; readonly installments?: number };
export type AsaasCardPaymentResult = { readonly outcome: 'approved' | 'analysis'; readonly installments: number; readonly savedCard?: SavedCard | null };
export type BoletoAddress = { readonly postalCode: string; readonly street: string; readonly number: string; readonly complement?: string; readonly district?: string; readonly city: string; readonly state: string };

const cardPaymentBase = (base: string, payer: CardPayer): string => (payer.mode === 'token'
  ? `${base}/reservation-requests/${encodeURIComponent(payer.code)}/payment`
  : `${base}/guests/me/reservations/${encodeURIComponent(payer.code)}/payment`);
const cardPaymentBody = (payer: CardPayer, purpose: string | undefined): { readonly token?: string; readonly purpose?: string } =>
  ({ ...(payer.mode === 'token' ? { token: payer.token } : {}), ...(purpose === undefined ? {} : { purpose }) });

export const publicApi = {
  // Before Stripe's form confirms: ask the server to keep the card that is about to be typed (signed-in guest, own reservation only).
  prepareCardSaving: (payer: CardPayer, purpose?: string): Promise<{ readonly isPrepared: true }> =>
    basePath().then((base) => request<{ isPrepared: true }>(`${cardPaymentBase(base, payer)}/card/save`, { method: 'POST', body: cardPaymentBody(payer, purpose) })),
  // After Stripe said yes: register the kept card in the guest's list.
  rememberCard: (payer: CardPayer, purpose?: string): Promise<{ readonly savedCard: SavedCard | null }> =>
    basePath().then((base) => request<{ savedCard: SavedCard | null }>(`${cardPaymentBase(base, payer)}/card/remember`, { method: 'POST', body: cardPaymentBody(payer, purpose) })),
  paySavedCard: (payer: CardPayer, savedCardId: string, purpose?: string): Promise<CardPaymentResult> =>
    basePath().then((base) => request<CardPaymentResult>(`${cardPaymentBase(base, payer)}/saved-card`, { method: 'POST', body: { ...cardPaymentBody(payer, purpose), savedCardId } })),
  fetchSavedCards: (provider?: 'stripe' | 'asaas'): Promise<SavedCard[]> => basePath().then((base) => request<SavedCard[]>(`${base}/guests/me/cards${provider === undefined ? '' : `?provider=${provider}`}`)),
  payAsaasCardWithToken: (code: string, body: AsaasCardPaymentBody): Promise<AsaasCardPaymentResult> =>
    basePath().then((base) => request<AsaasCardPaymentResult>(`${base}/reservation-requests/${encodeURIComponent(code)}/payment/asaas-card`, { method: 'POST', body })),
  payAsaasCardAsGuest: (code: string, body: AsaasCardPaymentBody): Promise<AsaasCardPaymentResult> =>
    basePath().then((base) => request<AsaasCardPaymentResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/asaas-card`, { method: 'POST', body })),
  payAsaasSavedCardWithToken: (code: string, body: AsaasSavedCardPaymentBody): Promise<AsaasCardPaymentResult> =>
    basePath().then((base) => request<AsaasCardPaymentResult>(`${base}/reservation-requests/${encodeURIComponent(code)}/payment/asaas-saved-card`, { method: 'POST', body })),
  payAsaasSavedCardAsGuest: (code: string, body: AsaasSavedCardPaymentBody): Promise<AsaasCardPaymentResult> =>
    basePath().then((base) => request<AsaasCardPaymentResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/asaas-saved-card`, { method: 'POST', body })),
  setDefaultSavedCard: (cardId: string): Promise<SavedCard> =>
    basePath().then((base) => request<SavedCard>(`${base}/guests/me/cards/${encodeURIComponent(cardId)}/default`, { method: 'PUT' })),
  removeSavedCard: (cardId: string): Promise<void> =>
    basePath().then((base) => request<void>(`${base}/guests/me/cards/${encodeURIComponent(cardId)}`, { method: 'DELETE' })),
  fetchSite: (): Promise<SiteData> => basePath().then((base) => request<SiteData>(`${base}/site`)),
  fetchCampaign: (): Promise<PublicCampaign | null> => basePath().then((base) => request<PublicCampaign | null>(`${base}/campaign`)),
  requestCoupon: (body: CouponLeadBody): Promise<CouponGrant> =>
    basePath().then((base) => request<CouponGrant>(`${base}/campaign/leads`, { method: 'POST', body })),
  checkCouponEligibility: (body: CouponEligibilityBody): Promise<CouponEligibility> =>
    basePath().then((base) => request<CouponEligibility>(`${base}/campaign/eligibility`, { method: 'POST', body })),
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
  // The payment page of the link sent by e-mail or chat: the signed token in the link is the only key (no login).
  fetchPaymentLink: (params: { readonly code: string; readonly token: string }): Promise<PaymentLinkView> =>
    basePath().then((base) => request<PaymentLinkView>(`${base}/payment-links/${encodeURIComponent(params.code)}?token=${encodeURIComponent(params.token)}`)),
  submitQuoteRequest: (body: QuoteRequestBody): Promise<ReservationRequestResult> =>
    basePath().then((base) => request<ReservationRequestResult>(`${base}/quote-requests`, { method: 'POST', body })),
  submitVisitRequest: (body: VisitRequestBody): Promise<VisitRequestResult> =>
    basePath().then((base) => request<VisitRequestResult>(`${base}/visit-requests`, { method: 'POST', body })),
  submitTableBooking: (body: TableBookingBody): Promise<SiteBookingResult> =>
    basePath().then((base) => request<SiteBookingResult>(`${base}/table-bookings`, { method: 'POST', body })),
  submitStayOrder: (body: StayOrderBody): Promise<SiteBookingResult> =>
    basePath().then((base) => request<SiteBookingResult>(`${base}/guests/me/orders`, { method: 'POST', body })),
  // The online payment of a dish order: read where it stands, pay now with Pix or card (makes the charge), or go back to paying at the restaurant.
  fetchOrderPayment: (code: string): Promise<OrderPayment> =>
    basePath().then((base) => request<OrderPayment>(`${base}/guests/me/orders/${encodeURIComponent(code)}/payment`)),
  payOrderOnline: (code: string, method: OrderPayMethod): Promise<OrderPayment> =>
    basePath().then((base) => request<OrderPayment>(`${base}/guests/me/orders/${encodeURIComponent(code)}/payment`, { method: 'POST', body: { method } })),
  payOrderOnSite: (code: string): Promise<OrderPayment> =>
    basePath().then((base) => request<OrderPayment>(`${base}/guests/me/orders/${encodeURIComponent(code)}/payment/on-site`, { method: 'POST', body: {} })),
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
  uploadGuestPhoto: (photo: Blob): Promise<GuestMe> => {
    const form = new FormData();
    form.append('file', photo, 'foto.jpg');
    return basePath().then((base) => request<GuestMe>(`${base}/guests/me/photo`, { method: 'PUT', body: form }));
  },
  removeGuestPhoto: (): Promise<GuestMe> => basePath().then((base) => request<GuestMe>(`${base}/guests/me/photo`, { method: 'DELETE' })),
  fetchGuest: (): Promise<GuestMe> => basePath().then((base) => request<GuestMe>(`${base}/guests/me`)),
  claimReservation: (token: string): Promise<{ code: string }> =>
    basePath().then((base) => request<{ code: string }>(`${base}/guests/me/reservations/claim`, { method: 'POST', body: { token } })),
  fetchRescheduleStates: (): Promise<Record<string, RescheduleState>> =>
    basePath().then((base) => request<Record<string, RescheduleState>>(`${base}/guests/me/reschedule-states`)),
  fetchRescheduleOptions: (code: string): Promise<RescheduleOptions> =>
    basePath().then((base) => request<RescheduleOptions>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/reschedule`)),
  submitReschedule: (code: string, body: RescheduleBody): Promise<RescheduleResult> =>
    basePath().then((base) => request<RescheduleResult>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/reschedule`, { method: 'POST', body })),
  // The address of a CEP (street data only; nothing of the guest). `not-found`/`unavailable` leave the fields to be typed.
  lookupPostalCode: (postalCode: string): Promise<PostalCodeLookup> =>
    basePath().then((base) => request<PostalCodeLookup>(`${base}/postal-code/${encodeURIComponent(postalCode)}`)),
  lookupCompany: (cnpj: string): Promise<CompanyLookup> =>
    basePath().then((base) => request<CompanyLookup>(`${base}/company-lookup/${encodeURIComponent(cnpj)}`)),
  previewSuggestions: (body: SuggestionPreviewBody): Promise<GuestSuggestion[]> =>
    basePath().then((base) => request<GuestSuggestion[]>(`${base}/suggestions/preview`, { method: 'POST', body })),
  fetchSecurityDepositTerm: (): Promise<SecurityDepositTerm | null> => basePath().then((base) => request<SecurityDepositTerm | null>(`${base}/security-deposit-term`)),
  fetchReservationSecurityDeposit: (code: string): Promise<GuestSecurityDeposit> =>
    basePath().then((base) => request<GuestSecurityDeposit>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/security-deposit`)),
  acceptSecurityDepositTerm: (code: string, termVersion: string): Promise<GuestSecurityDeposit> =>
    basePath().then((base) => request<GuestSecurityDeposit>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/security-deposit/acceptance`, { method: 'POST', body: { termVersion } })),
  fetchBillingProfile: (): Promise<BillingProfile> => basePath().then((base) => request<BillingProfile>(`${base}/guests/me/billing-profile`)),
  saveBillingProfile: (body: { readonly cpf?: string; readonly address?: BoletoAddress }): Promise<BillingProfile> =>
    basePath().then((base) => request<BillingProfile>(`${base}/guests/me/billing-profile`, { method: 'PUT', body: { ...body, acceptsStorage: true } })),
  // 404 = the company (or the server) does not offer it: the card stays out of the page.
  fetchGoogleCalendar: (): Promise<GuestGoogleCalendar> => basePath().then((base) => request<GuestGoogleCalendar>(`${base}/guests/me/google-calendar`)),
  startGoogleCalendarConnection: (): Promise<{ readonly url: string }> => basePath().then((base) => request<{ readonly url: string }>(`${base}/guests/me/google-calendar`, { method: 'POST' })),
  disconnectGoogleCalendar: (): Promise<void> => basePath().then((base) => request<void>(`${base}/guests/me/google-calendar`, { method: 'DELETE' })),
  reprocessGoogleCalendar: (): Promise<{ readonly retried: number }> => basePath().then((base) => request<{ readonly retried: number }>(`${base}/guests/me/google-calendar/reprocess`, { method: 'POST' })),
  retryGoogleCalendarJob: (jobId: string): Promise<{ readonly retried: number }> => basePath().then((base) => request<{ readonly retried: number }>(`${base}/guests/me/google-calendar/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' })),
  removeBillingProfile: (): Promise<BillingProfile> => basePath().then((base) => request<BillingProfile>(`${base}/guests/me/billing-profile`, { method: 'DELETE' })),
  // Who pays the boleto by default: a company's CNPJ and address when the reservation was made in a company's name.
  fetchBoletoPayer: (code: string): Promise<BoletoPayer> => basePath().then((base) => request<BoletoPayer>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/boleto-payer`)),
  // Without `cpf`/`address` the server uses the ones kept on the account; `saveProfile` asks it to keep what was typed (only the account's own CPF is ever kept).
  issueReservationBoleto: (code: string, payerData: { readonly cpf?: string; readonly address?: BoletoAddress; readonly saveProfile?: boolean; readonly captchaToken?: string }): Promise<GuestPayment> =>
    basePath().then((base) => request<GuestPayment>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/boleto`, { method: 'POST', body: payerData })),
  // A pre-reservation still without a charge becomes a hold with its payment (same conversion the team does), then the payment is read as usual.
  fetchPaymentMethodOptions: (code: string): Promise<PaymentMethodOptions> =>
    basePath().then((base) => request<PaymentMethodOptions>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/methods`)),
  changePaymentMethod: (code: string, paymentMethod: PayMethod): Promise<{ readonly code: string; readonly paymentMethod: PayMethod }> =>
    basePath().then((base) => request<{ readonly code: string; readonly paymentMethod: PayMethod }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/method`, { method: 'PUT', body: { paymentMethod } })),
  startReservationPayment: (code: string, paymentMethod?: 'pix' | 'card' | 'boleto'): Promise<{ readonly code: string; readonly status: string }> =>
    basePath().then((base) => request<{ readonly code: string; readonly status: string }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/payment/start`, { method: 'POST', body: paymentMethod ? { paymentMethod } : {} })),
  // The guest gives up a reservation that has no payment yet; with money on it the server refuses (409) and the guest talks to the team.
  cancelUnpaidReservation: (code: string): Promise<{ readonly code: string; readonly status: string }> =>
    basePath().then((base) => request<{ readonly code: string; readonly status: string }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/cancel`, { method: 'POST', body: {} })),
  // The notes of the guest's own reservation (BOLA on the server) and the CPF the guest gives so the waiting ones go out.
  fetchReservationInvoices: (code: string): Promise<readonly GuestInvoice[]> =>
    basePath().then((base) => request<readonly GuestInvoice[]>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/invoices`)),
  downloadInvoiceFile: (params: { readonly code: string; readonly invoiceId: string; readonly kind: 'pdf' | 'xml'; readonly number: string | null }): Promise<void> =>
    basePath().then((base) => downloadInvoiceFile({
      url: `${base}/guests/me/reservations/${encodeURIComponent(params.code)}/invoices/${encodeURIComponent(params.invoiceId)}/${params.kind}`,
      fileName: `nfse-${params.number ?? params.invoiceId}.${params.kind}`,
    })),
  giveFiscalDocument: (cpf: string): Promise<{ readonly resumed: number }> =>
    basePath().then((base) => request<{ readonly resumed: number }>(`${base}/guests/me/fiscal-document`, { method: 'POST', body: { cpf } })),
  // A paid reservation: the options (deadline, refund by the company's rules, other dates) and the request itself; the team decides.
  fetchCancellationOptions: (code: string): Promise<{ readonly options: CancellationOptions; readonly request: CancellationRequest | null }> =>
    basePath().then((base) => request<{ readonly options: CancellationOptions; readonly request: CancellationRequest | null }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/cancellation`)),
  requestCancellation: (code: string, reason: string): Promise<{ readonly request: CancellationRequest }> =>
    basePath().then((base) => request<{ readonly request: CancellationRequest }>(`${base}/guests/me/reservations/${encodeURIComponent(code)}/cancellation`, { method: 'POST', body: { reason } })),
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
  fetchGuestOrders: (): Promise<GuestOrder[]> => basePath().then((base) => request<GuestOrder[]>(`${base}/guests/me/orders`)),
  fetchGuestReservations: (): Promise<GuestReservation[]> =>
    basePath().then((base) => request<GuestReservation[]>(`${base}/guests/me/reservations`)),
};
