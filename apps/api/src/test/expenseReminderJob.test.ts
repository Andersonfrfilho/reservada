// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { addCivilDays } from '@adatechnology/expense-contracts';

import { environment } from '@/config/environment';
import { EXPENSE_REMINDER_JOB } from '@/modules/expenses/expenseReminderJob';
import { EXPENSE_TIME_ZONE } from '@/modules/expenses/expenses.constant';
import { readLocalClock } from '@/shared/time/dates';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
const phone = '5534999990001';
const sent: { readonly number: string; readonly text: string }[] = [];
let connected = false;
const evolutionFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
  if (path === '/instance/create') return Response.json({ hash: 'line-token' }, { status: 201 });
  if (path.startsWith('/instance/connectionState/')) return Response.json({ instance: { state: connected ? 'open' : 'close' } });
  if (path.startsWith('/message/sendText/')) {
    sent.push(JSON.parse(String(init?.body)) as { readonly number: string; readonly text: string });
    return Response.json({ key: { id: 'finance-reminder' } }, { status: 201 });
  }
  return new Response(null, { status: 404 });
}) as typeof fetch;

beforeAll(async () => {
  context = await createTestContext({ evolutionFetch, environmentOverride: {
    EVOLUTION_BASE_URL: 'https://evolution.example.test', EVOLUTION_GLOBAL_API_KEY: 'evolution-key-for-tests', OPERATIONS_FINANCE_WHATSAPP: `+${phone}`,
  } });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context?.stop(); });

test('retries a disconnected line and sends one digest with the bills still open', async () => {
  const { services, reservationJobs } = context.application;
  const tenant = await services.tenantsService.findBySlugOrUndefined(environment.DEFAULT_TENANT_SLUG);
  if (!tenant) throw new Error('Empresa de teste ausente');
  const token = await context.loginAsOwner();
  const line = await context.request({ method: 'POST', path: '/v1/whatsapp/evolution-lines', token, body: { label: 'Pós-venda' } });
  expect(line.status).toBe(201);

  const companyId = tenant.id;
  const expenses = services.expenses.expenses;
  const category = await expenses.createCategory({ companyId, name: 'Operação' });
  const today = readLocalClock({ now: new Date(), timezone: EXPENSE_TIME_ZONE }).date;
  for (const [name, dueDate] of [['Energia', today], ['Internet', today], ['Limpeza', addCivilDays(today, 3)]] as const) {
    await expenses.createExpense({ companyId, expense: { name, categoryId: category.id, kind: 'variable', expectedAmount: '123.00', dueDate } });
  }

  await Promise.all([services.scheduleExpenseReminders(), services.scheduleExpenseReminders()]);
  const jobs = await reservationJobs.queue.listByReference({ type: EXPENSE_REMINDER_JOB, id: companyId });
  expect(jobs).toHaveLength(1);
  const [job] = jobs;
  if (!job) throw new Error('Lembrete não agendado');
  await reservationJobs.worker.runOnce();
  expect(sent).toHaveLength(0);

  const open = await expenses.listReminderCandidates({ companyId });
  const internet = open.find(({ occurrence }) => occurrence.expenseName === 'Internet');
  if (!internet) throw new Error('Conta de teste ausente');
  await expenses.settleOccurrence({ companyId, id: internet.occurrence.id });
  connected = true;
  await reservationJobs.queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() });
  await reservationJobs.worker.runOnce();
  await services.scheduleExpenseReminders();
  await reservationJobs.worker.runOnce();

  expect(sent).toHaveLength(1);
  expect(sent[0]?.number).toBe(phone);
  expect(sent[0]?.text).toContain('Energia — R$ 123,00 (vence hoje)');
  expect(sent[0]?.text).toContain('Limpeza — R$ 123,00');
  expect(sent[0]?.text).not.toContain('Internet');
}, HOOK_TIMEOUT_MILLISECONDS);
