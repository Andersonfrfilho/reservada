// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ROUTE_AUTH, defineRoute, type RequestContext, type RouteDefinition } from '@/infra/http/http.types';
import { createRateLimiter, type RateLimiter } from '@/infra/http/rateLimiter';
import { ExportTooLargeError, UnauthenticatedError, ValidationError } from '@/shared/errors/AppError';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { EXPORT_FORMAT, buildXlsx, csvHeaderChunk, csvRowsChunk, type ExportColumn, type ExportFormat } from './exportFormats';

export const EXPORT_SCOPE = { ALL: 'all', PAGE: 'page' } as const;
export type ExportScope = (typeof EXPORT_SCOPE)[keyof typeof EXPORT_SCOPE];

export const DEFAULT_EXPORT_MAXIMUM_ROWS = 20_000;
export const EXPORT_FETCH_PAGE_SIZE = 100;
const EXPORT_RATE_LIMIT = 20;
const EXPORT_RATE_WINDOW_MS = 60_000;
const SEARCH_PLACEHOLDER = '[informada]';
const FILTER_VALUE_MAXIMUM_LENGTH = 100;
const PAGING_KEYS = ['page', 'perPage', 'limit'];
const CONTENT_TYPE = {
  [EXPORT_FORMAT.CSV]: 'text/csv; charset=utf-8',
  [EXPORT_FORMAT.XLSX]: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

// What the audit trail keeps: who, which list, how it was asked and how many rows left. The search text is never kept (it can be a name or phone).
export type ExportAuditEvent = {
  readonly tenantId: string;
  readonly actorId: string;
  readonly ip: string;
  readonly area: string;
  readonly format: ExportFormat;
  readonly scope: ExportScope;
  readonly rowCount: number;
  readonly filters: Readonly<Record<string, string>>;
};

export type ListExportDependencies = {
  readonly recordExport: (event: ExportAuditEvent) => Promise<void>;
  readonly maximumRows?: number;
  readonly rateLimiter?: RateLimiter;
  readonly now?: () => Date;
};

export type ListExportDefinition<TRow> = {
  readonly area: string;
  readonly fileName: string;
  readonly sheetName: string;
  readonly summary: string;
  readonly listRoute: RouteDefinition;
  readonly columns: readonly ExportColumn<TRow>[];
  // How the list names its page size (`perPage` by default; the documents list says `limit`).
  readonly pageSizeKey?: string;
};

type Page<TRow> = { readonly rows: readonly TRow[]; readonly total: number };

const exportQuerySchema = z.object({ format: z.enum([EXPORT_FORMAT.CSV, EXPORT_FORMAT.XLSX]), scope: z.enum([EXPORT_SCOPE.ALL, EXPORT_SCOPE.PAGE]) }).loose();

export function createExportRateLimiter(): RateLimiter {
  return createRateLimiter({ limit: EXPORT_RATE_LIMIT, windowMs: EXPORT_RATE_WINDOW_MS });
}

function summarizeFilters(raw: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(raw)
    .filter(([key, value]) => !PAGING_KEYS.includes(key) && value !== '')
    .map(([key, value]) => [key, key === 'search' ? SEARCH_PLACEHOLDER : value.slice(0, FILTER_VALUE_MAXIMUM_LENGTH)]));
}

function parseListQuery(params: { readonly schema: RouteDefinition['querySchema']; readonly raw: Readonly<Record<string, string>> }): Record<string, unknown> {
  if (!params.schema) return { ...params.raw };
  const parsed = params.schema.safeParse(params.raw);
  if (parsed.success) return parsed.data as Record<string, unknown>;
  throw new ValidationError('Dados inválidos', parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })));
}

// Runs the list's own handler, so search, filters and sort are the ones of the screen; only the page changes.
function createPageReader<TRow>(params: { readonly definition: ListExportDefinition<TRow>; readonly context: RequestContext; readonly query: Record<string, unknown> }) {
  const sizeKey = params.definition.pageSizeKey ?? 'perPage';
  return async (paging: { readonly page: number; readonly size: number } | undefined): Promise<Page<TRow>> => {
    const query = paging ? { ...params.query, page: paging.page, [sizeKey]: paging.size } : params.query;
    const result = await params.definition.listRoute.handler({ ...params.context, query });
    const rows = (result.data ?? []) as TRow[];
    const pagination = result.pagination as { total?: number } | undefined;
    return { rows, total: pagination?.total ?? rows.length };
  };
}

async function* readRemainingPages<TRow>(params: { readonly readPage: ReturnType<typeof createPageReader<TRow>>; readonly firstCount: number; readonly total: number; readonly maximumRows: number }): AsyncGenerator<readonly TRow[]> {
  let sent = params.firstCount;
  let page = 2;
  while (sent < Math.min(params.total, params.maximumRows)) {
    const { rows } = await params.readPage({ page, size: EXPORT_FETCH_PAGE_SIZE });
    if (rows.length === 0) return;
    sent += rows.length;
    page += 1;
    yield rows;
  }
}

function streamCsv<TRow>(params: { readonly columns: readonly ExportColumn<TRow>[]; readonly first: readonly TRow[]; readonly rest: AsyncGenerator<readonly TRow[]> }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let isHeaderSent = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!isHeaderSent) {
        isHeaderSent = true;
        controller.enqueue(encoder.encode(csvHeaderChunk(params.columns) + csvRowsChunk({ columns: params.columns, rows: params.first })));
        return;
      }
      try {
        const next = await params.rest.next();
        if (next.done) controller.close();
        else controller.enqueue(encoder.encode(csvRowsChunk({ columns: params.columns, rows: next.value })));
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: () => void params.rest.return(undefined),
  });
}

async function collectAllRows<TRow>(params: { readonly first: readonly TRow[]; readonly rest: AsyncGenerator<readonly TRow[]> }): Promise<TRow[]> {
  const rows = [...params.first];
  for await (const chunk of params.rest) rows.push(...chunk);
  return rows;
}

export function buildListExportRoute<TRow>(params: { readonly definition: ListExportDefinition<TRow>; readonly dependencies: ListExportDependencies; readonly rateLimiter: RateLimiter }): RouteDefinition {
  const { definition, dependencies } = params;
  const { listRoute } = definition;
  const maximumRows = dependencies.maximumRows ?? DEFAULT_EXPORT_MAXIMUM_ROWS;
  const now = dependencies.now ?? (() => new Date());
  return defineRoute({
    method: 'GET', path: `/v1/exports/${definition.area}`, auth: ROUTE_AUTH.STAFF, tag: 'Exportação', summary: definition.summary,
    ...(listRoute.permission ? { permission: listRoute.permission } : {}),
    querySchema: exportQuerySchema,
    handler: async (context) => {
      if (!context.staff) throw new UnauthenticatedError();
      const { staff } = context;
      params.rateLimiter.consume(staff.staffId);
      const rawFilters = Object.fromEntries([...context.url.searchParams].filter(([key]) => key !== 'format' && key !== 'scope'));
      const query = parseListQuery({ schema: listRoute.querySchema, raw: rawFilters });
      const readPage = createPageReader({ definition, context, query });
      const isAll = context.query.scope === EXPORT_SCOPE.ALL;
      const first = await readPage(isAll ? { page: 1, size: EXPORT_FETCH_PAGE_SIZE } : undefined);
      if (isAll && first.total > maximumRows) throw new ExportTooLargeError({ total: first.total, maximumRows });
      const rest = readRemainingPages({ readPage, firstCount: first.rows.length, total: isAll ? first.total : first.rows.length, maximumRows });
      const exportedFormat = context.query.format;
      await dependencies.recordExport({
        tenantId: staff.tenantId, actorId: staff.staffId, ip: context.ip, area: definition.area, format: exportedFormat, scope: context.query.scope,
        rowCount: isAll ? first.total : first.rows.length, filters: summarizeFilters(rawFilters),
      });
      const body = exportedFormat === EXPORT_FORMAT.CSV
        ? streamCsv({ columns: definition.columns, first: first.rows, rest })
        : await buildXlsx({ columns: definition.columns, rows: await collectAllRows({ first: first.rows, rest }), sheetName: definition.sheetName });
      const day = readLocalClock({ now: now(), timezone: BUSINESS_TIME_ZONE }).date;
      return { response: new Response(body, { headers: {
        'content-type': CONTENT_TYPE[exportedFormat], 'content-disposition': `attachment; filename="${definition.fileName}-${day}.${exportedFormat}"`, 'cache-control': 'private, no-store',
      } }) };
    },
  });
}
