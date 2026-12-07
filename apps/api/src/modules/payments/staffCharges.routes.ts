// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_KIND, CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { z } from 'zod';

import { createRateLimiter } from '@/infra/http/rateLimiter';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { csvEnumList } from '@/shared/http/listQuery';

import { CHARGE_SORT_COLUMN, type ChargeSortKey, type StaffChargesService } from './staffCharges.service';
import { MAXIMUM_RECEIPT_BYTES, RECEIPT_PATH, type DeskPaymentsService } from './deskPayments.service';
import type { StaffRefundsService } from './staffRefunds.service';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/charges';
const MAXIMUM_PAGE_SIZE = 100;
const SORT_KEYS = Object.keys(CHARGE_SORT_COLUMN) as [ChargeSortKey, ...ChargeSortKey[]];
const STATUSES = Object.values(CHARGE_STATUS) as [string, ...string[]];
const KINDS = Object.values(CHARGE_KIND) as [string, ...string[]];

const MAXIMUM_REASON_LENGTH = 300;
const retentionSchema = z.object({ reason: z.string().trim().min(1, 'Escreva o motivo da retenção').max(MAXIMUM_REASON_LENGTH) });
const proposeRefundSchema = z.object({
  amountCents: z.number().int().positive(),
  reason: z.string().trim().min(3, 'Escreva o motivo do estorno').max(MAXIMUM_REASON_LENGTH),
  idempotencyKey: z.string().trim().min(8).max(100),
});
const deskRecordSchema = z.object({
  reference: z.string().trim().min(1).max(100),
  purpose: z.string().trim().min(1).max(40),
  amountCents: z.number().int().positive(),
  method: z.string().trim().min(1).max(20),
  receiptObjectKey: z.string().trim().min(1).max(200).optional(),
});
// One e-mail per charge each few minutes: "Reenviar" clicked twice never floods the guest.
const resendLimiter = createRateLimiter({ limit: 3, windowMs: 10 * 60_000 });
const RECEIPT_HEADERS = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline' } as const;
const REFUND_SEND_STEPS = { send: 'sent', retry: 'retried', reconcile: 'reconciled' } as const;

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAXIMUM_PAGE_SIZE).default(20),
  reference: z.string().max(100).optional(),
  statuses: csvEnumList(STATUSES),
  kinds: csvEnumList(KINDS),
  search: z.string().max(100).optional(),
  // "Só esta página" of the export: the rows on the screen, by id (at most one page).
  ids: z.string().transform((text) => text.split(',').filter(Boolean)).pipe(z.array(z.string().uuid()).max(MAXIMUM_PAGE_SIZE)).optional(),
  sort: z.enum(SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

// The team reads and cancels the company's charges here; refunds, desk records and receipts get their own routes (T3.6, T3.7).
type StaffChargesRoutesDependencies = { readonly staffCharges: StaffChargesService; readonly staffRefunds: StaffRefundsService; readonly deskPayments: DeskPaymentsService };

export function buildStaffChargesRoutes({ staffCharges, staffRefunds, deskPayments }: StaffChargesRoutesDependencies): RouteDefinition[] {
  const permission = PERMISSION.RESERVATIONS_MANAGE;
  const chargeIdOf = (params: Readonly<Record<string, string>>): string => params['id'] ?? '';
  return [
    defineRoute({
      method: 'GET', path: PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Cobranças da empresa (por página; filtro por reserva, status e forma)', querySchema: listQuerySchema,
      handler: async (context) => {
        const page = await staffCharges.list({ tenantId: actorOf(context).tenantId, ...context.query });
        return { data: page.data, pagination: page.pagination };
      },
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:id/resend`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Reenviar ao hóspede uma cobrança em aberto (e-mail com o botão para pagar na área do hóspede)',
      handler: async (context) => {
        resendLimiter.consume(`${actorOf(context).actorId}:${chargeIdOf(context.params)}`);
        await staffCharges.resend({ actor: actorOf(context), chargeId: chargeIdOf(context.params) });
        return { status: 204 };
      },
    }),
    defineRoute({
      method: 'GET', path: `${PATH}/:id`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Detalhe da cobrança com os estornos',
      handler: async (context) => ({ data: await staffCharges.detail({ tenantId: actorOf(context).tenantId, chargeId: chargeIdOf(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:id/cancel`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Cancelar uma cobrança em aberto (paga, estornada ou cancelada: 409)',
      handler: async (context) => ({ data: await staffCharges.cancel({ actor: actorOf(context), chargeId: chargeIdOf(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/desk`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Registrar pagamento no balcão (débito, dinheiro ou transferência; Pix, cartão e boleto: 400)', bodySchema: deskRecordSchema,
      handler: async (context) => ({ data: await deskPayments.record({ actor: actorOf(context), ...context.body }) }),
    }),
    defineRoute({
      method: 'GET', path: `${PATH}/:id/receipt-url`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Link assinado de 5 minutos para o comprovante do balcão',
      handler: async (context) => ({ data: { url: await deskPayments.receiptUrl({ tenantId: actorOf(context).tenantId, chargeId: chargeIdOf(context.params) }) } }),
    }),
    defineRoute({
      method: 'POST', path: RECEIPT_PATH, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, multipart: true, summary: 'Enviar o comprovante do balcão (PDF, JPG ou PNG, até 8 MB) para o bucket privado',
      handler: async (context) => {
        const file = context.formData?.get('file');
        if (!file || typeof file === 'string') throw new ValidationError('Envie o comprovante no campo "file"');
        if (file.size > MAXIMUM_RECEIPT_BYTES) throw new ValidationError('O comprovante passa de 8 MB');
        return { data: await deskPayments.uploadReceipt({ tenantId: actorOf(context).tenantId, bytes: new Uint8Array(await file.arrayBuffer()) }) };
      },
    }),
    // The signed link opens the file without a session (the token is the permission, 5 minutes); a bad or old token is a plain 404.
    defineRoute({
      method: 'GET', path: `${RECEIPT_PATH}/:token`, auth: ROUTE_AUTH.PUBLIC, tag: TAG, summary: 'Comprovante por link assinado',
      handler: async (context) => {
        const file = await deskPayments.openReceipt(context.params['token'] ?? '');
        if (!file) throw new NotFoundError('Comprovante');
        return { response: new Response(new Uint8Array(file.bytes), { status: 200, headers: { ...RECEIPT_HEADERS, 'content-type': file.contentType } }) };
      },
    }),
    // Keeping what is left of a paid security deposit (nothing refunded): the owner, with the reason in writing.
    defineRoute({
      method: 'POST', path: `${PATH}/:id/retention`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Reter a caução paga (com o motivo por escrito)', bodySchema: retentionSchema,
      handler: async (context) => ({ data: await staffRefunds.retain({ actor: actorOf(context), chargeId: chargeIdOf(context.params), reason: context.body.reason }) }),
    }),
    // The team proposes; only the owner (another person than the proposer, the module checks) approves and sends it to the provider.
    defineRoute({
      method: 'POST', path: `${PATH}/:id/refunds`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Propor um estorno (valor e motivo; aguarda aprovação)', bodySchema: proposeRefundSchema,
      handler: async (context) => ({ data: await staffRefunds.propose({ actor: actorOf(context), chargeId: chargeIdOf(context.params), ...context.body }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:id/refunds/:refundId/approve`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: 'Aprovar um estorno proposto por outra pessoa',
      handler: async (context) => ({ data: await staffRefunds.approve({ actor: actorOf(context), chargeId: chargeIdOf(context.params), refundId: context.params['refundId'] ?? '' }) }),
    }),
    ...(Object.keys(REFUND_SEND_STEPS) as (keyof typeof REFUND_SEND_STEPS)[]).map((action) => defineRoute({
      method: 'POST', path: `${PATH}/:id/refunds/:refundId/${action}`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: TAG, summary: `Estorno aprovado: ${action === 'send' ? 'enviar à Stripe' : action === 'retry' ? 'tentar o envio de novo' : 'conferir na Stripe um envio que não concluiu'}`,
      handler: async (context) => ({ data: await staffRefunds.send({ actor: actorOf(context), chargeId: chargeIdOf(context.params), refundId: context.params['refundId'] ?? '', step: REFUND_SEND_STEPS[action] }) }),
    })),
  ];
}
