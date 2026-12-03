// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_KIND, CHARGE_STATUS } from '@adatechnology/payment-contracts';
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { csvEnumList } from '@/shared/http/listQuery';

import { CHARGE_SORT_COLUMN, type ChargeSortKey, type StaffChargesService } from './staffCharges.service';

const TAG = 'Pagamentos';
const PATH = '/v1/payments/charges';
const MAXIMUM_PAGE_SIZE = 100;
const SORT_KEYS = Object.keys(CHARGE_SORT_COLUMN) as [ChargeSortKey, ...ChargeSortKey[]];
const STATUSES = Object.values(CHARGE_STATUS) as [string, ...string[]];
const KINDS = Object.values(CHARGE_KIND) as [string, ...string[]];

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAXIMUM_PAGE_SIZE).default(20),
  reference: z.string().max(100).optional(),
  statuses: csvEnumList(STATUSES),
  kinds: csvEnumList(KINDS),
  search: z.string().max(100).optional(),
  sort: z.enum(SORT_KEYS).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

// The team reads and cancels the company's charges here; refunds, desk records and receipts get their own routes (T3.6, T3.7).
export function buildStaffChargesRoutes({ staffCharges }: { readonly staffCharges: StaffChargesService }): RouteDefinition[] {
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
      method: 'GET', path: `${PATH}/:id`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Detalhe da cobrança com os estornos',
      handler: async (context) => ({ data: await staffCharges.detail({ tenantId: actorOf(context).tenantId, chargeId: chargeIdOf(context.params) }) }),
    }),
    defineRoute({
      method: 'POST', path: `${PATH}/:id/cancel`, auth: ROUTE_AUTH.STAFF, permission, tag: TAG, summary: 'Cancelar uma cobrança em aberto (paga, estornada ou cancelada: 409)',
      handler: async (context) => ({ data: await staffCharges.cancel({ actor: actorOf(context), chargeId: chargeIdOf(context.params) }) }),
    }),
  ];
}
