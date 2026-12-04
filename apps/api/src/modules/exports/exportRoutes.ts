// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Database } from '@/infra/database/connection';
import type { RouteDefinition } from '@/infra/http/http.types';
import { CUSTOMERS_BASE_PATH } from '@/modules/customers/customersModule';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ExportColumn } from '@/shared/http/exportFormats';
import { buildListExportRoute, createExportRateLimiter, type ExportAuditEvent, type ListExportDependencies } from '@/shared/http/listExport';

import { AUDIT_COLUMNS, CHARGE_COLUMNS, MESSAGE_COLUMNS, CUSTOMER_COLUMNS, DOCUMENT_COLUMNS, ORDER_COLUMNS, RESERVATION_COLUMNS, STAFF_COLUMNS } from './exportAreas';

type ExportArea<TRow> = {
  readonly listPath: string;
  readonly area: string;
  readonly fileName: string;
  readonly sheetName: string;
  readonly summary: string;
  readonly columns: readonly ExportColumn<TRow>[];
  readonly pageSizeKey?: string;
};

type AreaBuilder = (params: { readonly routes: readonly RouteDefinition[]; readonly dependencies: ListExportDependencies; readonly rateLimiter: ReturnType<typeof createExportRateLimiter> }) => RouteDefinition;

// `listPath` is the route of the list itself: the export runs its handler, so search, filters and sort are never rebuilt here.
function defineArea<TRow>(entry: ExportArea<TRow>): AreaBuilder {
  return ({ routes, dependencies, rateLimiter }) => {
    const listRoute = routes.find((route) => route.method === 'GET' && route.path === entry.listPath);
    if (!listRoute) throw new Error(`Export area ${entry.area}: list route ${entry.listPath} is not registered`);
    return buildListExportRoute({ definition: { ...entry, listRoute }, dependencies, rateLimiter });
  };
}

const EXPORT_AREAS: readonly AreaBuilder[] = [
  defineArea({ listPath: '/v1/reservations', area: 'reservations', fileName: 'reservas', sheetName: 'Reservas', summary: 'Exportar reservas (CSV ou XLSX; todos os resultados do filtro ou só a página)', columns: RESERVATION_COLUMNS }),
  defineArea({ listPath: '/v1/orders', area: 'orders', fileName: 'pedidos', sheetName: 'Pedidos', summary: 'Exportar pedidos antecipados (CSV ou XLSX)', columns: ORDER_COLUMNS }),
  defineArea({ listPath: `${CUSTOMERS_BASE_PATH}/list`, area: 'customers', fileName: 'clientes', sheetName: 'Clientes', summary: 'Exportar clientes (CSV ou XLSX)', columns: CUSTOMER_COLUMNS }),
  defineArea({ listPath: '/v1/audit', area: 'audit', fileName: 'atividade', sheetName: 'Atividade', summary: 'Exportar a atividade do painel (CSV ou XLSX)', columns: AUDIT_COLUMNS }),
  defineArea({ listPath: '/v1/whatsapp/documents', area: 'documents', fileName: 'documentos', sheetName: 'Documentos', summary: 'Exportar a lista de documentos, só os dados do arquivo (CSV ou XLSX)', columns: DOCUMENT_COLUMNS, pageSizeKey: 'limit' }),
  defineArea({ listPath: '/v1/message-history', area: 'messages', fileName: 'envios', sheetName: 'Envios', summary: 'Exportar o histórico de envios (CSV ou XLSX)', columns: MESSAGE_COLUMNS }),
  defineArea({ listPath: '/v1/payments/charges', area: 'charges', fileName: 'cobrancas', sheetName: 'Cobranças', summary: 'Exportar as cobranças (CSV ou XLSX; todos os resultados do filtro ou só a página)', columns: CHARGE_COLUMNS }),
  defineArea({ listPath: '/v1/staff', area: 'staff', fileName: 'usuarios', sheetName: 'Usuários', summary: 'Exportar os usuários do painel (CSV ou XLSX)', columns: STAFF_COLUMNS }),
];

export type ExportRoutesDependencies = {
  readonly database: Database;
  readonly maximumRows?: number;
};

export function buildExportRoutes(params: { readonly routes: readonly RouteDefinition[]; readonly dependencies: ExportRoutesDependencies }): RouteDefinition[] {
  const { database, maximumRows } = params.dependencies;
  const rateLimiter = createExportRateLimiter();
  const recordExport = (event: ExportAuditEvent): Promise<void> => recordAudit({
    executor: database, tenantId: event.tenantId, actorId: event.actorId, ip: event.ip, action: AUDIT_ACTION.LIST_EXPORTED,
    targetKind: 'export', metadata: { area: event.area, format: event.format, scope: event.scope, rowCount: event.rowCount, filters: event.filters },
  });
  const dependencies: ListExportDependencies = { recordExport, ...(maximumRows === undefined ? {} : { maximumRows }) };
  return EXPORT_AREAS.map((build) => build({ routes: params.routes, dependencies, rateLimiter }));
}
