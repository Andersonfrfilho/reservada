// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import type { GuestFiscalDocumentService } from './guestFiscalDocument.service';
import type { ReservationsService } from '@/modules/reservations/reservations.service';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import { fiscalSettingsInputSchema } from './fiscalSettings.schema';
import type { FiscalSettingsService } from './fiscalSettings.service';
import { FISCAL_ENVIRONMENT, INVOICE_CANCEL_REASON_MINIMUM_LENGTH, INVOICE_FILE_CONTENT_TYPE, INVOICE_FILE_KIND, INVOICE_JOB_MAX_ATTEMPTS, INVOICE_ORIGIN, isReissuableInvoice, isReplaceableInvoice, type InvoiceFileKind } from './invoices.constant';
import type { InvoiceIssuanceService, InvoiceRetrySchedule, InvoiceRow } from './invoiceIssuance.service';
import type { ServiceInvoiceIssuerPort } from './serviceInvoiceIssuer.port';

const TAG = 'Notas fiscais';
const testLimiter = createRateLimiter({ limit: 5, windowMs: 60_000 });
const guestLimiter = createRateLimiter({ limit: 20, windowMs: 10 * 60_000 });
import { manualInvoiceBodySchema } from './invoiceManual';
const fileKindSchema = z.enum([INVOICE_FILE_KIND.PDF, INVOICE_FILE_KIND.XML]);
const documentBodySchema = z.object({ document: z.string().trim().min(11).max(20) });
const cancelBodySchema = z.object({ reason: z.string().trim().min(INVOICE_CANCEL_REASON_MINIMUM_LENGTH).max(300) });
const reissueBodySchema = z.object({ confirmProduction: z.boolean().optional() });
const cpfBodySchema = z.object({ cpf: z.string().trim().min(11).max(14) });

// `jobAttempts`/`maxAttempts`/`nextRunAt` come from the active issue_invoice job ("tentativa N de M, próxima às HH:MM"); without one, nextRunAt is null.
export function toStaffInvoiceView(row: InvoiceRow, schedule?: InvoiceRetrySchedule) {
  return {
    id: row.id, reservationId: row.reservationId, status: row.status, statusDescription: row.statusDescription, amountCents: row.amountCents, number: row.number, accessKey: row.accessKey,
    environment: row.environment, origin: row.origin, isManual: row.origin === INVOICE_ORIGIN.MANUAL, description: row.serviceDescription, items: row.serviceItems ?? [], attempts: row.attempts, hasPdf: row.pdfObjectKey !== null, hasXml: row.xmlObjectKey !== null,
    authorizedAt: row.authorizedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), canReissue: isReissuableInvoice(row) || isReplaceableInvoice(row), isReplacement: isReplaceableInvoice(row),
    jobAttempts: schedule?.attempts ?? null, maxAttempts: schedule?.maxAttempts ?? INVOICE_JOB_MAX_ATTEMPTS, nextRunAt: schedule?.nextRunAt.toISOString() ?? null,
  };
}

// What the guest sees: the note's identity and files, never the reason text of a refusal nor internal data.
export function toGuestInvoiceView(row: InvoiceRow) {
  return { id: row.id, status: row.status, number: row.number, amountCents: row.amountCents, authorizedAt: row.authorizedAt?.toISOString() ?? null, hasPdf: row.pdfObjectKey !== null, hasXml: row.xmlObjectKey !== null };
}

export type InvoiceRoutesDependencies = {
  readonly settings: FiscalSettingsService;
  readonly issuer: ServiceInvoiceIssuerPort;
  readonly invoices: InvoiceIssuanceService;
};

function fileResponse(params: { readonly bytes: Buffer; readonly kind: InvoiceFileKind; readonly number: string | null }): Response {
  const name = `nfse-${params.number ?? 'nota'}.${params.kind}`;
  return new Response(params.bytes, { headers: { 'content-type': INVOICE_FILE_CONTENT_TYPE[params.kind], 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}

export function buildInvoiceRoutes({ settings, issuer, invoices }: InvoiceRoutesDependencies): RouteDefinition[] {
  const owner = PERMISSION.COMPANY_MANAGE;
  const team = PERMISSION.RESERVATIONS_MANAGE;
  return [
    defineRoute({ method: 'GET', path: '/v1/company/fiscal-settings', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Dados fiscais da NFS-e Nacional',
      handler: async (context) => ({ data: await settings.get(actorOf(context).tenantId) }) }),
    defineRoute({ method: 'PUT', path: '/v1/company/fiscal-settings', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Salvar os dados fiscais da NFS-e Nacional', bodySchema: fiscalSettingsInputSchema,
      handler: async (context) => ({ data: await settings.save({ ...actorOf(context), input: context.body }) }) }),
    defineRoute({ method: 'POST', path: '/v1/company/fiscal-settings/test', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Testar a conexão com o Sistema Nacional (só homologação; não emite nada)',
      handler: async (context) => {
        const actor = actorOf(context);
        testLimiter.consume(actor.actorId);
        const blocked = await settings.connectionTestBlock(actor.tenantId);
        const company = blocked === undefined ? await settings.companyForTest(actor.tenantId) : undefined;
        const outcome = blocked !== undefined || !company ? { ok: false, message: blocked ?? 'Preencha o código IBGE do município e salve.' }
          : company.environment !== FISCAL_ENVIRONMENT.HOMOLOGATION ? { ok: false, message: 'O teste de conexão só roda em homologação.' } : await issuer.testConnection({ company });
        await settings.auditConnectionTest({ ...actor, ok: outcome.ok });
        return { data: outcome };
      } }),
    defineRoute({ method: 'GET', path: '/v1/reservations/:id/invoices', auth: ROUTE_AUTH.STAFF, permission: team, tag: TAG, summary: 'Notas fiscais da reserva',
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const rows = await invoices.listByReservation({ tenantId, reservationId: context.params['id'] ?? '' });
        const schedules = await invoices.retrySchedulesOf({ tenantId, invoiceIds: rows.map((row) => row.id) });
        return { data: rows.map((row) => toStaffInvoiceView(row, schedules.get(row.id))) };
      } }),
    defineRoute({ method: 'GET', path: '/v1/reservations/:id/invoice-suggestion', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Dados para emitir uma nota manual da reserva',
      handler: async (context) => ({ data: await invoices.manualSuggestion({ tenantId: actorOf(context).tenantId, reservationId: context.params['id'] ?? '' }) }) }),
    defineRoute({ method: 'POST', path: '/v1/reservations/:id/invoices/manual', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Emitir uma nota manual (itens digitados pelo dono)', bodySchema: manualInvoiceBodySchema,
      handler: async (context) => ({ data: toStaffInvoiceView(await invoices.requestManual({ ...actorOf(context), reservationId: context.params['id'] ?? '', items: context.body.items, takerDocument: context.body.takerDocument, confirmProduction: context.body.confirmProduction, isOwner: context.staff?.role === 'owner' })) }) }),
    defineRoute({ method: 'POST', path: '/v1/invoices/:id/reissue', auth: ROUTE_AUTH.STAFF, permission: team, tag: TAG, summary: 'Emitir de novo uma nota que não saiu',  bodySchema: reissueBodySchema,
      handler: async (context) => ({ data: toStaffInvoiceView(await invoices.requestReissue({ ...actorOf(context), invoiceId: context.params['id'] ?? '', isOwner: context.staff?.role === 'owner', confirmProduction: context.body.confirmProduction === true })) }) }),
    defineRoute({ method: 'PUT', path: '/v1/invoices/:id/taker-document', auth: ROUTE_AUTH.STAFF, permission: team, tag: TAG, summary: 'Informar o CPF ou CNPJ de quem pagou e emitir (o documento não é guardado)', bodySchema: documentBodySchema,
      handler: async (context) => ({ data: toStaffInvoiceView(await invoices.issueWithTypedDocument({ ...actorOf(context), invoiceId: context.params['id'] ?? '', document: context.body.document })) }) }),
    defineRoute({ method: 'POST', path: '/v1/invoices/:id/cancel', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Cancelar uma nota autorizada', bodySchema: cancelBodySchema,
      handler: async (context) => ({ data: toStaffInvoiceView(await invoices.cancel({ ...actorOf(context), invoiceId: context.params['id'] ?? '', reason: context.body.reason })) }) }),
    defineRoute({ method: 'GET', path: '/v1/invoices/:id/files/:kind', auth: ROUTE_AUTH.STAFF, permission: team, tag: TAG, summary: 'Baixar o PDF ou o XML da nota',
      handler: async (context) => {
        const kind = fileKindSchema.parse(context.params['kind']);
        const { bytes, invoice } = await invoices.readFile({ tenantId: actorOf(context).tenantId, invoiceId: context.params['id'] ?? '', kind });
        return { response: fileResponse({ bytes, kind, number: invoice.number }) };
      } }),
  ];
}

export type GuestInvoiceRoutesDependencies = {
  readonly invoices: InvoiceIssuanceService;
  readonly fiscalDocuments: GuestFiscalDocumentService;
  readonly reservationsService: Pick<ReservationsService, 'listForGuest'>;
  readonly activeGuestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal>;
};

export function buildGuestInvoiceRoutes({ invoices, fiscalDocuments, reservationsService, activeGuestOf }: GuestInvoiceRoutesDependencies): RouteDefinition[] {
  // BOLA: the reservation must be the guest's own; a code that is not theirs answers like one that does not exist.
  async function ownReservation(context: RequestContext<unknown, unknown>, principal: GuestPrincipal) {
    const rows = await reservationsService.listForGuest({ tenantId: principal.tenantId, guestAccountId: principal.guestId });
    const row = rows.find((candidate) => candidate.code === (context.params['code'] ?? ''));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
  return [
    defineRoute({ method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/invoices', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Notas fiscais da própria reserva',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        const row = await ownReservation(context, principal);
        return { data: (await invoices.listByReservation({ tenantId: principal.tenantId, reservationId: row.id })).map(toGuestInvoiceView) };
      } }),
    defineRoute({ method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/invoices/:invoiceId/:kind', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Baixar o PDF ou o XML da própria nota',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        guestLimiter.consume(`${context.ip}:${principal.guestId}`);
        const row = await ownReservation(context, principal);
        const kind = fileKindSchema.parse(context.params['kind']);
        const { bytes, invoice } = await invoices.readFile({ tenantId: principal.tenantId, invoiceId: context.params['invoiceId'] ?? '', kind, reservationId: row.id });
        return { response: fileResponse({ bytes, kind, number: invoice.number }) };
      } }),
    defineRoute({ method: 'POST', path: '/v1/public/:slug/guests/me/fiscal-document', auth: ROUTE_AUTH.PUBLIC, tag: TAG, bodySchema: cpfBodySchema,
      summary: 'Informar o CPF para receber a nota fiscal (confere com o CPF da conta, guarda e retoma as notas que esperavam)',
      handler: async (context) => {
        const principal = await activeGuestOf(context);
        guestLimiter.consume(`${context.ip}:${principal.guestId}`);
        const scope = { tenantId: principal.tenantId, guestAccountId: principal.guestId };
        await fiscalDocuments.keep({ ...scope, cpf: context.body.cpf, ip: context.ip });
        return { data: { resumed: await invoices.requeueWaitingForGuest({ ...scope, ip: context.ip }) } };
      } }),
  ];
}
