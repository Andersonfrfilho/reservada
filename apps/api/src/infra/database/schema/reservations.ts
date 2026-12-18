// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgTable, smallint, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { contacts } from './contacts';
import { tenants } from './tenants';

export const guestAccounts = pgTable(
  'guest_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    name: varchar('name', { length: 120 }).notNull(),
    // Nullable since the phone + CPF login: legacy e-mail/password rows keep their values, new rows carry none.
    email: varchar('email', { length: 200 }),
    phone: varchar('phone', { length: 20 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }),
    // HMAC-SHA256 (server pepper) of phone + CPF digits; only the last 3 digits are kept for the masked display.
    cpfHash: varchar('cpf_hash', { length: 64 }),
    cpfLastDigits: varchar('cpf_last_digits', { length: 3 }),
    // HMAC-SHA256 of the CPF digits alone (no phone): tells that two accounts on different phones are the same person (one use of the launch coupon). Older rows have none.
    cpfPersonHash: varchar('cpf_person_hash', { length: 64 }),
    // When the guest agreed to personalised offers (separate from the privacy consent); null = no consent or revoked.
    offersConsentAt: timestamp('offers_consent_at', { withTimezone: true }),
    // Set when the guest opens the link sent to `email`; changing the e-mail clears it.
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    // Set when the phone is proven (WhatsApp message from the number, or a code); a new phone clears it.
    phoneVerifiedAt: timestamp('phone_verified_at', { withTimezone: true }),
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    // The site language the guest used (pt-BR, en, es, zh-CN): guest e-mails go out in it.
    locale: varchar('locale', { length: 10 }).notNull().default('pt-BR'),
    // The profile photo: id of the file in the private bucket (`product_images`, served only to the signed-in guest); null = none.
    photoMediaId: uuid('photo_media_id'),
    // When the team released the guest from the block of too many cancellations in the year: only cancellations after it count again.
    cancelBlockReleasedAt: timestamp('cancel_block_released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('guest_accounts_tenant_email_unique').on(table.tenantId, table.email),
    uniqueIndex('guest_accounts_tenant_phone_cpf_unique').on(table.tenantId, table.phone).where(sql`${table.cpfHash} IS NOT NULL`),
  ],
);

// One-time challenges of the guest account (same shape as the SDK user-module `account_challenges`): the e-mail change link
// (kind email_change, target = new address) and the phone code (kind phone_code, target = phone). Only the hash is kept.
export const guestAccountChallenges = pgTable(
  'guest_account_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    guestId: uuid('guest_id').notNull().references(() => guestAccounts.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).notNull(),
    secretHash: varchar('secret_hash', { length: 64 }).notNull(),
    target: varchar('target', { length: 320 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    // When the bot asked "foi você?" for this code (at most once).
    askedAt: timestamp('asked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('guest_account_challenges_guest_kind_idx').on(table.guestId, table.kind), index('guest_account_challenges_secret_idx').on(table.kind, table.secretHash)],
);

export const guestSessions = pgTable('guest_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  guestId: uuid('guest_id').notNull().references(() => guestAccounts.id),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Address of the company a reservation is billed to (what the CNPJ lookup returns, or empty when typed by hand).
export type BillingAddress = {
  readonly postalCode: string; readonly street: string; readonly streetNumber: string; readonly complement: string;
  readonly district: string; readonly city: string; readonly state: string;
};

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    code: varchar('code', { length: 12 }).notNull().unique(),
    contactId: uuid('contact_id').references(() => contacts.id),
    guestAccountId: uuid('guest_account_id').references(() => guestAccounts.id),
    channel: varchar('channel', { length: 20 }).notNull(),
    kind: varchar('kind', { length: 20 }).notNull(),
    // `quote`: a request for a price, not for held dates (site "Pedir orçamento").
    requestType: varchar('request_type', { length: 20 }).notNull().default('reservation'),
    // catalog-module product id (schema catalog, no FK across schemas).
    packageId: uuid('package_id'),
    packageName: varchar('package_name', { length: 120 }),
    guestName: varchar('guest_name', { length: 120 }).notNull(),
    guestPhone: varchar('guest_phone', { length: 20 }).notNull(),
    guestEmail: varchar('guest_email', { length: 200 }),
    // The site language the guest used (pt-BR, en, es, zh-CN): guest e-mails go out in it.
    locale: varchar('locale', { length: 10 }).notNull().default('pt-BR'),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    checkOut: date('check_out', { mode: 'string' }),
    // Total of people (`adults` + `children`); kept as the number the package rules and the lists compare.
    guests: integer('guests').notNull(),
    adults: integer('adults').notNull().default(1),
    children: integer('children').notNull().default(0),
    // One age (0-17) per child, in the order of the child slots; its length always equals `children`.
    childrenAges: jsonb('children_ages').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    // Parallel to `children_ages`: months (1-11) of a child under 1 year, null when not told; its length always equals `children`.
    childrenMonths: jsonb('children_months').$type<(number | null)[]>().notNull().default(sql`'[]'::jsonb`),
    // Babies (age 0-2) the house must put a crib for; never above the number of babies.
    cribsNeeded: integer('cribs_needed').notNull().default(0),
    // Optional, only for the welcome surprise: 'female' | 'male' | 'other'; null = not informed.
    bookerGender: varchar('booker_gender', { length: 10 }),
    // Optional: full birth date, for the welcome surprise and the minimum age of an item; staff-only, never exported.
    bookerBirthDate: date('booker_birth_date', { mode: 'string' }),
    // Optional special occasion (VARCHAR: birthday | proposal | honeymoon | celebration | other) and what the guest loves, for the welcome surprise.
    occasionKind: varchar('occasion_kind', { length: 20 }),
    occasionNote: varchar('occasion_note', { length: 120 }),
    occasionDate: date('occasion_date', { mode: 'string' }),
    lovesNote: varchar('loves_note', { length: 200 }),
    // When the guest opted in to personalised offers for this booking; null = did not (or revoked). Staff-side suggestions never need it.
    offersConsentAt: timestamp('offers_consent_at', { withTimezone: true }),
    // "HH:MM" (24h) of a table booking (`kind` restaurant); null for stays and events.
    reservedTime: varchar('reserved_time', { length: 5 }),
    notes: text('notes').notNull().default(''),
    status: varchar('status', { length: 20 }).notNull().default('pending'),
    // Deadline of an `awaiting_payment` hold (required in that state); past it the hold frees the dates (expiry job + lazy sweep).
    holdExpiresAt: timestamp('hold_expires_at', { withTimezone: true }),
    // Terms of a hold as quoted when it was placed (integer cents); kept after confirmation. Null on requests that never became a hold.
    paymentTotalCents: integer('payment_total_cents'),
    depositCents: integer('deposit_cents'),
    balanceCents: integer('balance_cents'),
    balanceDueOn: date('balance_due_on', { mode: 'string' }),
    // What the guest chose to pay with (pix | card | boleto); the charge itself is created by the payments task.
    paymentMethod: varchar('payment_method', { length: 10 }),
    // Security deposit the hold owes (integer cents): set only when the reservation was made inside the cancellation deadline (T3.5); null = no deposit.
    securityDepositCents: integer('security_deposit_cents'),
    // How many installments the guest chose on the card (Asaas); null = not paid by card or in one payment before this existed. The charge itself lives in the payment module.
    paymentInstallments: smallint('payment_installments'),
    // Booking portal (channel `ota`): which portal and its own booking id; one reservation per portal booking and tenant.
    externalSource: varchar('external_source', { length: 40 }),
    externalReference: varchar('external_reference', { length: 80 }),
    // Which portal the booking came from (booking_com, airbnb, expedia, despegar...); null on bookings received before the portal was kept.
    externalChannel: varchar('external_channel', { length: 30 }),
    statusNote: text('status_note').notNull().default(''),
    // How many times the guest moved the dates on the site (capped by the company setting).
    guestRescheduleCount: integer('guest_reschedule_count').notNull().default(0),
    // Who is billed: a person (the booker) or a company. Company data is a snapshot of the lookup made at booking time.
    billingKind: varchar('billing_kind', { length: 10 }).notNull().default('person'),
    billingCnpj: varchar('billing_cnpj', { length: 14 }),
    billingLegalName: varchar('billing_legal_name', { length: 200 }),
    billingTradeName: varchar('billing_trade_name', { length: 200 }),
    billingCnpjStatus: varchar('billing_cnpj_status', { length: 40 }),
    // true only when the registration (situação) came from the CNPJ lookup; typed-by-hand data stays false.
    billingCnpjVerified: boolean('billing_cnpj_verified').notNull().default(false),
    // The CPF typed on THIS order for its note (clear, 11 digits, same basis as guest_fiscal_documents); wins over the account's CPF.
    fiscalCpf: varchar('fiscal_cpf', { length: 11 }),
    billingAddress: jsonb('billing_address').$type<BillingAddress>(),
    // Occupancy profile picked for a package priced by profile (spec 006) and the estimate at request time (the team
    // confirms the final value).
    priceOptionKey: varchar('price_option_key', { length: 40 }),
    priceOptionLabel: varchar('price_option_label', { length: 60 }),
    estimatedPriceCents: integer('estimated_price_cents'),
    // Coupon typed on the site form (validated against the campaign at request time) and the estimate after its discount.
    couponCode: varchar('coupon_code', { length: 24 }),
    couponDiscountPercent: integer('coupon_discount_percent'),
    discountedPriceCents: integer('discounted_price_cents'),
    // Hold snapshot of the discounts the quote applied (spec 007 T1.9): list price, the automatic offer used and the coupon's share.
    listPriceCents: integer('list_price_cents'),
    offerCampaignId: uuid('offer_campaign_id'),
    offerName: varchar('offer_name', { length: 120 }),
    offerDiscountCents: integer('offer_discount_cents'),
    couponDiscountCents: integer('coupon_discount_cents'),
    // Where the request came from (ad click, campaign); set by the site's attribution code or by the WhatsApp conversation link.
    attributionId: uuid('attribution_id'),
    // Panel user id (user-module, audience `staff`); no FK across schemas.
    createdByStaffId: uuid('created_by_staff_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('reservations_tenant_status_idx').on(table.tenantId, table.status, table.checkIn),
    index('reservations_guest_idx').on(table.guestAccountId),
    check('reservations_status_check', sql`${table.status} IN ('pending', 'awaiting_payment', 'payment_confirming', 'confirmed', 'expired', 'refused', 'cancelled')`),
    check('reservations_hold_expires_check', sql`${table.status} <> 'awaiting_payment' OR ${table.holdExpiresAt} IS NOT NULL`),
    check('reservations_payment_method_check', sql`${table.paymentMethod} IS NULL OR ${table.paymentMethod} IN ('pix', 'card', 'boleto')`),
    check('reservations_payment_terms_check', sql`${table.paymentTotalCents} IS NULL OR (${table.depositCents} IS NOT NULL AND ${table.balanceCents} IS NOT NULL AND ${table.depositCents} >= 0 AND ${table.balanceCents} >= 0 AND ${table.depositCents} + ${table.balanceCents} = ${table.paymentTotalCents})`),
    check('reservations_offer_check', sql`(${table.offerCampaignId} IS NULL) = (${table.offerDiscountCents} IS NULL) AND (${table.offerCampaignId} IS NULL) = (${table.offerName} IS NULL) AND (${table.offerDiscountCents} IS NULL OR ${table.offerDiscountCents} >= 0)`),
    check('reservations_external_check', sql`(${table.externalSource} IS NULL) = (${table.externalReference} IS NULL)`),
    uniqueIndex('reservations_tenant_external_unique').on(table.tenantId, table.externalSource, table.externalReference).where(sql`${table.externalReference} IS NOT NULL`),
    check('reservations_channel_check', sql`${table.channel} IN ('whatsapp', 'site', 'panel', 'ota')`),
    check('reservations_kind_check', sql`${table.kind} IN ('lodging', 'event', 'restaurant')`),
    check('reservations_request_type_check', sql`${table.requestType} IN ('reservation', 'quote')`),
    check('reservations_billing_kind_check', sql`${table.billingKind} IN ('person', 'company')`),
    check('reservations_billing_company_check', sql`${table.billingKind} = 'person' OR (${table.billingCnpj} IS NOT NULL AND ${table.billingLegalName} IS NOT NULL)`),
    index('reservations_tenant_billing_idx').on(table.tenantId, table.billingKind),
    check('reservations_guests_check', sql`${table.guests} > 0`),
    check('reservations_party_check', sql`${table.adults} >= 1 AND ${table.children} >= 0 AND ${table.guests} = ${table.adults} + ${table.children}`),
    check('reservations_cribs_check', sql`${table.cribsNeeded} >= 0 AND ${table.cribsNeeded} <= ${table.children}`),
    check('reservations_gender_check', sql`${table.bookerGender} IS NULL OR ${table.bookerGender} IN ('female', 'male', 'other')`),
    check('reservations_occasion_kind_check', sql`${table.occasionKind} IS NULL OR ${table.occasionKind} IN ('birthday', 'proposal', 'honeymoon', 'celebration', 'other')`),
    check('reservations_dates_check', sql`${table.checkOut} IS NULL OR ${table.checkOut} >= ${table.checkIn}`),
  ],
);

// One-use links that tie a reservation made on WhatsApp to a guest account; only the hash is stored.
export const reservationClaimTokens = pgTable(
  'reservation_claim_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
    reservationId: uuid('reservation_id').notNull().references(() => reservations.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    // Where the link was sent: a new WhatsApp link replaces the older WhatsApp ones only; every e-mail keeps its own link.
    channel: varchar('channel', { length: 20 }).notNull().default('whatsapp'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('reservation_claim_tokens_reservation_idx').on(table.reservationId),
    check('reservation_claim_tokens_channel_check', sql`${table.channel} IN ('whatsapp', 'email')`),
  ],
);
