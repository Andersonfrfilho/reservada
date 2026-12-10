// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { NotFoundError } from '@/shared/errors/AppError';
import { csvEnumList, sortFields } from '@/shared/http/listQuery';
import { withDateRange } from '@/shared/time/dateRangeQuery';
import { canonicalPhone } from '@/shared/text/formatters';
import { listCompanyDocuments } from '@/modules/whatsapp/whatsappDocuments.service';

import { listRecordConversations, listRecordOrders, listRecordReservations, summarizeRecord, type RecordScope } from './customerRecord.queries';
import { buildAnnotationRoutes, readAnnotations } from './customerAnnotations.routes';
import { CUSTOMERS_BASE_PATH } from './customersModule';

const RECORD_PATH = `${CUSTOMERS_BASE_PATH}/customers/:id`;
const CPF_MASK_PREFIX = '•••.•••.•••-';
const CPF_VISIBLE_DIGITS = 2;
const paging = { page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20) };

export type CustomerRecordDependencies = { readonly database: Database; readonly customers: CustomerModule };

// The client's page: summary card and one paginated list per tab. The ficha is loaded by tenant first, so an id of another company is a 404 and never someone else's history.
export function buildCustomerRecordRoutes(dependencies: CustomerRecordDependencies): RouteDefinition[] {
  const { database, customers } = dependencies;

  async function scopeOf(context: Parameters<typeof actorOf>[0] & { params: Readonly<Record<string, string>> }) {
    const { tenantId } = actorOf(context);
    const aggregate = await customers.repositories.customers.findById({ companyId: tenantId, id: context.params['id'] ?? '' });
    if (!aggregate) throw new NotFoundError('Cliente');
    const phones = [...new Set(aggregate.phones.map((phone) => canonicalPhone(phone.number)))];
    const scope: RecordScope = { database, tenantId, phones };
    return { aggregate, scope, isEmpty: phones.length === 0 };
  }

  const route = { auth: ROUTE_AUTH.STAFF, tag: 'Clientes' } as const;
  const empty = { data: [], pagination: { total: 0, page: 1, perPage: 20 } };
  return [
    defineRoute({
      ...route, method: 'GET', path: `${RECORD_PATH}/summary`, permission: PERMISSION.CUSTOMERS_READ, summary: 'Resumo da ficha: contatos, estadias, pedidos, valor estimado, etiquetas e notas',
      handler: async (context) => {
        const { aggregate, scope, isEmpty } = await scopeOf(context);
        const cpf = aggregate.documents.find((document) => document.name === 'cpf')?.value.replace(/\D/g, '');
        const totals = isEmpty ? { stays: 0, reservations: 0, orders: 0, estimatedCents: 0, withoutPrice: 0, firstContactAt: null, lastContactAt: null } : await summarizeRecord(scope);
        return { data: {
          ...totals, email: aggregate.customer.email ?? null, firstContactAt: totals.firstContactAt ?? aggregate.customer.createdAt.toISOString(),
          maskedCpf: cpf && cpf.length > CPF_VISIBLE_DIGITS ? `${CPF_MASK_PREFIX}${cpf.slice(-CPF_VISIBLE_DIGITS)}` : null, ...readAnnotations(aggregate.customer.attributes),
        } };
      },
    }),
    defineRoute({
      ...route, method: 'GET', path: `${RECORD_PATH}/reservations`, permission: PERMISSION.CUSTOMERS_READ, summary: 'Reservas do cliente (pelo telefone), filtráveis e paginadas',
      querySchema: withDateRange({ status: csvEnumList(RESERVATION_STATUSES), kind: csvEnumList(['lodging', 'event', 'restaurant']), ...sortFields(['code', 'kind', 'checkIn', 'guests', 'status']), ...paging }),
      handler: async (context) => {
        const { scope, isEmpty } = await scopeOf(context);
        if (isEmpty) return empty;
        const { rows, total } = await listRecordReservations(scope, context.query);
        return { data: rows, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      ...route, method: 'GET', path: `${RECORD_PATH}/orders`, permission: PERMISSION.CUSTOMERS_READ, summary: 'Pedidos antecipados do cliente',
      querySchema: withDateRange({ status: csvEnumList(['pending', 'confirmed', 'cancelled', 'delivered']), channel: csvEnumList(['whatsapp', 'site']), ...sortFields(['code', 'scheduledFor', 'channel', 'status', 'totalCents']), ...paging }),
      handler: async (context) => {
        const { scope, isEmpty } = await scopeOf(context);
        if (isEmpty) return empty;
        const { rows, total } = await listRecordOrders(scope, context.query);
        return { data: rows, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      ...route, method: 'GET', path: `${RECORD_PATH}/conversations`, permission: PERMISSION.CONVERSATIONS_MANAGE, summary: 'Conversas do WhatsApp do cliente',
      querySchema: z.object({ mode: csvEnumList(['bot', 'human']), sortDirection: z.enum(['asc', 'desc']).optional(), ...paging }),
      handler: async (context) => {
        const { scope, isEmpty } = await scopeOf(context);
        if (isEmpty) return empty;
        const { rows, total } = await listRecordConversations(scope, context.query);
        return { data: rows, pagination: { total, page: context.query.page, perPage: context.query.perPage } };
      },
    }),
    defineRoute({
      ...route, method: 'GET', path: `${RECORD_PATH}/documents`, permission: PERMISSION.CONVERSATIONS_MANAGE, summary: 'Arquivos enviados e recebidos nas conversas do cliente',
      querySchema: z.object({ fileCategory: csvEnumList(['image', 'document', 'audio', 'video']), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), sortDirection: z.enum(['asc', 'desc']).optional(), ...paging }),
      handler: async (context) => {
        const { scope, isEmpty } = await scopeOf(context);
        if (isEmpty) return empty;
        const { fileCategory, from, to, sortDirection, page, perPage } = context.query;
        const result = await listCompanyDocuments({ database, tenantId: scope.tenantId, phones: scope.phones, categories: fileCategory, from, to, sortDirection, page, limit: perPage });
        return { data: result.documents, pagination: { total: result.total, page, perPage } };
      },
    }),
    ...buildAnnotationRoutes({ customers, recordPath: RECORD_PATH, database }),
  ];
}
