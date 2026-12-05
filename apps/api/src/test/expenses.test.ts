// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { expenseAttachments } from '@/infra/database/schema';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4 boleto fictício');
const PERIOD = { from: '2031-03-01', to: '2031-03-31' };

let context: TestContext;
let ownerToken = '';
let frontDeskToken = '';

async function upload(params: { readonly expenseId: string; readonly file: File; readonly token?: string; readonly occurrenceId?: string }) {
  const form = new FormData();
  form.set('file', params.file);
  if (params.occurrenceId) form.set('occurrenceId', params.occurrenceId);
  const response = await context.application.router.handle(new Request(`http://localhost/v1/expenses/${params.expenseId}/attachments`, {
    method: 'POST', body: form, headers: { authorization: `Bearer ${params.token ?? ownerToken}` },
  }), '127.0.0.1');
  return { status: response?.status ?? 0, body: (await response?.json().catch(() => ({}))) as Record<string, unknown> };
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção', email: 'recepcao-contas@teste.local', role: 'front_desk', password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'recepcao-contas@teste.local', password }, ip: 'login-recepcao-contas' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(expenseAttachments);
  await database.execute(sql`TRUNCATE expense.expense_occurrences, expense.expense_amount_changes, expense.expenses CASCADE`).catch(() => undefined);
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('accounts to pay (expense module of the SDK) and the result of the period', () => {
  let expenseId = '';
  let occurrenceId = '';

  test('the owner launches a one-off bill and pays it; the front desk is refused', async () => {
    const categories = dataOf<{ id: string; name: string }[]>((await context.request({ method: 'GET', path: '/v1/expense-categories', token: ownerToken })).body);
    expect(categories.length).toBeGreaterThan(0);
    const created = await context.request({ method: 'POST', path: '/v1/expenses', token: ownerToken, body: {
      kind: 'variable', name: 'Conserto da bomba', categoryId: categories[0]?.id, expectedAmount: '450.00', dueDate: '2031-03-10', supplier: 'Hidráulica Fictícia',
    } });
    expect(created.status).toBe(201);
    expenseId = dataOf<{ expense: { id: string } }>(created.body).expense.id;
    await context.request({ method: 'POST', path: '/v1/expenses', token: ownerToken, body: { kind: 'variable', name: 'Gás', categoryId: categories[0]?.id, expectedAmount: '150.00', dueDate: '2031-03-20' } });
    const list = dataOf<{ id: string; expenseId: string; status: string }[]>((await context.request({ method: 'GET', path: `/v1/expense-occurrences?from=${PERIOD.from}&to=${PERIOD.to}`, token: ownerToken })).body);
    expect(list).toHaveLength(2);
    occurrenceId = list.find((item) => item.expenseId === expenseId)?.id ?? '';
    const paid = await context.request({ method: 'POST', path: `/v1/expense-occurrences/${occurrenceId}/settlement`, token: ownerToken, body: { paidAmount: '430.00', paidAt: '2031-03-09' } });
    expect(paid.status).toBe(200);
    expect((await context.request({ method: 'GET', path: '/v1/expense-occurrences', token: frontDeskToken })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: `/v1/finance/result?from=${PERIOD.from}&to=${PERIOD.to}`, token: frontDeskToken })).status).toBe(403);
  });

  test('the bill goes to the private bucket and opens only by a short signed link', async () => {
    const refused = await upload({ expenseId, file: new File([new Uint8Array([1, 2, 3])], 'virus.exe', { type: 'application/x-msdownload' }) });
    expect(refused.status).toBe(400);
    const stored = await upload({ expenseId, occurrenceId, file: new File([PDF_BYTES], 'boleto março/2031.pdf', { type: 'application/pdf' }) });
    expect(stored.status).toBe(201);
    const attachment = dataOf<{ id: string; fileName: string; bytes: number }>(stored.body);
    expect(attachment.fileName).toBe('boleto março-2031.pdf');
    const [row] = await database.select().from(expenseAttachments);
    expect(row?.objectKey).toMatch(/^tenants\/[0-9a-f-]+\/expenses\/[0-9a-f-]+$/);
    expect((await upload({ expenseId, token: frontDeskToken, file: new File([PDF_BYTES], 'b.pdf', { type: 'application/pdf' }) })).status).toBe(403);
    expect((await upload({ expenseId: '00000000-0000-4000-8000-000000000000', file: new File([PDF_BYTES], 'b.pdf', { type: 'application/pdf' }) })).status).toBe(404);

    const listed = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: `/v1/expenses/${expenseId}/attachments`, token: ownerToken })).body);
    expect(listed.map((item) => item.id)).toEqual([attachment.id]);
    const url = dataOf<{ url: string }>((await context.request({ method: 'POST', path: `/v1/expense-attachments/${attachment.id}/link`, token: ownerToken })).body).url;
    const file = await context.application.router.handle(new Request(`http://localhost${url}`), '127.0.0.1');
    expect(file?.status).toBe(200);
    expect(file?.headers.get('content-type')).toBe('application/pdf');
    expect(file?.headers.get('cache-control')).toContain('no-store');
    expect(new TextDecoder().decode(await file?.arrayBuffer())).toContain('%PDF');
    expect((await context.application.router.handle(new Request(`http://localhost${url}x`), '127.0.0.1'))?.status).toBe(404);

    expect((await context.request({ method: 'DELETE', path: `/v1/expense-attachments/${attachment.id}`, token: ownerToken })).status).toBe(204);
    expect((await context.application.router.handle(new Request(`http://localhost${url}`), '127.0.0.1'))?.status).toBe(404);
    const audit = await database.execute<{ action: string }>(sql`SELECT action FROM audit_events WHERE action LIKE 'expense_attachment.%' ORDER BY created_at`);
    expect(audit.map((entry) => entry.action)).toEqual(['expense_attachment.added', 'expense_attachment.opened', 'expense_attachment.removed']);
  });

  test('the result of the period: revenue minus the bills, realized and projected', async () => {
    const result = dataOf<{
      revenue: { basis: string; netCents: number; receivedCents: number };
      expenses: { paidCents: number; openCents: number; totalCents: number; byCategory: { totalCents: number }[] };
      profit: { realizedCents: number; projectedCents: number; marginPercent: number | null };
    }>((await context.request({ method: 'GET', path: `/v1/finance/result?from=${PERIOD.from}&to=${PERIOD.to}`, token: ownerToken })).body);
    expect(result.revenue).toMatchObject({ basis: 'closing', netCents: 0, receivedCents: 0 });
    expect(result.expenses).toMatchObject({ paidCents: 43_000, openCents: 15_000, totalCents: 58_000 });
    expect(result.profit).toEqual({ realizedCents: -43_000, projectedCents: -58_000, marginPercent: null });
    expect((await context.request({ method: 'GET', path: '/v1/finance/result?from=2031-03-31&to=2031-03-01', token: ownerToken })).status).toBe(400);
  });
});
