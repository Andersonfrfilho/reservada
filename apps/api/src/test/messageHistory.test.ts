// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, settleMail, waitForMail, markedSubject } from './mailSupport';
import { createTestContext, dataOf, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
type Item = { id: string; channel: string; targetMasked: string; templateLabel: string; status: string; statusLabel: string; isTestCapture: boolean; capturedMailId: string | null; isResend: boolean; canResend: boolean };
let context: TestContext;
let ownerToken = '';

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  for (const seed of [1, 2]) {
    const phone = `(00) 95555-${String(1000 + seed)}`;
    await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `history-${seed}`, body: guestSignUpBody({ phone, cpf: buildValidCpf(9100 + seed) }) });
    await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `history-${seed}`, headers: { cookie: '' },
      body: { kind: 'event', guestName: 'Ana Souza', guestPhone: phone, guestEmail: `ana${seed}@exemplo.test`, guestCpf: buildValidCpf(9100 + seed), checkIn: `2031-06-1${seed}`, checkOut: null, guests: 2, notes: '', acceptsPrivacy: true },
    });
  }
  await waitForMail((mail) => mail.subject.startsWith(markedSubject('Recebemos seu pedido')));
  await settleMail();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

const list = (query = '') => context.request({ method: 'GET', path: `/v1/message-history${query}`, token: ownerToken });
const itemsOf = (response: { body: Record<string, unknown> }) => dataOf<Item[]>(response.body);

describe('send history', () => {
  test('lists every delivery with a masked recipient, the model name, the status and the test capture', async () => {
    const response = await list();
    expect(response.status).toBe(200);
    const items = itemsOf(response);
    expect(items.length).toBeGreaterThan(2);
    expect(JSON.stringify(items)).not.toContain('ana1@exemplo.test');
    expect(items.every((item) => item.channel !== 'inbox')).toBe(true);
    const receipt = items.find((item) => item.templateLabel === 'E-mail: pré-reserva recebida');
    expect(receipt).toMatchObject({ channel: 'email', status: 'sent', statusLabel: 'Capturado (teste)', isTestCapture: true, canResend: true, isResend: false });
    expect((await listOutbox()).some((mail) => mail.id === receipt?.capturedMailId)).toBe(true);
    expect((response.body['pagination'] as { total: number }).total).toBe(items.length);
  });

  test('searches by model name, filters by status and channel, and paginates on the server', async () => {
    const byName = itemsOf(await list('?search=pr%C3%A9-reserva%20recebida'));
    expect(byName.length).toBeGreaterThan(0);
    expect(byName.every((item) => item.templateLabel.includes('pré-reserva recebida'))).toBe(true);
    expect(itemsOf(await list('?status=failed'))).toHaveLength(0);
    expect(itemsOf(await list('?channel=whatsapp'))).toHaveLength(0);
    expect(itemsOf(await list('?channel=email&status=sent')).length).toBeGreaterThan(0);
    const page = await list('?perPage=1&page=2');
    expect(itemsOf(page)).toHaveLength(1);
    expect((page.body['pagination'] as { total: number; page: number }).page).toBe(2);
    expect((page.body['pagination'] as { total: number }).total).toBeGreaterThan(2);
    expect((await list('?from=2999-01-01')).body['data']).toEqual([]);
    expect((await list('?status=nonsense')).status).toBe(400);
  });

  test('needs the permission to manage the robot', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/message-history' })).status).toBe(401);
  });

  test('exports the filtered list as CSV', async () => {
    const response = await context.application.router.handle(new Request('http://localhost/v1/exports/messages?format=csv&scope=all&channel=email', { headers: { authorization: `Bearer ${ownerToken}` } }), 'export-ip');
    expect(response?.status).toBe(200);
    const text = await response?.text();
    expect(text).toContain('Mensagem');
    expect(text).toContain('Modelo');
    expect(text).toContain('mail.guest.prebooking-received');
    expect(text).toContain('Capturado (teste)');
  });
});

describe('resend', () => {
  test('creates a new attempt linked to the original, with its own e-mail and an audit entry', async () => {
    const before = (await listOutbox()).length;
    const original = itemsOf(await list()).find((item) => item.templateLabel === 'E-mail: pré-reserva recebida');
    const response = await context.request({ method: 'POST', path: '/v1/message-history/resend', token: ownerToken, body: { ids: [original?.id] } });
    expect(response.status).toBe(200);
    expect(dataOf<{ resent: number; skipped: unknown[] }>(response.body)).toEqual({ resent: 1, skipped: [] });
    await waitForMail(() => true);
    await settleMail();
    expect((await listOutbox()).length).toBe(before + 1);
    const items = itemsOf(await list());
    expect(items.some((item) => item.isResend)).toBe(true);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.action, 'message.resent'));
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain('@exemplo.test');
  });

  test('a second resend is a second attempt and the account links are refused', async () => {
    const original = itemsOf(await list()).find((item) => !item.isResend && item.templateLabel === 'E-mail: pré-reserva recebida');
    const again = await context.request({ method: 'POST', path: '/v1/message-history/resend', token: ownerToken, body: { ids: [original?.id] } });
    expect(dataOf<{ resent: number }>(again.body).resent).toBe(1);
    const account = itemsOf(await list()).find((item) => item.templateLabel === 'E-mail: confirmação de e-mail do hóspede');
    expect(account?.canResend).toBe(false);
    const refused = await context.request({ method: 'POST', path: '/v1/message-history/resend', token: ownerToken, body: { ids: [account?.id] } });
    expect(dataOf<{ resent: number; skipped: { reason: string }[] }>(refused.body)).toMatchObject({ resent: 0, skipped: [{ reason: 'Link de segurança: peça um novo pelo próprio fluxo' }] });
    expect((await context.request({ method: 'POST', path: '/v1/message-history/resend', token: ownerToken, body: { ids: [] } })).status).toBe(400);
  });
});
