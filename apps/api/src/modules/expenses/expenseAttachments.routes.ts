// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import type { ExpenseAttachmentsService } from './expenseAttachments.service';
import { EXPENSE_ATTACHMENT_FILE_PATH } from './expenses.constant';

const TAG = 'Contas a pagar';
const UUID = z.string().uuid();
const FILE_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } as const;

function idOf(context: RequestContext<unknown, unknown>, name: string): string {
  const parsed = UUID.safeParse(context.params[name]);
  if (!parsed.success) throw new NotFoundError(name === 'attachmentId' ? 'Anexo' : 'Lançamento');
  return parsed.data;
}

function uploadedFile(context: RequestContext<unknown, unknown>): { readonly file: File; readonly occurrenceId: string | undefined } {
  const file = context.formData?.get('file');
  if (!file || typeof file === 'string') throw new ValidationError('Envie o arquivo no campo "file"');
  const occurrence = context.formData?.get('occurrenceId');
  if (occurrence !== null && occurrence !== undefined && (typeof occurrence !== 'string' || !UUID.safeParse(occurrence).success)) throw new ValidationError('Vencimento inválido');
  return { file, occurrenceId: typeof occurrence === 'string' ? occurrence : undefined };
}

// Attachments of an account to pay (bill, receipt, NF-e): private bucket, opened only by a 5-minute signed link. Owner only, like the money itself.
export function buildExpenseAttachmentRoutes(dependencies: { readonly attachments: ExpenseAttachmentsService; readonly database: Database; readonly now?: (() => Date) | undefined }): RouteDefinition[] {
  const { attachments, database } = dependencies;
  const now = () => dependencies.now?.() ?? new Date();
  return [
    defineRoute({ method: 'GET', path: '/v1/expenses/:expenseId/attachments', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Anexos de uma conta a pagar',
      handler: async (context) => ({ data: await attachments.list({ tenantId: actorOf(context).tenantId, expenseId: idOf(context, 'expenseId') }) }) }),
    defineRoute({ method: 'POST', path: '/v1/expenses/:expenseId/attachments', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, multipart: true, summary: 'Anexar boleto, recibo ou nota (PDF, foto ou XML, até 10 MB)',
      handler: async (context) => {
        const actor = actorOf(context);
        const { file, occurrenceId } = uploadedFile(context);
        const attachment = await attachments.add({ tenantId: actor.tenantId, actorId: actor.actorId, expenseId: idOf(context, 'expenseId'), occurrenceId, file });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EXPENSE_ATTACHMENT_ADDED, targetKind: 'expense', targetId: attachment.expenseId,
          metadata: { attachmentId: attachment.id, mimeType: attachment.mimeType, bytes: attachment.bytes } });
        return { status: 201, data: attachment };
      } }),
    defineRoute({ method: 'DELETE', path: '/v1/expense-attachments/:attachmentId', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Remover um anexo',
      handler: async (context) => {
        const actor = actorOf(context);
        const removed = await attachments.remove({ tenantId: actor.tenantId, attachmentId: idOf(context, 'attachmentId') });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EXPENSE_ATTACHMENT_REMOVED, targetKind: 'expense', targetId: removed.expenseId, metadata: { attachmentId: removed.id } });
        return { status: 204 };
      } }),
    defineRoute({ method: 'POST', path: '/v1/expense-attachments/:attachmentId/link', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Link de 5 minutos para abrir o anexo',
      handler: async (context) => {
        const actor = actorOf(context);
        const { url, attachment } = await attachments.linkOf({ tenantId: actor.tenantId, attachmentId: idOf(context, 'attachmentId'), now: now().getTime() });
        await recordAudit({ executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.EXPENSE_ATTACHMENT_OPENED, targetKind: 'expense', targetId: attachment.expenseId, metadata: { attachmentId: attachment.id } });
        return { data: { url } };
      } }),
    // Public on purpose: a new tab cannot send the bearer token. The signature (HMAC over tenant, attachment and expiry) is the credential.
    defineRoute({ method: 'GET', path: `${EXPENSE_ATTACHMENT_FILE_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Anexo por link assinado',
      handler: async (context) => {
        const file = await attachments.fileOf({ token: context.params['token'] ?? '', now: now().getTime() });
        if (!file) throw new NotFoundError('Arquivo');
        const disposition = `inline; filename*=UTF-8''${encodeURIComponent(file.row.fileName)}`;
        return { response: new Response(new Uint8Array(file.bytes), { headers: { ...FILE_HEADERS, 'content-type': file.row.mimeType, 'content-disposition': disposition } }) };
      } }),
  ];
}
