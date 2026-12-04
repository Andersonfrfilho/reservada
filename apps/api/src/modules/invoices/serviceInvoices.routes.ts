// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type GuestPrincipal, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter } from '@/infra/http/rateLimiter';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { NotFoundError } from '@/shared/errors/AppError';

import { fiscalSettingsSchema, type FiscalSettingsService } from './fiscalSettings.service';
import { INVOICE_FILE_KIND, SERVICE_INVOICE_STATUS } from './serviceInvoice.constant';
import type { ServiceInvoicesService } from './serviceInvoices.service';
import { buildInvoiceFileLink, listChargesWithoutInvoice, listGuestInvoices, listServiceInvoices, readInvoiceFileLink, SERVICE_INVOICE_FILE_PATH } from './serviceInvoiceViews';

const TAG = 'Nota fiscal';
const PATH = '/v1/service-invoices';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FILE_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } as const;
const MAXIMUM_PER_PAGE = 100;
// Each of these reaches the provider: kept away from being a probe or a flood.
const providerLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
const guestLimiter = createRateLimiter({ limit: 60, windowMs: 10 * 60_000 });

const listQuerySchema = z.object({
  status: z.enum(Object.values(SERVICE_INVOICE_STATUS) as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(MAXIMUM_PER_PAGE).default(20),
});
const requestSchema = z.object({ chargeId: z.string().uuid() });
const registrationSchema = z.object({ rpsSerie: z.string().trim().max(10).optional(), rpsNumber: z.number().int().min(0).optional() });
const fileLinkSchema = z.object({ kind: z.enum([INVOICE_FILE_KIND.PDF, INVOICE_FILE_KIND.XML]) });

type Dependencies = {
  readonly database: Database;
  readonly fiscalSettings: FiscalSettingsService;
  readonly invoices: ServiceInvoicesService;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

type GuestDependencies = Pick<Dependencies, 'database' | 'signingSecret' | 'now'> & { readonly guestOf: (context: RequestContext<unknown, unknown>) => Promise<GuestPrincipal> };

function invoiceIdOf(value: string | undefined): string {
  if (!value || !UUID_PATTERN.test(value)) throw new NotFoundError('Nota fiscal');
  return value;
}

export function buildServiceInvoiceRoutes(dependencies: Dependencies): RouteDefinition[] {
  const { database, fiscalSettings, invoices } = dependencies;
  const owner = PERMISSION.COMPANY_MANAGE;
  const now = () => dependencies.now?.() ?? new Date();
  return [
    defineRoute({ method: 'GET', path: '/v1/fiscal-settings', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Dados da nota fiscal da empresa',
      handler: async (context) => ({ data: await fiscalSettings.get(actorOf(context).tenantId) }) }),
    defineRoute({ method: 'PUT', path: '/v1/fiscal-settings', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Salvar os dados da nota fiscal', bodySchema: fiscalSettingsSchema,
      handler: async (context) => ({ data: await fiscalSettings.save({ ...actorOf(context), input: context.body }) }) }),
    defineRoute({ method: 'GET', path: '/v1/fiscal-settings/municipal-options', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'O que a prefeitura da empresa pede (pelo Asaas)',
      handler: async (context) => { const actor = actorOf(context); providerLimiter.consume(actor.actorId); return { data: await fiscalSettings.municipalOptions(actor.tenantId) }; } }),
    defineRoute({ method: 'POST', path: '/v1/fiscal-settings/registration', auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Enviar os dados fiscais e o certificado ao Asaas', bodySchema: registrationSchema,
      handler: async (context) => { const actor = actorOf(context); providerLimiter.consume(actor.actorId); return { data: await fiscalSettings.registerAtProvider({ ...actor, rpsSerie: context.body.rpsSerie, rpsNumber: context.body.rpsNumber }) }; } }),
    defineRoute({ method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Notas fiscais (paginado no servidor)', querySchema: listQuerySchema,
      handler: async (context) => listServiceInvoices({ database, tenantId: actorOf(context).tenantId, status: context.query.status, page: context.query.page, perPage: context.query.perPage }) }),
    defineRoute({ method: 'GET', path: `${PATH}/pending-charges`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Pagamentos recebidos ainda sem nota',
      handler: async (context) => ({ data: await listChargesWithoutInvoice({ database, tenantId: actorOf(context).tenantId }) }) }),
    defineRoute({ method: 'POST', path: PATH, auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Emitir a nota de um pagamento', bodySchema: requestSchema,
      handler: async (context) => ({ response: Response.json({ data: await invoices.requestFromPanel({ ...actorOf(context), chargeId: context.body.chargeId }) }, { status: 201 }) }) }),
    defineRoute({ method: 'POST', path: `${PATH}/:invoiceId/cancel`, auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Cancelar uma nota emitida',
      handler: async (context) => { const actor = actorOf(context); providerLimiter.consume(actor.actorId); return { data: await invoices.cancel({ ...actor, invoiceId: invoiceIdOf(context.params['invoiceId']) }) }; } }),
    defineRoute({ method: 'POST', path: `${PATH}/:invoiceId/retry`, auth: ROUTE_AUTH.STAFF, permission: owner, tag: TAG, summary: 'Enviar de novo uma nota com erro',
      handler: async (context) => ({ data: await invoices.retry({ ...actorOf(context), invoiceId: invoiceIdOf(context.params['invoiceId']) }) }) }),
    defineRoute({ method: 'POST', path: `${PATH}/:invoiceId/refresh`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Consultar a nota de novo no Asaas',
      handler: async (context) => {
        const actor = actorOf(context);
        providerLimiter.consume(actor.actorId);
        const invoiceId = invoiceIdOf(context.params['invoiceId']);
        await invoices.sync({ tenantId: actor.tenantId, invoiceId }).catch(() => undefined);
        return { data: await invoices.rowOf({ tenantId: actor.tenantId, invoiceId }) };
      } }),
    defineRoute({ method: 'POST', path: `${PATH}/:invoiceId/file-link`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Link de 5 min para o PDF ou XML da nota', bodySchema: fileLinkSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const row = await invoices.rowOf({ tenantId: actor.tenantId, invoiceId: invoiceIdOf(context.params['invoiceId']) });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.SERVICE_INVOICE_FILE_OPENED, targetKind: 'reservation', targetId: row.reservationId, metadata: { invoiceId: row.id, kind: context.body.kind } });
        return { data: { url: buildInvoiceFileLink({ secret: dependencies.signingSecret, tenantId: actor.tenantId, invoiceId: row.id, kind: context.body.kind, now: now().getTime() }) } };
      } }),
    defineRoute({ method: 'GET', path: `${SERVICE_INVOICE_FILE_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'PDF ou XML da nota por link assinado',
      handler: async (context) => {
        const claims = readInvoiceFileLink({ secret: dependencies.signingSecret, token: context.params['token'] ?? '', now: now().getTime() });
        const file = claims ? await invoices.fileOf(claims) : undefined;
        if (!claims || !file) throw new NotFoundError('Arquivo');
        const isPdf = claims.kind === INVOICE_FILE_KIND.PDF;
        const filename = `nota-fiscal-${file.row.number ?? file.row.id.slice(0, 8)}.${claims.kind}`;
        return { response: new Response(new Uint8Array(file.bytes), { headers: { ...FILE_HEADERS, 'content-type': isPdf ? 'application/pdf' : 'application/xml', 'content-disposition': `attachment; filename="${filename}"` } }) };
      } }),
  ];
}

// The guest's own issued notes, with 5-minute links to the PDF and XML.
export function buildGuestInvoiceRoutes(dependencies: GuestDependencies): RouteDefinition[] {
  const { database } = dependencies;
  const now = () => dependencies.now?.() ?? new Date();
  return [
    defineRoute({ method: 'GET', path: '/v1/public/:slug/guests/me/reservations/:code/invoices', auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Notas fiscais da minha reserva',
      handler: async (context) => {
        const principal = await dependencies.guestOf(context);
        guestLimiter.consume(`${context.ip}:${principal.guestId}`);
        const [reservation] = await database.select({ id: reservations.id }).from(reservations)
          .where(and(eq(reservations.tenantId, principal.tenantId), eq(reservations.code, (context.params['code'] ?? '').toUpperCase()), eq(reservations.guestAccountId, principal.guestId)));
        if (!reservation) throw new NotFoundError('Reserva');
        const list = await listGuestInvoices({ database, tenantId: principal.tenantId, reservationId: reservation.id });
        return { data: list.map((invoice) => ({
          id: invoice.id, number: invoice.number, amountCents: invoice.amountCents, authorizedAt: invoice.authorizedAt,
          pdfUrl: invoice.hasPdf ? buildInvoiceFileLink({ secret: dependencies.signingSecret, tenantId: principal.tenantId, invoiceId: invoice.id, kind: INVOICE_FILE_KIND.PDF, now: now().getTime() }) : null,
          xmlUrl: invoice.hasXml ? buildInvoiceFileLink({ secret: dependencies.signingSecret, tenantId: principal.tenantId, invoiceId: invoice.id, kind: INVOICE_FILE_KIND.XML, now: now().getTime() }) : null,
        })) };
      } }),
  ];
}
