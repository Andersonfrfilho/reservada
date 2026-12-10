// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { createPersistentRateLimiter } from '@/infra/http/persistentRateLimiter';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { PAYMENT_METHOD, QUOTE_CHANNEL } from '@/shared/booking/paymentTerms';
import { MAXIMUM_STAY_NIGHTS, STAY_TOO_LONG_MESSAGE } from '@/shared/booking/stayPricing';
import { isValidIsoDate } from '@/shared/time/dates';
import { daysBetweenIso } from '@/shared/time/holidays';

import { COUPON_CHECK_RATE_LIMIT, COUPON_WITH_CONTACT_RATE_LIMIT, QUOTE_COUPON_STATUS, QUOTE_MESSAGE_CHECK_OUT, QUOTE_RATE_LIMIT, QUOTE_STATUS, QUOTE_TAG } from './quote.constant';
import type { QuoteService } from './quoteStay.service';
import type { StayQuote } from './quoteStay.types';

const MAXIMUM_PARTY_MEMBERS = 40;
const MAXIMUM_YEAR = 2100;
const isoDate = z.string().refine(isValidIsoDate, 'Data inválida').refine((value) => Number(value.slice(0, 4)) <= MAXIMUM_YEAR, 'Data inválida');
const quoteLimiter = createRateLimiter(QUOTE_RATE_LIMIT);
// A typed code is a guess at a secret: it gets the same tight limit as the coupon check.
const couponLimiter = createPersistentRateLimiter({ scope: 'public.quote-coupon', ...COUPON_CHECK_RATE_LIMIT });
// A code with the contact typed tells whether that contact already used it: tighter still, counted in Postgres so restarts and instances do not reset it.
const couponWithContactLimiter = createPersistentRateLimiter({ scope: 'public.quote-coupon-contact', ...COUPON_WITH_CONTACT_RATE_LIMIT });

// No price, channel or company field: the price is computed here, the channel is the site, the company comes from the slug.
const quoteBodySchema = z.object({
  packageId: z.string().min(1, 'Escolha o pacote').max(80),
  checkIn: isoDate,
  checkOut: isoDate.nullable().default(null),
  adults: z.number().int('Use um número inteiro').min(1, 'Informe ao menos um adulto').max(MAXIMUM_PARTY_MEMBERS),
  childrenAges: z.array(z.number().int().min(0, 'Idade inválida').max(17, 'Criança tem até 17 anos')).max(MAXIMUM_PARTY_MEMBERS).default([]),
  hasPet: z.boolean().optional(),
  priceOptionKey: z.string().max(40).nullable().optional(),
  couponCode: z.string().trim().max(40).nullable().optional(),
  // What the visitor already typed in the form: with it the quote applies the one-use-per-person rule the reservation will apply, so a discount that would be refused is never promised.
  contact: z.object({ phone: z.string().trim().max(30).optional(), email: z.string().trim().max(160).optional() }).optional(),
}).superRefine((body, context) => {
  if (body.checkOut === null) return;
  const nights = daysBetweenIso({ from: body.checkIn, to: body.checkOut });
  // Only a reversed pair is refused here: the service decides whether a same-day end is a stay (no) or an event (yes).
  if (nights < 0) context.addIssue({ code: 'custom', path: ['checkOut'], message: QUOTE_MESSAGE_CHECK_OUT });
  else if (nights > MAXIMUM_STAY_NIGHTS) context.addIssue({ code: 'custom', path: ['checkOut'], message: STAY_TOO_LONG_MESSAGE });
});

const nightSchema = z.object({ date: z.string(), baseCents: z.number().int(), cents: z.number().int(), reason: z.enum(['base', 'season', 'holiday', 'eve', 'bridge']), holidayName: z.string().nullable() });
const quoteResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal(QUOTE_STATUS.PRICED), packageId: z.string(), checkIn: z.string(), checkOut: z.string().nullable(),
    nights: z.array(nightSchema), partyLines: z.array(z.object({ label: z.string(), cents: z.number().int() })), optionKey: z.string().nullable(), optionLabel: z.string().nullable(),
    subtotalCents: z.number().int(), listPriceCents: z.number().int(),
    // Only the name and the discount: which campaign it is stays inside.
    offer: z.object({ name: z.string(), discountCents: z.number().int() }).nullable(),
    coupon: z.object({ code: z.string(), status: z.enum([QUOTE_COUPON_STATUS.APPLIED, QUOTE_COUPON_STATUS.INVALID, QUOTE_COUPON_STATUS.SUPERSEDED]), discountPercent: z.number().nullable(), discountCents: z.number().int(), message: z.string().nullable() }).nullable(),
    discountCents: z.number().int(), totalCents: z.number().int(), isPrepaidBookingEnabled: z.boolean(), willHold: z.boolean(), depositPercent: z.number(), depositCents: z.number().int(), balanceCents: z.number().int(),
    balanceDueOn: z.string().nullable(), isFullPaymentDue: z.boolean(), pixDiscountPercent: z.number(), pixDiscountCents: z.number(), paymentMethods: z.array(z.enum([PAYMENT_METHOD.PIX, PAYMENT_METHOD.CARD, PAYMENT_METHOD.BOLETO])),
    holdExpiresAt: z.string().nullable(), boletoHoldExpiresAt: z.string().nullable(), reasons: z.array(z.string()),
  }),
  z.object({ status: z.literal(QUOTE_STATUS.ON_REQUEST), packageId: z.string(), checkIn: z.string(), checkOut: z.string().nullable(), reasons: z.array(z.string()) }),
]);

const MINIMUM_PHONE_DIGITS = 10;

// The contact the visitor typed, only when it can identify a person (a phone with area code, or an e-mail): half-typed fields do not count.
function personOf(contact: { readonly phone?: string | undefined; readonly email?: string | undefined } | undefined): { readonly phone: string; readonly email: string | undefined; readonly guestAccountId: undefined } | undefined {
  if (contact === undefined) return undefined;
  const phone = (contact.phone ?? '').replace(/\D/g, '');
  const email = contact.email !== undefined && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) ? contact.email : undefined;
  if (phone.length < MINIMUM_PHONE_DIGITS && email === undefined) return undefined;
  return { phone: phone.length >= MINIMUM_PHONE_DIGITS ? phone : '', email, guestAccountId: undefined };
}

function toPublicQuote(quote: StayQuote): unknown {
  if (quote.status !== QUOTE_STATUS.PRICED || quote.offer === null) return quote;
  return { ...quote, offer: { name: quote.offer.name, discountCents: quote.offer.discountCents } };
}

export function buildQuotesRoutes(dependencies: { readonly quotes: Pick<QuoteService, 'quoteStay'>; readonly tenantsService: TenantsService }): RouteDefinition[] {
  const { quotes, tenantsService } = dependencies;
  return [
    defineRoute({
      method: 'POST', path: '/v1/public/:slug/quotes', auth: ROUTE_AUTH.PUBLIC, tag: QUOTE_TAG, summary: 'Cotar uma estadia (diárias, feriados, cupom, sinal e saldo)',
      bodySchema: quoteBodySchema, responseSchema: quoteResponseSchema,
      handler: async (context) => {
        quoteLimiter.consume(context.ip);
        if (context.body.couponCode) await couponLimiter.consume(context.ip);
        const tenant = await tenantsService.findBySlug(context.params['slug'] ?? '');
        const { packageId, checkIn, checkOut, adults, childrenAges, hasPet, priceOptionKey, couponCode, contact } = context.body;
        const person = personOf(contact);
        if (couponCode && person) await couponWithContactLimiter.consume(context.ip);
        const quote = await quotes.quoteStay({ tenantId: tenant.id, channel: QUOTE_CHANNEL.SITE, packageId, checkIn, checkOut, adults, childrenAges, hasPet, priceOptionKey, couponCode, ...(person ? { person } : {}) });
        return { data: toPublicQuote(quote) };
      },
    }),
  ];
}
