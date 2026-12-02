// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';
import readXlsxFile from 'read-excel-file/node';
import { z } from 'zod';

import { database } from '@/infra/database/connection';
import { auditEvents, tenants } from '@/infra/database/schema';
import { ROUTE_AUTH, defineRoute, type StaffPrincipal } from '@/infra/http/http.types';
import { createRouter } from '@/infra/http/router';
import { AUDIT_ACTION } from '@/modules/staff/shared/audit';
import { EXPORT_CELL_KIND, buildXlsx, neutralizeFormula, type ExportColumn } from '@/shared/http/exportFormats';
import { buildListExportRoute, createExportRateLimiter, type ExportAuditEvent } from '@/shared/http/listExport';

import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

type FakeRow = { readonly name: string; readonly amountCents: number; readonly day: string; readonly at: string };
const OWNER: StaffPrincipal = { staffId: 'staff-1', tenantId: 'tenant-1', role: 'owner' };
const FAKE_COLUMNS: readonly ExportColumn<FakeRow>[] = [
  { header: 'Nome', kind: EXPORT_CELL_KIND.TEXT, width: 20, value: (row) => row.name },
  { header: 'Valor', kind: EXPORT_CELL_KIND.MONEY, width: 12, value: (row) => row.amountCents },
  { header: 'Dia', kind: EXPORT_CELL_KIND.DATE, width: 12, value: (row) => row.day },
  { header: 'Quando', kind: EXPORT_CELL_KIND.DATETIME, width: 18, value: (row) => row.at },
];

function fakeRows(count: number): FakeRow[] {
  return Array.from({ length: count }, (_, index) => ({ name: `Linha ${index + 1}`, amountCents: 123456 + index, day: '2026-11-26', at: '2026-11-26T15:30:00Z' }));
}

// A list with the same contract as the real ones (`search`, `page`, `perPage`) over an in-memory set.
function buildFakeRouter(params: { readonly rows: readonly FakeRow[]; readonly maximumRows?: number; readonly events: ExportAuditEvent[]; readonly staff?: StaffPrincipal | undefined }) {
  const listRoute = defineRoute({
    method: 'GET', path: '/v1/fake', auth: ROUTE_AUTH.STAFF, tag: 'Teste', summary: 'Lista de teste',
    querySchema: z.object({ search: z.string().optional(), page: z.coerce.number().int().min(1).default(1), perPage: z.coerce.number().int().min(1).max(100).default(20) }),
    handler: async (context) => {
      const matching = params.rows.filter((row) => !context.query.search || row.name.includes(context.query.search));
      return { data: matching.slice((context.query.page - 1) * context.query.perPage, context.query.page * context.query.perPage), pagination: { total: matching.length, page: context.query.page, perPage: context.query.perPage } };
    },
  });
  const exportRoute = buildListExportRoute({
    definition: { area: 'fake', fileName: 'teste', sheetName: 'Teste', summary: 'Exportar', listRoute, columns: FAKE_COLUMNS },
    dependencies: { recordExport: async (event) => void params.events.push(event), ...(params.maximumRows === undefined ? {} : { maximumRows: params.maximumRows }), now: () => new Date('2026-11-26T15:00:00Z') },
    rateLimiter: createExportRateLimiter(),
  });
  return createRouter({
    routes: [listRoute, exportRoute], allowedOrigins: new Set(), isSecureCookie: false,
    authenticateStaff: async () => ('staff' in params ? params.staff : OWNER), authenticateGuest: async () => undefined,
  });
}

const get = (router: ReturnType<typeof buildFakeRouter>, query: string) => router.handle(new Request(`http://localhost/v1/exports/fake?${query}`, { headers: { authorization: 'Bearer t' } }), 'ip-test');

describe('CSV encoding', () => {
  test('starts with the UTF-8 BOM, separates with ";" and uses CRLF; dates, money and times follow pt-BR', async () => {
    const events: ExportAuditEvent[] = [];
    const response = await get(buildFakeRouter({ rows: fakeRows(2), events }), 'format=csv&scope=all');
    expect(response?.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response?.headers.get('content-disposition')).toBe('attachment; filename="teste-2026-11-26.csv"');
    const bytes = new Uint8Array(await response!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)).toBe('﻿Nome;Valor;Dia;Quando\r\nLinha 1;1234,56;26/11/2026;26/11/2026 12:30\r\nLinha 2;1234,57;26/11/2026;26/11/2026 12:30\r\n');
  });

  test('quotes fields with separator, quotes and line breaks', async () => {
    const rows: FakeRow[] = [{ name: 'Silva; "Zé"\nJunior', amountCents: 0, day: '2026-01-02', at: '2026-01-02T03:00:00Z' }];
    const response = await get(buildFakeRouter({ rows, events: [] }), 'format=csv&scope=page');
    expect(await response!.text()).toContain('"Silva; ""Zé""\nJunior";0,00;02/01/2026;02/01/2026 00:00');
  });

  test('a cell that starts like a formula gets a quote in front, in CSV and in XLSX', async () => {
    for (const text of ['=SUM(A1)', '+5511999', '-2+3', '@cmd', '\tx']) expect(neutralizeFormula(text)).toBe(`'${text}`);
    expect(neutralizeFormula('Maria')).toBe('Maria');
    const rows: FakeRow[] = ['=HYPERLINK("x")', '+55 35 99999-0000', '-1', '@a'].map((name) => ({ name, amountCents: 1, day: '2026-01-02', at: '2026-01-02T03:00:00Z' }));
    const csv = await (await get(buildFakeRouter({ rows, events: [] }), 'format=csv&scope=all'))!.text();
    for (const name of ['=HYPERLINK("x")', '+55 35 99999-0000', '-1', '@a']) expect(csv).toContain(`'${name.replace(/"/g, '""')}`);
    const sheet = await readXlsxFile(Buffer.from(await buildXlsx({ columns: FAKE_COLUMNS, rows, sheetName: 'Teste' })));
    expect(sheet[0]?.data.slice(1).map((row) => row[0])).toEqual(["'=HYPERLINK(\"x\")", "'+55 35 99999-0000", "'-1", "'@a"]);
  });
});

describe('XLSX file', () => {
  test('opens: sheet name, header row, dates as dates, money as numbers in reais', async () => {
    const response = await get(buildFakeRouter({ rows: fakeRows(3), events: [] }), 'format=xlsx&scope=all');
    expect(response?.headers.get('content-type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(response?.headers.get('content-disposition')).toBe('attachment; filename="teste-2026-11-26.xlsx"');
    const [sheet] = await readXlsxFile(Buffer.from(await response!.arrayBuffer()));
    expect(sheet?.sheet).toBe('Teste');
    expect(sheet?.data[0]).toEqual(['Nome', 'Valor', 'Dia', 'Quando']);
    expect(sheet?.data).toHaveLength(4);
    const [name, amount, day, at] = sheet?.data[1] ?? [];
    expect(name).toBe('Linha 1');
    expect(amount).toBe(1234.56);
    expect((day as Date).toISOString().slice(0, 10)).toBe('2026-11-26');
    expect(Math.round((at as Date).getTime() / 60_000)).toBe(Math.round(new Date('2026-11-26T12:30:00Z').getTime() / 60_000));
  });
});

describe('scope, filters, cap, rate limit and audit', () => {
  test('"page" exports only that page; "all" streams every page of the filter (250 rows over 3 fetches)', async () => {
    const events: ExportAuditEvent[] = [];
    const router = buildFakeRouter({ rows: fakeRows(250), events });
    const page = (await (await get(router, 'format=csv&scope=page&page=2&perPage=10'))!.text()).trim().split('\r\n');
    expect(page).toHaveLength(11);
    expect(page[1]).toStartWith('Linha 11;');
    const all = (await (await get(router, 'format=csv&scope=all&page=2&perPage=10'))!.text()).trim().split('\r\n');
    expect(all).toHaveLength(251);
    expect(all.at(-1)).toStartWith('Linha 250;');
    expect(events.map((event) => [event.scope, event.rowCount])).toEqual([['page', 10], ['all', 250]]);
  });

  test('the filter of the screen applies to "all" and the audit keeps its summary but never the search text', async () => {
    const events: ExportAuditEvent[] = [];
    const lines = (await (await get(buildFakeRouter({ rows: fakeRows(250), events }), 'format=csv&scope=all&search=Linha%2024'))!.text()).trim().split('\r\n');
    expect(lines).toHaveLength(12);
    expect(events[0]).toMatchObject({ area: 'fake', format: 'csv', scope: 'all', rowCount: 11, tenantId: 'tenant-1', actorId: 'staff-1', filters: { search: '[informada]' } });
    expect(JSON.stringify(events)).not.toContain('Linha 24');
  });

  test('more results than the cap answers 422 with the total and the limit, before any data leaves', async () => {
    const events: ExportAuditEvent[] = [];
    const response = await get(buildFakeRouter({ rows: fakeRows(30), maximumRows: 25, events }), 'format=xlsx&scope=all');
    expect(response?.status).toBe(422);
    const body = (await response!.json()) as { error: { code: string; message: string; details: { total: number; maximumRows: number } } };
    expect(body.error.code).toBe('EXPORT_TOO_LARGE');
    expect(body.error.message).toContain('30 resultados');
    expect(body.error.details).toEqual({ total: 30, maximumRows: 25 });
    expect(events).toHaveLength(0);
    expect((await get(buildFakeRouter({ rows: fakeRows(30), maximumRows: 25, events }), 'format=csv&scope=page'))?.status).toBe(200);
  });

  test('an invalid filter answers 400 and a missing format answers 400', async () => {
    const router = buildFakeRouter({ rows: fakeRows(3), events: [] });
    expect((await get(router, 'format=csv&scope=all&perPage=0'))?.status).toBe(400);
    expect((await get(router, 'scope=all'))?.status).toBe(400);
  });

  test('the 21st export in a minute answers 429 with Retry-After', async () => {
    const router = buildFakeRouter({ rows: fakeRows(1), events: [] });
    for (let attempt = 0; attempt < 20; attempt += 1) expect((await get(router, 'format=csv&scope=page'))?.status).toBe(200);
    const blocked = await get(router, 'format=csv&scope=page');
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  test('without a session the answer is 401', async () => {
    expect((await get(buildFakeRouter({ rows: fakeRows(1), events: [], staff: undefined }), 'format=csv&scope=page'))?.status).toBe(401);
  });
});

describe('the real lists', () => {
  let context: TestContext;
  let ownerToken: string;
  let frontDeskToken: string;
  let tenantId: string;

  async function createReservation(params: { readonly guestName: string; readonly phone: string }): Promise<void> {
    await context.application.services.reservationsService.create({
      tenantId, channel: 'whatsapp',
      input: { kind: 'lodging', packageId: null, guestName: params.guestName, guestPhone: params.phone, guestEmail: null, checkIn: '2032-03-01', checkOut: '2032-03-02', guests: 2, notes: 'obs interna' },
    });
  }

  async function exportOf(params: { readonly area: string; readonly query: string; readonly token?: string | undefined }): Promise<Response> {
    const headers = params.token === '' ? {} : { authorization: `Bearer ${params.token ?? ownerToken}` };
    const response = await context.application.router.handle(new Request(`http://localhost/v1/exports/${params.area}?${params.query}`, { headers }), '127.0.0.1');
    if (!response) throw new Error('no export route');
    return response;
  }

  beforeAll(async () => {
    context = await createTestContext();
    ownerToken = await context.loginAsOwner();
    const [tenant] = await database.select({ id: tenants.id }).from(tenants);
    tenantId = tenant?.id ?? '';
    for (const [index, name] of ['Ana Export', 'Bruno Export', 'Carla Export', 'Diego Export', '=Eva Export'].entries()) await createReservation({ guestName: name, phone: `+55119990000${index}0` });
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Export', email: 'recepcao-export@teste.local', role: 'front_desk', password: 'senha-forte-123' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-export@teste.local', password: 'senha-forte-123' }, ip: 'login-recepcao-export' });
    frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
  }, HOOK_TIMEOUT_MILLISECONDS);

  afterAll(async () => {
    await context.stop();
  });

  test('the reservations list answers as before and the export of the same filter matches it row for row', async () => {
    const listed = dataOf<{ guestName: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?search=Export&sortBy=guestName&sortDirection=asc', token: ownerToken })).body);
    const response = await exportOf({ area: 'reservations', query: 'search=Export&sortBy=guestName&sortDirection=asc&format=xlsx&scope=all' });
    expect(response.status).toBe(200);
    const [sheet] = await readXlsxFile(Buffer.from(await response.arrayBuffer()));
    expect(sheet?.sheet).toBe('Reservas');
    expect(sheet?.data[0]).toEqual(['Código', 'Hóspede', 'Telefone', 'Empresa', 'Razão social', 'CNPJ', 'CNPJ verificado', 'Tipo', 'Solicitação', 'Entrada', 'Saída', 'Horário', 'Pessoas', 'Adultos', 'Crianças', 'Idades das crianças', 'Berços', 'Documentos dos acompanhantes', 'Canal', 'Origem (fonte)', 'Origem (mídia)', 'Origem (campanha)', 'Status']);
    expect(sheet?.data.slice(1).map((row) => String(row[1]).replace(/^'/, ''))).toEqual(listed.map((row) => row.guestName));
    expect(sheet?.data[1]?.slice(7, 9)).toEqual(['Hospedagem', 'Reserva']);
    expect(sheet?.data[1]?.[12]).toBe(2);
  });

  test('page vs all on the real list, with the filter respected', async () => {
    const page = await exportOf({ area: 'reservations', query: 'search=Export&sortBy=guestName&sortDirection=asc&format=csv&scope=page&page=2&perPage=2' });
    expect(page.status).toBe(200);
    const rows = (await page.text()).trim().split('\r\n');
    expect(rows).toHaveLength(3);
    const all = (await (await exportOf({ area: 'reservations', query: 'search=Carla&format=csv&scope=all' })).text()).trim().split('\r\n');
    expect(all).toHaveLength(2);
    expect(all[1]).toContain('Carla Export');
    expect((await (await exportOf({ area: 'reservations', query: 'search=Export&format=csv&scope=all' })).text()).trim().split('\r\n')).toHaveLength(6);
  });

  test('the export shows what the screen shows: no e-mail or notes, and a name that starts with "=" is neutralized', async () => {
    const text = await (await exportOf({ area: 'reservations', query: 'search=Eva&format=csv&scope=all' })).text();
    expect(text).toContain("'=Eva Export");
    expect(text).not.toContain('obs interna');
  });

  test('a role without permission for the area gets 403; no token gets 401', async () => {
    expect((await exportOf({ area: 'audit', query: 'format=csv&scope=all', token: frontDeskToken })).status).toBe(403);
    expect((await exportOf({ area: 'staff', query: 'format=csv&scope=all', token: frontDeskToken })).status).toBe(403);
    expect((await exportOf({ area: 'reservations', query: 'format=csv&scope=page', token: frontDeskToken })).status).toBe(200);
    expect((await exportOf({ area: 'reservations', query: 'format=csv&scope=page', token: '' })).status).toBe(401);
  });

  test('every export leaves an audit row with actor, area, filter summary and row count, and no search text', async () => {
    await exportOf({ area: 'reservations', query: 'search=Bruno&status=pending&format=csv&scope=all' });
    const [event] = await database.select().from(auditEvents).where(eq(auditEvents.action, AUDIT_ACTION.LIST_EXPORTED)).orderBy(desc(auditEvents.createdAt)).limit(1);
    expect(event?.actorId).toBeTruthy();
    expect(event?.metadata).toEqual({ area: 'reservations', format: 'csv', scope: 'all', rowCount: 1, filters: { search: '[informada]', status: 'pending' } });
    expect(JSON.stringify(event)).not.toContain('Bruno');
    const activity = dataOf<{ action: string }[]>((await context.request({ method: 'GET', path: '/v1/audit', token: ownerToken })).body);
    expect(activity.some((entry) => entry.action === AUDIT_ACTION.LIST_EXPORTED)).toBe(true);
  });

  test('orders, customers, activity, documents and users export too', async () => {
    const owner = ownerToken;
    for (const [area, header] of [['orders', 'Código;Cliente'], ['customers', 'Nome;Telefone;E-mail;Cadastro'], ['audit', 'Quando;Quem;O quê'], ['documents', 'Arquivo;Tipo'], ['staff', 'Nome;E-mail;Perfil']] as const) {
      const response = await exportOf({ area, query: 'format=csv&scope=all', token: owner });
      expect(response.status).toBe(200);
      expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(await response.arrayBuffer())).toStartWith(`\uFEFF${header}`);
    }
    const staff = await (await exportOf({ area: 'staff', query: 'format=csv&scope=all' })).text();
    expect(staff).toContain('Recepção Export;recepcao-export@teste.local;Recepção;Ativo');
    expect(staff).not.toContain('avatar');
  });
});
