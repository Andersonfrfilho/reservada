// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { charges } from '@adatechnology/payment-module/schema';
import { and, count, desc, eq, isNull, like, ne, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations, serviceInvoices } from '@/infra/database/schema';
import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from '@/modules/payments/reservationCharge.constant';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';

import { INVOICE_FILE_KIND, SERVICE_INVOICE_STATUS, type InvoiceFileKind } from './serviceInvoice.constant';

export const SERVICE_INVOICE_FILE_PATH = '/v1/service-invoice-files';
const FILE_LINK_LIFETIME_MS = 5 * 60_000;
const FILE_SIGNING_CONTEXT = 'service-invoice-file';

export type ServiceInvoiceView = {
  readonly id: string;
  readonly reservationId: string;
  readonly reservationCode: string;
  readonly chargeId: string;
  readonly status: string;
  readonly statusDescription: string | null;
  readonly amountCents: number;
  readonly number: string | null;
  readonly validationCode: string | null;
  readonly hasPdf: boolean;
  readonly hasXml: boolean;
  readonly origin: string;
  readonly createdAt: string;
  readonly authorizedAt: string | null;
};

const viewColumns = {
  id: serviceInvoices.id, reservationId: serviceInvoices.reservationId, reservationCode: reservations.code, chargeId: serviceInvoices.chargeId, status: serviceInvoices.status,
  statusDescription: serviceInvoices.statusDescription, amountCents: serviceInvoices.amountCents, number: serviceInvoices.number, validationCode: serviceInvoices.validationCode,
  pdfObjectKey: serviceInvoices.pdfObjectKey, xmlObjectKey: serviceInvoices.xmlObjectKey, origin: serviceInvoices.origin, createdAt: serviceInvoices.createdAt, authorizedAt: serviceInvoices.authorizedAt,
};

type ViewRow = Omit<ServiceInvoiceView, 'hasPdf' | 'hasXml' | 'createdAt' | 'authorizedAt'> & {
  readonly pdfObjectKey: string | null;
  readonly xmlObjectKey: string | null;
  readonly createdAt: Date;
  readonly authorizedAt: Date | null;
};

function toView(row: ViewRow): ServiceInvoiceView {
  return {
    id: row.id, reservationId: row.reservationId, reservationCode: row.reservationCode, chargeId: row.chargeId, status: row.status, statusDescription: row.statusDescription, amountCents: row.amountCents,
    number: row.number, validationCode: row.validationCode, hasPdf: row.pdfObjectKey !== null, hasXml: row.xmlObjectKey !== null, origin: row.origin,
    createdAt: row.createdAt.toISOString(), authorizedAt: row.authorizedAt?.toISOString() ?? null,
  };
}

export async function listServiceInvoices(params: { readonly database: Database; readonly tenantId: string; readonly status?: string | undefined; readonly page: number; readonly perPage: number }) {
  const where = and(eq(serviceInvoices.tenantId, params.tenantId), params.status ? eq(serviceInvoices.status, params.status) : undefined);
  const [rows, [total]] = await Promise.all([
    params.database.select(viewColumns).from(serviceInvoices).innerJoin(reservations, eq(reservations.id, serviceInvoices.reservationId)).where(where)
      .orderBy(desc(serviceInvoices.createdAt)).limit(params.perPage).offset((params.page - 1) * params.perPage),
    params.database.select({ value: count() }).from(serviceInvoices).where(where),
  ]);
  return { data: rows.map(toView), pagination: { total: total?.value ?? 0, page: params.page, perPage: params.perPage } };
}

// Paid stay charges that went through the provider and have no note yet: what "Emitir nota" can act on.
export async function listChargesWithoutInvoice(params: { readonly database: Database; readonly tenantId: string }) {
  const rows = await params.database.select({ chargeId: charges.id, amountCents: charges.amountCents, refundedCents: charges.refundedCents, purpose: charges.purpose, paidAt: charges.updatedAt, reservationCode: reservations.code })
    .from(charges).innerJoin(reservations, sql`${charges.reference} = ${RESERVATION_CHARGE_REFERENCE_PREFIX} || ${reservations.id}::text`).leftJoin(serviceInvoices, eq(serviceInvoices.chargeId, charges.id))
    .where(and(eq(charges.tenantKey, params.tenantId), like(charges.reference, `${RESERVATION_CHARGE_REFERENCE_PREFIX}%`), eq(charges.status, CHARGE_STATUS.APPROVED),
      ne(charges.purpose, RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT), isNull(charges.manualMethod), isNull(serviceInvoices.id), eq(reservations.tenantId, params.tenantId)))
    .orderBy(desc(charges.updatedAt)).limit(100);
  return rows.map((row) => ({ chargeId: row.chargeId, reservationCode: row.reservationCode, purpose: row.purpose, amountCents: row.amountCents - row.refundedCents, paidAt: row.paidAt.toISOString() }));
}

// The guest sees only the notes already issued for their own reservation.
export async function listGuestInvoices(params: { readonly database: Database; readonly tenantId: string; readonly reservationId: string }) {
  const rows = await params.database.select(viewColumns).from(serviceInvoices).innerJoin(reservations, eq(reservations.id, serviceInvoices.reservationId))
    .where(and(eq(serviceInvoices.tenantId, params.tenantId), eq(serviceInvoices.reservationId, params.reservationId), eq(serviceInvoices.status, SERVICE_INVOICE_STATUS.AUTHORIZED)))
    .orderBy(desc(serviceInvoices.createdAt));
  return rows.map(toView);
}

export function buildInvoiceFileLink(params: { readonly secret: string; readonly tenantId: string; readonly invoiceId: string; readonly kind: InvoiceFileKind; readonly now: number }): string {
  const claims = { key: `${params.tenantId}:${params.invoiceId}:${params.kind}`, disposition: 'attachment' as const, expiresAt: params.now + FILE_LINK_LIFETIME_MS };
  return `${SERVICE_INVOICE_FILE_PATH}/${createMediaToken({ secret: params.secret, context: FILE_SIGNING_CONTEXT, claims })}`;
}

export function readInvoiceFileLink(params: { readonly secret: string; readonly token: string; readonly now: number }): { readonly tenantId: string; readonly invoiceId: string; readonly kind: InvoiceFileKind } | undefined {
  const claims = readMediaToken({ secret: params.secret, context: FILE_SIGNING_CONTEXT, token: params.token, now: params.now });
  const [tenantId, invoiceId, kind] = claims?.key.split(':') ?? [];
  if (!tenantId || !invoiceId || (kind !== INVOICE_FILE_KIND.PDF && kind !== INVOICE_FILE_KIND.XML)) return undefined;
  return { tenantId, invoiceId, kind };
}
