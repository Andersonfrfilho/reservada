// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { bigint, boolean, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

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
  // indFinal of the IBS/CBS group: '0', '1' or '' (not filled in yet; the gate blocks the note while the group is sent).
  finalConsumerIndicator: varchar('final_consumer_indicator', { length: 1 }).notNull().default(''),
  // Whether the DPS carries the IBS/CBS group where the layout has the reform fields; off = `ibscbs: false` (the company does not use the reform codes).
  isIbsCbsGroupSent: boolean('is_ibs_cbs_group_sent').notNull().default(true),
  providerSyncedAt: timestamp('provider_synced_at', { withTimezone: true }),
  // NFS-e Nacional (spec 007): `homologacao` (default) or `producao`; production only issues after the owner confirmed it (`production_confirmed_at`).
  environment: varchar('environment', { length: 20 }).notNull().default('homologacao'),
  municipalityIbgeCode: varchar('municipality_ibge_code', { length: 7 }).notNull().default(''),
  // opSimpNac: 1 not a Simples taxpayer, 2 MEI, 3 ME/EPP; regApTribSN only for 3.
  simplesOption: varchar('simples_option', { length: 1 }).notNull().default('3'),
  simplesRegime: varchar('simples_regime', { length: 1 }).notNull().default('1'),
  nationalTaxCode: varchar('national_tax_code', { length: 6 }).notNull().default(''),
  dpsSeries: varchar('dps_series', { length: 5 }).notNull().default('1'),
  // The next DPS number of the company and series; reserved by an atomic UPDATE ... RETURNING, never reused.
  nextDpsNumber: bigint('next_dps_number', { mode: 'number' }).notNull().default(1),
  productionConfirmedAt: timestamp('production_confirmed_at', { withTimezone: true }),
  productionConfirmedBy: uuid('production_confirmed_by'),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// One NFS-e per paid charge. The PDF and XML are copied to the company's private bucket once authorized; the row keeps only their keys.
export const serviceInvoices = pgTable('service_invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id),
  reservationId: uuid('reservation_id').notNull().references(() => reservations.id),
  // Null for a manual note (owner-issued, no charge behind it).
  chargeId: uuid('charge_id'),
  serviceDescription: text('service_description'),
  serviceItems: jsonb('service_items').$type<readonly { readonly description: string; readonly quantity: number; readonly unitCents: number }[]>(),
  providerInvoiceId: varchar('provider_invoice_id', { length: 60 }),
  status: varchar('status', { length: 30 }).notNull(),
  statusDescription: varchar('status_description', { length: 500 }),
  amountCents: integer('amount_cents').notNull(),
  number: varchar('number', { length: 40 }),
  validationCode: varchar('validation_code', { length: 80 }),
  pdfObjectKey: text('pdf_object_key'),
  xmlObjectKey: text('xml_object_key'),
  // NFS-e Nacional: the access key is text (it can carry letters), the DPS number is reserved once per invoice and reused by every retry.
  accessKey: varchar('access_key', { length: 60 }),
  dpsSeries: varchar('dps_series', { length: 5 }),
  dpsNumber: varchar('dps_number', { length: 15 }),
  environment: varchar('environment', { length: 20 }),
  attempts: integer('attempts').notNull().default(0),
  rejectionCode: varchar('rejection_code', { length: 40 }),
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
