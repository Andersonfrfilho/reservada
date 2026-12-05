// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { jsonb, pgTable, smallint, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

import { tenants } from './tenants';

// One row per company (tenant): legal identity, contact and address. The trade name lives in tenants.name.
export const companyProfiles = pgTable('company_profiles', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  legalName: varchar('legal_name', { length: 160 }).notNull().default(''),
  taxId: varchar('tax_id', { length: 14 }).notNull().default(''),
  municipalRegistration: varchar('municipal_registration', { length: 30 }).notNull().default(''),
  stateRegistration: varchar('state_registration', { length: 30 }).notNull().default(''),
  email: varchar('email', { length: 160 }).notNull().default(''),
  phone: varchar('phone', { length: 20 }).notNull().default(''),
  postalCode: varchar('postal_code', { length: 8 }).notNull().default(''),
  street: varchar('street', { length: 160 }).notNull().default(''),
  streetNumber: varchar('street_number', { length: 20 }).notNull().default(''),
  complement: varchar('complement', { length: 80 }).notNull().default(''),
  district: varchar('district', { length: 80 }).notNull().default(''),
  city: varchar('city', { length: 80 }).notNull().default(''),
  state: varchar('state', { length: 2 }).notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// The A1 certificate (.pfx) and its password, both sealed with the secret envelope; the readable fields come from parsing it at upload.
export const companyCertificates = pgTable('company_certificates', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  sealedPfx: text('sealed_pfx').notNull(),
  sealedPassword: text('sealed_password').notNull(),
  subjectName: varchar('subject_name', { length: 300 }).notNull(),
  subjectTaxId: varchar('subject_tax_id', { length: 14 }),
  issuerName: varchar('issuer_name', { length: 300 }).notNull(),
  serialNumber: varchar('serial_number', { length: 80 }).notNull(),
  fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
  validFrom: timestamp('valid_from', { withTimezone: true }).notNull(),
  validTo: timestamp('valid_to', { withTimezone: true }).notNull(),
  // Smallest expiry milestone (30, 7, 1, 0 days) already announced to the owner; null = none yet. Reset on every upload.
  lastNotifiedMilestone: smallint('last_notified_milestone'),
  uploadedBy: uuid('uploaded_by'),
  uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
});

// The company's payment-provider account (Asaas): the API key and the webhook token are sealed with the secret envelope and never read back by any route.
// No row = card, Pix and boleto charges are off for this company.
export const companyPaymentConnections = pgTable('company_payment_connections', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  provider: varchar('provider', { length: 30 }).notNull(),
  environment: varchar('environment', { length: 20 }).notNull(),
  sealedApiKey: text('sealed_api_key').notNull(),
  sealedWebhookToken: text('sealed_webhook_token'),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  lastTestStatus: varchar('last_test_status', { length: 20 }),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// The company's Stripe account, beside the Asaas one (gradual migration): the secret key and the webhook signing secret are sealed and never read back; the publishable key is public by design.
// `methods`: what the site charges through Stripe (card = card plus Apple Pay and Google Pay; pix; boleto). The rest stays with Asaas. No row = Stripe off for this company.
export const companyStripeConnections = pgTable('company_stripe_connections', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  environment: varchar('environment', { length: 20 }).notNull(),
  sealedSecretKey: text('sealed_secret_key').notNull(),
  publishableKey: varchar('publishable_key', { length: 200 }).notNull(),
  sealedWebhookSecret: text('sealed_webhook_secret'),
  methods: jsonb('methods').$type<string[]>().notNull().default(['card']),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  lastTestStatus: varchar('last_test_status', { length: 20 }),
  updatedBy: uuid('updated_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
