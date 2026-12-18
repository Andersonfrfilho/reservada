// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import type { CaptchaVerifier } from '@/infra/http/captcha';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { environment } from '@/config/environment';
import { buildPaymentStatusToken } from '@/modules/payments/paymentStatusToken';
import { buildGuestSuggestionsRoutes } from '@/modules/suggestions/suggestions.routes';
import type { SuggestionRulesService } from '@/modules/suggestions/suggestionRules.service';
import type { CampaignSiteService } from '@/modules/campaigns/campaignSite.service';
import { marketingFieldsShape, splitMarketing } from '@/modules/marketing/marketingFields.schema';
import type { SiteConversionRecorder } from '@/modules/marketing/siteConversionRecorder';
import { MARKETING_EVENT } from '@/modules/tenants/shared/marketingEvents.constant';
import { billingRequestSchema } from '@/modules/reservations/reservationBilling.types';
import type { ReservationBillingService } from '@/modules/reservations/reservationBilling.service';
import { prepareCompanions } from '@/modules/reservations/reservationCompanion.rules';
import { companionInputSchema, MAXIMUM_COMPANIONS } from '@/modules/reservations/reservationCompanion.types';
import type { ReservationCompanionsService } from '@/modules/reservations/reservationCompanions.service';
import type { ReservationRescheduleService } from '@/modules/reservations/reservationReschedule.service';
import { babyFields, welcomeFields } from '@/modules/reservations/reservationWelcome.schema';
import { assertPackageChosen } from '@/modules/reservations/packageChoice';
import { ignoreWelcomeAnswers } from '@/modules/reservations/welcomeSurprise';
import { reservationInputSchema } from '@/modules/reservations/reservations.routes';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import type { SiteBookingsService } from '@/modules/reservations/siteBookings.service';
import type { ReservationClaimsService } from './reservationClaims.service';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { isPublicTableBookingEnabled } from '@/modules/reservations/tableBookingHours';
import { NotFoundError, UnauthenticatedError, ValidationError } from '@/shared/errors/AppError';
import { resolveParty } from '@/shared/booking/party';
import { isValidCpf } from '@/shared/text/cpf';
import { normalizePersonName } from '@adatechnology/document-intake';
import { isValidIsoDate } from '@/shared/time/dates';
import { readLocalClock } from '@/shared/time/dates';
import { readRequestLocale } from '@/shared/i18n/requestLocale';

import type { GuestActivationService } from './guestActivation.service';
import { buildGuestAuthRoutes } from './guestAuth.routes';
import { buildGuestBillingProfileRoutes } from './guestBillingProfile.routes';
import type { GuestBillingProfileService } from './guestBillingProfile.service';
import { buildGuestPhotoRoutes } from './guestPhoto.routes';
import type { GuestPhotoService } from './guestPhoto.service';
import { buildGuestAccountSelfServiceRoutes, type GuestAccountSelfServiceRoutesDependencies } from './guestAccountSelfService.routes';
import type { GuestPasswordAuthService } from './guestPasswordAuth.service';
import { buildDataDeletionRoutes } from './dataDeletion.routes';
import type { GuestCancellationService } from '@/modules/reservations/guestCancellation.service';
import { buildGuestCancellationRoutes } from '@/modules/reservations/guestCancellation.routes';
import { buildGuestPayPendingRoutes } from './guestPayPending.routes';
import { buildGuestPaymentMethodRoutes } from './guestPaymentMethod.routes';
import type { PaymentMethodChangeService } from '@/modules/reservations/paymentMethodChange.service';
import { buildGuestOrderPaymentRoutes } from '@/modules/payments/orderPayment.routes';
import type { OrderPaymentService } from '@/modules/payments/orderPayment.service';
import { buildGuestReservationChargeRoutes } from '@/modules/payments/reservationCharge.routes';
import { buildAsaasCardPaymentRoutes } from '@/modules/payments/cardPayment/asaasCardPayment.routes';
import type { AsaasCardPaymentService } from '@/modules/payments/cardPayment/asaasCardPayment.service';
import { buildCardPaymentRoutes } from '@/modules/payments/cardPayment/cardPayment.routes';
import type { CardPaymentService } from '@/modules/payments/cardPayment/cardPayment.service';
import { buildGuestSecurityDepositRoutes } from '@/modules/securityDeposit/securityDeposit.routes';

import { buildGuestPushRoutes } from './guestPush.routes';
import type { GuestPushService } from './guestPush.service';
import type { SecurityDepositService } from '@/modules/securityDeposit/securityDeposit.service';
import type { ReservationChargeService } from '@/modules/payments/reservationCharge.service';
import type { PlaceHoldService } from '@/modules/reservations/placeHold.service';
import { PAYMENT_METHODS } from '@/shared/booking/paymentTerms';

import type { DataDeletionService } from './dataDeletion.service';
import { buildGuestCompanionsRoutes } from './guestCompanions.routes';
import { buildGuestCompanyLookupRoutes } from './guestCompanyLookup.routes';
import { buildPostalCodeLookupRoutes } from './postalCodeLookup.routes';
import { PostalCodeLookupService } from './postalCodeLookup.service';
import { buildGuestRescheduleRoutes } from './guestReschedule.routes';
import { GUEST_SESSION_COOKIE, GUEST_SESSION_COOKIE_PATH, GUEST_SESSION_TTL_SECONDS, type GuestsService } from './guests.service';

const TAG = 'Público';
// Site booking requests carry no account, so the limit stays per IP (a shared proxy IP can block a whole lodge; watch for 429s).
// Booking requests and the payment status poll count in Postgres, so every instance and every restart see the same total.
const requestLimiter = createPersistentRateLimiter({ scope: 'public.booking-request', limit: 5, windowMs: 10 * 60_000 });
const statusLimiter = createPersistentRateLimiter({ scope: 'public.payment-status', limit: 300, windowMs: 10 * 60_000 });
// Per IP is only a flood guard (many guests can share one proxy IP); the tight limit is per IP + phone, on top of the per-phone lockout.
const accountFloodLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });
const accountLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
const CPF_MESSAGE = 'Informe um CPF válido';
const cpfSchema = z.string().trim().max(20).refine(isValidCpf, CPF_MESSAGE);
const claimLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });

type PartyBody = { readonly guests?: number | undefined; readonly adults?: number | undefined; readonly children?: number | undefined; readonly childrenAges?: readonly number[] | undefined; readonly childrenMonths?: readonly (number | null)[] | undefined; readonly cribsNeeded?: number | undefined };

const reservationRequestSchema = reservationInputSchema.extend({
  guestEmail: z.preprocess((value) => (value === '' ? null : value), z.string().trim().email('E-mail inválido').max(200).nullable().default(null)),
  guestCpf: cpfSchema.optional(),
  // A signed-in guest's CPF for the charge only (the account keeps just a hash): used once by the payment provider, never stored.
  payerCpf: cpfSchema.optional(),
  acceptsPrivacy: z.literal(true, { message: 'É preciso aceitar o uso dos dados para enviar o pedido' }),
  captchaToken: z.string().max(2048).optional(),
  // Separate, unticked-by-default consent to personalised offers; absent = no.
  offersConsent: z.boolean().optional(),
  couponCode: z.preprocess((value) => (value === '' ? undefined : value), z.string().trim().max(40).optional()),
  // Only read when the company takes paid pre-reservations; absent = the first method the quote offers.
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  // Pay the whole total now instead of the deposit; absent = the deposit.
  payInFull: z.boolean().optional(),
  // The security deposit term the guest read and ticked (T3.5): required only when the stay falls inside the cancellation deadline.
  securityDepositTermVersion: z.string().trim().max(64).optional(),
  ...marketingFieldsShape,
  billing: billingRequestSchema.optional(),
  companions: z.array(companionInputSchema).max(MAXIMUM_COMPANIONS).optional(),
});

// A quote asks for a price, not for held dates: the e-mail is optional (the phone is the contact) and a stay still needs both dates.
const quoteRequestSchema = reservationRequestSchema.omit({ paymentMethod: true, payInFull: true, securityDepositTermVersion: true }).extend({ guestEmail: z.string().trim().email('E-mail inválido').max(200).nullable().default(null) });

const MAXIMUM_ORDER_QUANTITY = 50;
const MAXIMUM_TABLE_PEOPLE = 50;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida');
const orderLineSchema = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(MAXIMUM_ORDER_QUANTITY),
  note: z.string().trim().max(200).default(''),
});
const slotFields = {
  date: isoDate,
  time: z.string().regex(TIME_PATTERN, 'Horário inválido'),
  people: z.number().int().min(1, 'Informe quantas pessoas').max(MAXIMUM_TABLE_PEOPLE),
  notes: z.string().trim().max(1000).default(''),
  items: z.array(orderLineSchema).max(40).default([]),
};
const tableBookingSchema = z.object({
  ...slotFields,
  // Adults + children replace `people` (still accepted as a group of adults).
  people: slotFields.people.optional(),
  adults: z.number().int().min(1, 'Informe ao menos um adulto').max(MAXIMUM_TABLE_PEOPLE).optional(),
  children: z.number().int().min(0).max(MAXIMUM_TABLE_PEOPLE).optional(),
  childrenAges: z.array(z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos')).max(MAXIMUM_TABLE_PEOPLE).optional(),
  ...babyFields,
  ...welcomeFields,
  companions: z.array(companionInputSchema).max(MAXIMUM_COMPANIONS).optional(),
  guestName: z.string().trim().min(2, 'Informe o nome').max(120).transform(normalizePersonName),
  guestPhone: z.string().trim().min(8, 'Informe o telefone com DDD').max(30),
  guestEmail: z.preprocess((value) => (value === '' ? null : value), z.string().trim().email('E-mail inválido').max(200).nullable().default(null)),
  guestCpf: cpfSchema.optional(),
  acceptsPrivacy: z.literal(true, { message: 'É preciso aceitar o uso dos dados para enviar o pedido' }),
  offersConsent: z.boolean().optional(),
  ...marketingFieldsShape,
});
const stayOrderSchema = z.object({ ...marketingFieldsShape, ...slotFields, paymentMode: z.enum(['on_site', 'online']).optional(), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de nascimento inválida').nullish(), reservationCode: z.string().trim().min(1).max(12), items: z.array(orderLineSchema).min(1, 'Escolha ao menos um prato').max(40) });

export type GuestsRoutesDependencies = {
  // Optional Turnstile check on the booking form (a hold blocks dates; a script must not place them).
  readonly captcha?: CaptchaVerifier | undefined;
  readonly postalCodeLookup?: PostalCodeLookupService | undefined;
  readonly paymentMethodChange?: PaymentMethodChangeService | undefined;
  readonly guestCancellation?: GuestCancellationService | undefined;
  // Guest routes built elsewhere with this file's guest check (the site chat).
  readonly guestExtraRoutes?: ((guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>) => RouteDefinition[]) | undefined;
  readonly suggestions: SuggestionRulesService;
  readonly siteBookingsService: SiteBookingsService;
  readonly guestsService: GuestsService;
  readonly reservationClaimsService: ReservationClaimsService;
  readonly reservationsService: ReservationsService;
  readonly placeHold: Pick<PlaceHoldService, 'holdOrRequest' | 'requestQuote' | 'convertToHold'>;
  readonly orderPayments: Pick<OrderPaymentService, 'guestView' | 'choose' | 'switchToOnSite'>;
  readonly reservationCharges: Pick<ReservationChargeService, 'guestView' | 'issueBoletoForGuest' | 'statusByToken' | 'linkViewByToken' | 'boletoPayerOf'>;
  // Saved cards with Stripe: save the card typed in Stripe's form, pay with a saved one, list and remove them.
  readonly cardPayments?: Pick<CardPaymentService, 'prepareSaving' | 'rememberCard' | 'payWithSavedCard' | 'listCards' | 'setDefaultCard' | 'removeCard'> | undefined;
  // The card typed on our own form and paid through Asaas, with installments (when the company routed card to Asaas).
  readonly asaasCardPayments?: Pick<AsaasCardPaymentService, 'payByToken' | 'payAsGuest'> | undefined;
  readonly securityDeposit: Pick<SecurityDepositService, 'publicTerm' | 'guestView' | 'acceptAsGuest'>;
  readonly guestPush: Pick<GuestPushService, 'register' | 'unregister' | 'isEnabled'>;
  readonly vapidPublicKey: string | undefined;
  readonly companionsService: ReservationCompanionsService;
  readonly billingService: ReservationBillingService;
  readonly rescheduleService: ReservationRescheduleService;
  readonly tenantsService: TenantsService;
  readonly campaigns: CampaignSiteService;
  readonly marketing: SiteConversionRecorder;
  readonly passwordAuth: GuestPasswordAuthService;
  readonly dataDeletionService: DataDeletionService;
  readonly activation: GuestActivationService;
  // The deploy has a Google Calendar provider AND the company turned the guest calendar on: lets the site decide, on the first render, whether the card exists.
  readonly isGoogleCalendarAvailable: (tenantId: string) => Promise<boolean>;
  readonly isGoogleCalendarConnected: (scope: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<boolean>;
  readonly guestPhotoService: GuestPhotoService;
  readonly guestBillingProfiles: GuestBillingProfileService;
  readonly accountSelfService: Pick<GuestAccountSelfServiceRoutesDependencies, 'selfService' | 'phoneVerification' | 'guestPhonesOfCustomer'>;
};

function sessionCookie(value: string, maxAgeSeconds: number) {
  return { name: GUEST_SESSION_COOKIE, value, path: GUEST_SESSION_COOKIE_PATH, maxAgeSeconds, sameSite: 'Lax' as const };
}

export function buildGuestsRoutes(dependencies: GuestsRoutesDependencies): RouteDefinition[] {
  const { captcha, postalCodeLookup, paymentMethodChange, guestPush, vapidPublicKey, securityDeposit, suggestions, passwordAuth, reservationCharges, orderPayments, guestsService, reservationClaimsService, reservationsService, placeHold, companionsService, billingService, rescheduleService, tenantsService, siteBookingsService, campaigns, marketing, dataDeletionService, accountSelfService, activation, guestPhotoService, guestBillingProfiles, isGoogleCalendarAvailable, isGoogleCalendarConnected } = dependencies;

  async function tenantOf(context: RequestContext<unknown, unknown>) {
    return tenantsService.findBySlug(context.params['slug'] ?? '');
  }

  async function guestOf(context: RequestContext<unknown, unknown>) {
    const tenant = await tenantOf(context);
    const principal = await guestsService.authenticate(context.cookies[GUEST_SESSION_COOKIE]);
    if (!principal || principal.tenantId !== tenant.id) throw new UnauthenticatedError('Entre na sua conta para continuar');
    return principal;
  }

  async function activeGuestOf(context: RequestContext<unknown, unknown>) {
    const principal = await guestOf(context);
    await activation.assertActivated(principal);
    return principal;
  }

  // Signed-in guest keeps their account; otherwise the phone + CPF on the form link the request to the account (created without a password if new) and sign nobody in.
  async function resolveRequester(params: { readonly context: RequestContext<unknown, unknown>; readonly tenantId: string; readonly isCpfRequired: boolean; readonly fields: { readonly guestName: string; readonly guestPhone: string; readonly guestEmail: string | null; readonly guestCpf?: string | undefined } }) {
    const principal = await guestsService.authenticate(params.context.cookies[GUEST_SESSION_COOKIE]);
    const { fields } = params;
    if (principal?.tenantId === params.tenantId) {
      if (fields.guestCpf) await guestsService.offerFiscalCpf({ tenantId: params.tenantId, guestAccountId: principal.guestId, cpf: fields.guestCpf });
      return { guestAccountId: principal.guestId, cookies: undefined };
    }
    if (!fields.guestCpf) {
      if (params.isCpfRequired) throw new ValidationError(CPF_MESSAGE, { field: 'guestCpf' });
      return { guestAccountId: undefined, cookies: undefined };
    }
    accountFloodLimiter.consume(params.context.ip);
    accountLimiter.consume(`${params.context.ip}:${fields.guestPhone.replace(/\D/g, '')}`);
    const { guest } = await guestsService.linkAccount({
      tenantId: params.tenantId, name: fields.guestName, phone: fields.guestPhone, cpf: fields.guestCpf, email: fields.guestEmail, ip: params.context.ip, locale: readRequestLocale(params.context.url),
    });
    await guestsService.offerFiscalCpf({ tenantId: params.tenantId, guestAccountId: guest.id, cpf: fields.guestCpf });
    return { guestAccountId: guest.id, cookies: undefined };
  }

  // Company and companion rules are checked before any account is linked: an invalid request leaves nothing behind.
  async function prepareBooking(body: PartyBody & { readonly billing?: z.output<typeof billingRequestSchema> | undefined; readonly companions?: readonly z.output<typeof companionInputSchema>[] | undefined; readonly couponCode?: string | undefined }, tenantId: string) {
    if (body.couponCode) await campaigns.resolveCoupon({ tenantId, code: body.couponCode });
    const party = resolveParty(body);
    const billing = body.billing ? await billingService.resolve(body.billing) : undefined;
    const companions = prepareCompanions({ companions: body.companions ?? [], isCompany: billing !== undefined, existing: [], party });
    return { billing, companions, ...party };
  }

  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/reservation-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido de reserva pelo site',
      bodySchema: reservationRequestSchema,
      handler: async (context) => {
        await requestLimiter.consume(context.ip);
        await captcha?.assertHuman({ token: context.body.captchaToken, ip: context.ip });
        const tenant = await tenantOf(context);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (context.body.checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante');
        assertPackageChosen({ packageId: context.body.packageId, settings: tenant.siteSettings });
        const { acceptsPrivacy: _acceptsPrivacy, captchaToken: _captchaToken, guestCpf: _guestCpf, payerCpf, billing: _billing, companions: _companions, paymentMethod, payInFull, securityDepositTermVersion, ...typedFields } = context.body;
        const withMarketing = ignoreWelcomeAnswers({ body: typedFields, settings: tenant.siteSettings });
        const { fields, marketing: marketingFields } = splitMarketing(withMarketing);
        const input = { ...fields, ...(await prepareBooking(context.body, tenant.id)) };
        const { guestAccountId, cookies } = await resolveRequester({ context, tenantId: tenant.id, isCpfRequired: true, fields: context.body });
        const { reservation, payment } = await placeHold.holdOrRequest({ tenantId: tenant.id, channel: 'site', input, paymentMethod, isPayingInFull: payInFull, guestAccountId, payerDocument: context.body.guestCpf ?? payerCpf, ip: context.ip, locale: readRequestLocale(context.url),
          securityDepositTermVersion, userAgent: context.request.headers.get('user-agent') ?? undefined,
        });
        if (context.body.guestCpf) await guestsService.rememberOrderCpf({ tenantId: tenant.id, reservationId: reservation.id, cpf: context.body.guestCpf });
        await marketing.record({ tenant, marketing: marketingFields, eventName: MARKETING_EVENT.RESERVATION_REQUEST_SENT, reservationId: reservation.id });
        const statusToken = payment ? buildPaymentStatusToken({ secret: environment.JWT_SECRET, reservationId: reservation.id }) : undefined;
        return { status: 201, data: { code: reservation.code, status: reservation.status, hold: reservation.hold, ...(payment ? { payment, statusToken } : {}) }, ...(cookies ? { cookies } : {}) };
      },
    }),
    // The pay-now modal asks this every few seconds until the money arrives; the token from the response above is the only key.
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/reservation-requests/:code/status', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Situação do pedido que acabou de ser feito (pelo token do envio)',
      handler: async (context) => {
        await statusLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        return { data: await reservationCharges.statusByToken({ tenantId: tenant.id, code: context.params['code'] ?? '', token: context.url.searchParams.get('token') ?? '', secret: environment.JWT_SECRET }) };
      },
    }),
    // The page opened by the link sent after the booking (e-mail, chat): the signed token is the only key, it opens the payment of that one reservation and nothing else.
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/payment-links/:code', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pagar uma reserva pelo link recebido, sem login (pelo token do link)',
      handler: async (context) => {
        await statusLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        return { data: await reservationCharges.linkViewByToken({ tenantId: tenant.id, code: context.params['code'] ?? '', token: context.url.searchParams.get('token') ?? '', secret: environment.JWT_SECRET }) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/table-bookings', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Reserva de mesa pelo site (com pedido antecipado opcional)',
      bodySchema: tableBookingSchema,
      handler: async (context) => {
        await requestLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        if (!isPublicTableBookingEnabled(tenant.siteSettings)) throw new NotFoundError('Recurso');
        const { acceptsPrivacy: _acceptsPrivacy, guestCpf: _guestCpf, people: typedPeople, adults, children, childrenAges, childrenMonths, cribsNeeded, companions: companionInputs, ...typedSlot } = context.body;
        const slotWithMarketing = ignoreWelcomeAnswers({ body: typedSlot, settings: tenant.siteSettings });
        const { fields: slot, marketing: marketingFields } = splitMarketing(slotWithMarketing);
        const party = resolveParty({ guests: adults === undefined ? typedPeople : undefined, adults, children, childrenAges, childrenMonths, cribsNeeded });
        if (party.guests > MAXIMUM_TABLE_PEOPLE) throw new ValidationError('Para mesas muito grandes, fale com a equipe', { field: 'adults' });
        const companions = prepareCompanions({ companions: companionInputs ?? [], isCompany: false, existing: [], party });
        const { guestAccountId, cookies } = await resolveRequester({ context, tenantId: tenant.id, isCpfRequired: true, fields: context.body });
        const created = await siteBookingsService.createTableBooking({ tenant, guestAccountId, ip: context.ip, locale: readRequestLocale(context.url), booking: { ...slot, ...party, people: party.guests, companions } });
        const eventName = created.orderId === null ? MARKETING_EVENT.RESERVATION_REQUEST_SENT : MARKETING_EVENT.ORDER_SENT;
        await marketing.record({ tenant, marketing: marketingFields, eventName, reservationId: created.reservationId, ...(created.orderId === null ? {} : { orderId: created.orderId }) });
        return { status: 201, data: created.result, ...(cookies ? { cookies } : {}) };
      },
    }),
    // The guest's orders (meals for the stay, table orders), newest first: what was asked, for when, and where it stands. Never the team's notes or the contact data.
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/orders', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Meus pedidos, com os itens e a situação',
      handler: async (context) => {
        const principal = await guestOf(context);
        const { items } = await siteBookingsService.ordersOfGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId });
        return { data: items.map((order) => ({
          code: order.code, reservationCode: order.reservationCode, scheduledFor: order.scheduledFor, scheduledTime: order.scheduledTime, people: order.people, status: order.status,
          totalCents: order.totalCents, payment: order.payment, createdAt: order.createdAt, items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unitPriceCents: item.unitPriceCents, note: item.note })),
        })) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/orders', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido antecipado de quem está hospedado',
      bodySchema: stayOrderSchema,
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        claimLimiter.consume(`${context.ip}:${principal.guestId}`);
        const tenant = await tenantOf(context);
        const guest = await guestsService.me(principal);
        const { reservationCode, ...orderWithMarketing } = context.body;
        const { fields: order, marketing: marketingFields } = splitMarketing(orderWithMarketing);
        const created = await siteBookingsService.createStayOrder({
          tenant, guestAccountId: principal.guestId, guest: { name: guest.name, phone: guest.phone, email: guest.email }, locale: readRequestLocale(context.url), order: { reservationCode, ...order },
        });
        if (created.orderId !== null) await marketing.record({ tenant, marketing: marketingFields, eventName: MARKETING_EVENT.ORDER_SENT, orderId: created.orderId });
        return { status: 201, data: created.result };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/quote-requests', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Pedido de orçamento pelo site',
      bodySchema: quoteRequestSchema,
      handler: async (context) => {
        await requestLimiter.consume(context.ip);
        const tenant = await tenantOf(context);
        const today = readLocalClock({ now: new Date(), timezone: tenant.timezone }).date;
        if (context.body.checkIn < today) throw new ValidationError('Escolha uma data de hoje em diante');
        assertPackageChosen({ packageId: context.body.packageId, settings: tenant.siteSettings });
        const { acceptsPrivacy: _acceptsPrivacy, guestCpf: _guestCpf, billing: _billing, companions: _companions, ...typedFields } = context.body;
        const withMarketing = ignoreWelcomeAnswers({ body: typedFields, settings: tenant.siteSettings });
        const { fields, marketing: marketingFields } = splitMarketing(withMarketing);
        const input = { ...fields, ...(await prepareBooking(context.body, tenant.id)) };
        const { guestAccountId, cookies } = await resolveRequester({ context, tenantId: tenant.id, isCpfRequired: false, fields: context.body });
        const reservation = await placeHold.requestQuote({ tenantId: tenant.id, channel: 'site', input, guestAccountId, ip: context.ip, locale: readRequestLocale(context.url) });
        await marketing.record({ tenant, marketing: marketingFields, eventName: MARKETING_EVENT.RESERVATION_REQUEST_SENT, reservationId: reservation.id });
        return { status: 201, data: { code: reservation.code, status: reservation.status }, ...(cookies ? { cookies } : {}) };
      },
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/logout', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Sair da área do hóspede',
      handler: async (context) => {
        await guestsService.logout(context.cookies[GUEST_SESSION_COOKIE]);
        return { status: 204, cookies: [sessionCookie('', 0)] };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Hóspede logado',
      handler: async (context) => {
        const principal = await guestOf(context);
        const googleCalendarAvailable = await isGoogleCalendarAvailable(principal.tenantId);
        const googleCalendarConnected = googleCalendarAvailable && (await isGoogleCalendarConnected({ tenantId: principal.tenantId, guestAccountId: principal.guestId }));
        return { data: { ...(await guestsService.me(principal)), activationRequired: (await activation.modeOf(principal.tenantId)) === 'required', googleCalendarAvailable, googleCalendarConnected } };
      },
    }),
    defineRoute({
      method: 'PUT', path: '/v1/public/:slug/guests/me/offers-consent', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Aceitar ou revogar as ofertas personalizadas',
      bodySchema: z.object({ isAccepted: z.boolean() }),
      handler: async (context) => {
        const principal = await guestOf(context);
        claimLimiter.consume(`${context.ip}:${principal.guestId}`);
        return { data: await guestsService.setOffersConsent({ principal, isAccepted: context.body.isAccepted, ip: context.ip }) };
      },
    }),
    defineRoute({
      method: 'GET', path: '/v1/public/:slug/guests/me/reservations', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Minhas reservas',
      handler: async (context) => ({ data: await guestsService.listReservations(await guestOf(context)) }),
    }),
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/guests/me/reservations/claim', auth: ROUTE_AUTH.PUBLIC, tag: TAG,
      summary: 'Ligar à minha conta a reserva feita pelo WhatsApp',
      bodySchema: z.object({ token: z.string().trim().min(20).max(200) }),
      handler: async (context) => {
        const principal = await guestOf(context);
        claimLimiter.consume(`${context.ip}:${principal.guestId}`);
        const claimed = await reservationClaimsService.claim({ tenantId: principal.tenantId, guestId: principal.guestId, token: context.body.token });
        return { data: claimed };
      },
    }),
    ...buildGuestAuthRoutes({ passwordAuth, tenantsService, guestOf }),
    ...buildGuestPhotoRoutes({ photos: guestPhotoService, guestOf }),
    ...buildGuestBillingProfileRoutes({ billingProfiles: guestBillingProfiles, guestOf }),
    ...buildGuestAccountSelfServiceRoutes({ ...accountSelfService, tenantsService, activation, guestOf }),
    ...buildGuestCompanyLookupRoutes({ billingService }),
    ...buildPostalCodeLookupRoutes({ postalCodeLookup: postalCodeLookup ?? new PostalCodeLookupService() }),
    ...buildGuestSuggestionsRoutes({ suggestions, tenantsService, guestOf }),
    ...buildGuestCompanionsRoutes({ companionsService, tenantsService, guestOf, activeGuestOf }),
    ...buildGuestOrderPaymentRoutes({ orderPayments, guestOf }),
    ...buildGuestReservationChargeRoutes({ charges: reservationCharges, billingProfiles: guestBillingProfiles, guestOf, captcha }),
    ...(paymentMethodChange ? buildGuestPaymentMethodRoutes({ methodChange: paymentMethodChange, activeGuestOf }) : []),
    ...(dependencies.guestCancellation ? buildGuestCancellationRoutes({ cancellations: dependencies.guestCancellation, activeGuestOf }) : []),
    ...buildGuestPayPendingRoutes({ reservationsService, placeHold, tenantsService, activeGuestOf }),
    ...(dependencies.asaasCardPayments ? buildAsaasCardPaymentRoutes({ cardPayments: dependencies.asaasCardPayments, tenantOf, guestOf, secret: environment.JWT_SECRET, captcha: dependencies.captcha }) : []),
    ...(dependencies.cardPayments ? buildCardPaymentRoutes({ cardPayments: dependencies.cardPayments, tenantOf, guestOf, secret: environment.JWT_SECRET }) : []),
    ...buildGuestSecurityDepositRoutes({ securityDeposit, tenantOf, guestOf }),
    ...buildGuestPushRoutes({ guestPush, vapidPublicKey, guestOf }),
    ...(dependencies.guestExtraRoutes?.(guestOf) ?? []),
    ...buildGuestRescheduleRoutes({ rescheduleService, tenantsService, guestOf, activeGuestOf }),
    ...buildDataDeletionRoutes({ dataDeletionService, guestOf }),
  ];
}
