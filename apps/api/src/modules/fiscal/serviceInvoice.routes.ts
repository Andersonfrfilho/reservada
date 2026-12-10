// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';

import { INVOICE_FILE_KIND, INVOICE_FILE_PATH } from './fiscal.constant';
import type { ServiceInvoiceService } from './serviceInvoice.service';

const TAG = 'Nota fiscal';
const UUID = z.string().uuid();
const FILE_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } as const;

const settingsSchema = z.object({
  isAutoIssueEnabled: z.boolean(),
  municipalServiceCode: z.string().trim().max(20),
  municipalServiceName: z.string().trim().max(200),
  serviceDescription: z.string().trim().max(500),
  cnae: z.string().trim().max(10),
  isSimplesNacional: z.boolean(),
  issRate: z.number().min(0).max(5),
  isIssRetained: z.boolean(),
});
const issueSchema = z.object({ chargeId: UUID });
const linkSchema = z.object({ kind: z.enum([INVOICE_FILE_KIND.PDF, INVOICE_FILE_KIND.XML]) });

function idOf(context: RequestContext<unknown, unknown>, name: string): string {
  const parsed = UUID.safeParse(context.params[name]);
  if (!parsed.success) throw new NotFoundError('Nota fiscal');
  return parsed.data;
}

// The NFS-e of the stay: settings and the notes of a reservation. The owner sets the service and taxes and cancels; whoever manages reservations issues and reads. Files open only by a 5-minute signed link.
export function buildServiceInvoiceRoutes({ invoices, database }: { readonly invoices: ServiceInvoiceService; readonly database: Database }): RouteDefinition[] {
  return [
    defineRoute({ method: 'GET', path: '/v1/fiscal/settings', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Como a empresa emite a nota fiscal de serviço (serviço, impostos e emissão automática)',
      handler: async (context) => ({ data: await invoices.getSettings(actorOf(context).tenantId) }) }),
    defineRoute({ method: 'PUT', path: '/v1/fiscal/settings', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Salvar como a empresa emite a nota fiscal de serviço', bodySchema: settingsSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const saved = await invoices.saveSettings({ tenantId: actor.tenantId, actorId: actor.actorId, input: context.body });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.FISCAL_SETTINGS_SAVED, targetKind: 'fiscal_settings', targetId: actor.tenantId,
          metadata: { isAutoIssueEnabled: saved.isAutoIssueEnabled } });
        return { data: saved };
      } }),
    defineRoute({ method: 'GET', path: '/v1/reservations/:id/service-invoices', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Notas fiscais da reserva',
      handler: async (context) => ({ data: await invoices.listForReservation({ tenantId: actorOf(context).tenantId, reservationId: idOf(context, 'id') }) }) }),
    defineRoute({ method: 'POST', path: '/v1/reservations/:id/service-invoices', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Emitir a nota de um pagamento recebido (ou tentar de novo uma com erro)', bodySchema: issueSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const invoice = await invoices.requestManually({ tenantId: actor.tenantId, actorId: actor.actorId, reservationId: idOf(context, 'id'), chargeId: context.body.chargeId });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.SERVICE_INVOICE_REQUESTED, targetKind: 'reservation', targetId: invoice.reservationId, metadata: { invoiceId: invoice.id } });
        return { status: 202, data: invoice };
      } }),
    defineRoute({ method: 'POST', path: '/v1/service-invoices/:id/cancel', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Pedir o cancelamento de uma nota emitida (a prefeitura decide)',
      handler: async (context) => {
        const actor = actorOf(context);
        const invoice = await invoices.cancel({ tenantId: actor.tenantId, invoiceId: idOf(context, 'id') });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.SERVICE_INVOICE_CANCELLED, targetKind: 'reservation', targetId: invoice.reservationId, metadata: { invoiceId: invoice.id } });
        return { data: invoice };
      } }),
    defineRoute({ method: 'POST', path: '/v1/service-invoices/:id/link', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.RESERVATIONS_MANAGE, tag: TAG, summary: 'Link de 5 minutos para abrir o PDF ou o XML da nota', bodySchema: linkSchema,
      handler: async (context) => {
        const actor = actorOf(context);
        const invoiceId = idOf(context, 'id');
        const link = await invoices.linkOf({ tenantId: actor.tenantId, invoiceId, kind: context.body.kind });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.SERVICE_INVOICE_FILE_OPENED, targetKind: 'service_invoice', targetId: invoiceId, metadata: { kind: context.body.kind } });
        return { data: link };
      } }),
    // Public on purpose: a new tab cannot send the bearer token. The signature (HMAC over tenant, note, kind and expiry) is the credential.
    defineRoute({ method: 'GET', path: `${INVOICE_FILE_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Arquivo da nota por link assinado',
      handler: async (context) => {
        const file = await invoices.fileOf(context.params['token'] ?? '');
        if (!file) throw new NotFoundError('Arquivo');
        return { response: new Response(new Uint8Array(file.bytes), { headers: { ...FILE_HEADERS, 'content-type': file.contentType, 'content-disposition': `inline; filename="${file.fileName}"` } }) };
      } }),
  ];
}
