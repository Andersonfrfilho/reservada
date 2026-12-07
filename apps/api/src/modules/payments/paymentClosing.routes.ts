// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { EXPORT_CELL_KIND, EXPORT_FORMAT, buildXlsx, csvHeaderChunk, csvRowsChunk, type ExportColumn } from '@/shared/http/exportFormats';
import { createExportRateLimiter } from '@/shared/http/listExport';

import { CLOSING_GROUP_BY, type ClosingSales, type PaymentClosing, type PaymentClosingService } from './paymentClosing.service';

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const MAXIMUM_PERIOD_DAYS = 366;
const MILLISECONDS_PER_DAY = 86_400_000;
const GROUP_BY_VALUES = [CLOSING_GROUP_BY.DAY, CLOSING_GROUP_BY.WEEK, CLOSING_GROUP_BY.MONTH] as const;
const closingQueryShape = { from: DATE, to: DATE, groupBy: z.enum(GROUP_BY_VALUES).default(CLOSING_GROUP_BY.DAY) };
const withPeriodRules = <TSchema extends z.ZodType<{ readonly from: string; readonly to: string }>>(schema: TSchema) => schema
  .refine((query) => query.to >= query.from, { message: 'O fim vem depois do início', path: ['to'] })
  .refine((query) => (Date.parse(query.to) - Date.parse(query.from)) / MILLISECONDS_PER_DAY <= MAXIMUM_PERIOD_DAYS, { message: 'No máximo um ano', path: ['to'] });
const closingQuerySchema = withPeriodRules(z.object(closingQueryShape));
const exportQuerySchema = withPeriodRules(z.object({ ...closingQueryShape, format: z.enum([EXPORT_FORMAT.CSV, EXPORT_FORMAT.XLSX]) }));

const CONTENT_TYPE = {
  [EXPORT_FORMAT.CSV]: 'text/csv; charset=utf-8',
  [EXPORT_FORMAT.XLSX]: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

export const CLOSING_METHOD_LABEL: Readonly<Record<string, string>> = {
  pix: 'Pix', payment_link: 'Cartão', credit_card: 'Cartão', boleto: 'Boleto', debit: 'Débito (balcão)', cash: 'Dinheiro (balcão)', transfer: 'Transferência (balcão)',
};
const GROUP_LABEL = { day: 'Dia', week: 'Semana de', month: 'Mês' } as const;

// One sheet the accountant can filter: each line says what it is (period, coupon, offer, package, received by method, total) and carries the same money columns.
type ClosingLine = {
  readonly section: string;
  readonly item: string;
  readonly count?: number;
  readonly grossCents?: number;
  readonly offerDiscountCents?: number;
  readonly couponDiscountCents?: number;
  readonly netCents?: number;
  readonly receivedCents?: number;
  readonly refundedCents?: number;
};

const COLUMNS: readonly ExportColumn<ClosingLine>[] = [
  { header: 'Seção', kind: EXPORT_CELL_KIND.TEXT, width: 22, value: (line) => line.section },
  { header: 'Item', kind: EXPORT_CELL_KIND.TEXT, width: 30, value: (line) => line.item },
  { header: 'Quantidade', kind: EXPORT_CELL_KIND.INTEGER, width: 12, value: (line) => line.count },
  { header: 'Venda bruta', kind: EXPORT_CELL_KIND.MONEY, width: 16, value: (line) => line.grossCents },
  { header: 'Desconto de ofertas', kind: EXPORT_CELL_KIND.MONEY, width: 18, value: (line) => line.offerDiscountCents },
  { header: 'Desconto de cupons', kind: EXPORT_CELL_KIND.MONEY, width: 18, value: (line) => line.couponDiscountCents },
  { header: 'Venda líquida', kind: EXPORT_CELL_KIND.MONEY, width: 16, value: (line) => line.netCents },
  { header: 'Recebido', kind: EXPORT_CELL_KIND.MONEY, width: 16, value: (line) => line.receivedCents },
  { header: 'Estornado', kind: EXPORT_CELL_KIND.MONEY, width: 16, value: (line) => line.refundedCents },
];

const salesLine = (sales: ClosingSales) => ({
  count: sales.count, grossCents: sales.grossCents, offerDiscountCents: sales.offerDiscountCents, couponDiscountCents: sales.couponDiscountCents, netCents: sales.netCents,
});

export function closingLines(closing: PaymentClosing): ClosingLine[] {
  return [
    ...closing.rows.map((row) => ({ section: GROUP_LABEL[closing.groupBy], item: row.bucket, ...salesLine(row), receivedCents: row.receivedCents, refundedCents: row.refundedCents })),
    { section: 'Total do período', item: `${closing.period.from} a ${closing.period.to}`, ...salesLine(closing.sales), receivedCents: closing.received.totalCents, refundedCents: closing.refunds.stayCents },
    ...closing.received.byMethod.map((entry) => ({ section: 'Recebido por forma', item: CLOSING_METHOD_LABEL[entry.method] ?? entry.method, count: entry.count, receivedCents: entry.amountCents })),
    ...closing.coupons.map((coupon) => ({ section: 'Cupom', item: coupon.code, count: coupon.count, grossCents: coupon.grossCents, couponDiscountCents: coupon.discountCents, netCents: coupon.netCents })),
    ...closing.offers.map((offer) => ({ section: 'Oferta automática', item: offer.name, count: offer.count, offerDiscountCents: offer.discountCents })),
    ...closing.packages.map((entry) => ({ section: 'Pacote', item: entry.packageName, ...salesLine(entry), receivedCents: entry.receivedCents })),
    { section: 'Cancelamentos', item: 'Canceladas, recusadas ou expiradas', count: closing.lost.count, netCents: closing.lost.netCents },
    { section: 'Estornos e contestações', item: 'Estornos da estadia', count: closing.refunds.stayCount, refundedCents: closing.refunds.stayCents },
    { section: 'Estornos e contestações', item: 'Contestações', count: closing.refunds.chargebackCount },
    { section: 'Caução', item: 'Recebida', receivedCents: closing.securityDeposits.receivedCents },
    { section: 'Caução', item: 'Devolvida', refundedCents: closing.securityDeposits.refundedCents },
    { section: 'Caução', item: 'Retida', receivedCents: closing.securityDeposits.retainedCents },
    { section: 'Caução', item: 'Em mãos hoje', receivedCents: closing.securityDeposits.heldCents },
    { section: 'A receber (hoje)', item: 'Cobranças abertas', netCents: closing.receivable.pendingCents },
    { section: 'A receber (hoje)', item: 'Saldos a cobrar', netCents: closing.receivable.balanceToChargeCents },
  ];
}

// The closing report (fechamento) of the owner and the accountant, on screen and as a CSV/XLSX file; only the owner (company:manage) reads it.
export function buildPaymentClosingRoutes({ closing, database }: { readonly closing: PaymentClosingService; readonly database: Database }): RouteDefinition[] {
  const rateLimiter = createExportRateLimiter();
  return [
    defineRoute({
      method: 'GET', path: '/v1/payments/closing', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Pagamentos',
      summary: 'Fechamento: venda bruta, descontos de ofertas e cupons, líquida, recebido por forma, estornos, caução e a receber, por dia, semana ou mês',
      querySchema: closingQuerySchema,
      handler: async (context) => ({ data: await closing.close({ tenantId: actorOf(context).tenantId, ...context.query }) }),
    }),
    defineRoute({
      method: 'GET', path: '/v1/payments/closing/export', auth: ROUTE_AUTH.STAFF, permission: PERMISSION.COMPANY_MANAGE, tag: 'Pagamentos', summary: 'Exportar o fechamento (CSV ou XLSX)',
      querySchema: exportQuerySchema,
      handler: async (context) => {
        const actor = actorOf(context);
        rateLimiter.consume(actor.actorId);
        const { format, ...query } = context.query;
        const lines = closingLines(await closing.close({ tenantId: actor.tenantId, ...query }));
        await recordAudit({
          executor: database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.LIST_EXPORTED, targetKind: 'export',
          metadata: { area: 'closing', format, scope: 'all', rowCount: lines.length, filters: query },
        });
        const body = format === EXPORT_FORMAT.CSV
          ? csvHeaderChunk(COLUMNS) + csvRowsChunk({ columns: COLUMNS, rows: lines })
          : await buildXlsx({ columns: COLUMNS, rows: lines, sheetName: 'Fechamento' });
        return { response: new Response(body, { headers: {
          'content-type': CONTENT_TYPE[format], 'content-disposition': `attachment; filename="fechamento-${query.from}-a-${query.to}.${format}"`, 'cache-control': 'private, no-store',
        } }) };
      },
    }),
  ];
}
