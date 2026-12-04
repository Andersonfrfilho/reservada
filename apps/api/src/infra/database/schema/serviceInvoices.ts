// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { boolean, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

import { reservations } from './reservations';
import { tenants } from './tenants';

// How the company issues its NFS-e through the payment provider (M6): the service on the note, the taxes and whether a paid charge issues it by itself.
export const companyFiscalSettings = pgTable('company_fiscal_settings', {
  tenantId: uuid('tenant_id').primaryKey().references(() => tenants.id),
  isAutoIssueEnabled: boolean('is_auto_issue_enabled').notNull().default(false),
  municipalServiceCode: varchar('municipal_service_code', { length: 20 }).notNull().default(''),
  municipalServiceName: varchar('municipal_service_name', { length: 200 }).notNull().default(''),
  serviceDescription: varchar('service_description', { length: 500 }).notNull().default(''),
  cnae: varchar('cnae', { length: 10 }).notNull().default(''),
  isSimplesNacional: boolean('is_simples_nacional').notNull().default(true),
  issRate: numeric('iss_rate', { precision: 5, scale: 2 }).notNull().default('0'),
  isIssRetained: boolean('is_iss_retained').notNull().default(false),
  // Tax reform codes (IBS/CBS), required by the city from the dates of the reform; empty = not sent.
  nbsCode: varchar('nbs_code', { length: 20 }).notNull().default(''),
  taxSituationCode: varchar('tax_situation_code', { length: 10 }).notNull().default(''),
  taxClassificationCode: varchar('tax_classification_code', { length: 20 }).notNull().default(''),
  operationIndicatorCode: varchar('operation_indicator_code', { length: 20 }).notNull().default(''),
  providerSyncedAt: timestamp('provider_synced_at', { withTimezone: true }),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// One NFS-e per paid charge. The PDF and XML are copied to the company's private bucket once authorized; the row keeps only their keys.
export const serviceInvoices = pgTable('service_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id),
  chargeId: uuid('charge_id').notNull(),
  providerInvoiceId: varchar('provider_invoice_id', { length: 60 }),
  status: varchar('status', { length: 30 }).notNull(),
  statusDescription: varchar('status_description', { length: 500 }),
  amountCents: integer('amount_cents').notNull(),
  number: varchar('number', { length: 40 }),
  validationCode: varchar('validation_code', { length: 80 }),
  pdfObjectKey: text('pdf_object_key'),
  xmlObjectKey: text('xml_object_key'),
  origin: varchar('origin', { length: 20 }).notNull(),
  requestedBy: uuid('requested_by'),
  authorizedAt: timestamp('authorized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('service_invoices_charge_unique').on(table.chargeId),
  index('service_invoices_tenant_created_idx').on(table.tenantId, table.createdAt),
  index('service_invoices_reservation_idx').on(table.reservationId),
]);
