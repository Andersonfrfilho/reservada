// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents } from '@/infra/database/schema';
import { fillTemplate, templateOptionsFor } from '@/modules/whatsapp/templates/reservationTemplates';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let ownerToken = '';
const STAY = { kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: '5511988880300', checkIn: '2027-02-05', checkOut: '2027-02-07', guests: 2, notes: '' };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('WhatsApp templates for a guest outside the 24 h window', () => {
  test('the stay template is filled with the first name, the code and both dates', () => {
    const [option] = templateOptionsFor({ guestName: 'Maria Exemplo', code: 'RES-TESTE1', status: 'pending', checkIn: '2027-02-05', checkOut: '2027-02-07' });
    expect(option?.name).toBe('reserva_recebida');
    expect(option?.preview).toStartWith('Oi, Maria! Recebemos seu pedido de reserva *RES-TESTE1* para 05/02/2027');
    expect(option?.preview).not.toContain('{{');
    expect(templateOptionsFor({ guestName: 'Ana', code: 'RES-1', status: 'pending', checkIn: '2027-02-05', checkOut: null })).toEqual([]);
    expect(templateOptionsFor({ guestName: 'Ana', code: 'RES-1', status: 'cancelled', checkIn: '2027-02-05', checkOut: '2027-02-07' })).toEqual([]);
    expect(fillTemplate({ body: '{{1}} e {{2}}', parameters: ['a'] })).toBe('a e {{2}}');
  });

  test('the team sends it by hand: one call to Meta with the template and its parameters, audited with the name only', async () => {
    const created = dataOf<{ id: string; code: string }>((await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: STAY })).body);
    const options = dataOf<{ name: string; preview: string }[]>((await context.request({ method: 'GET', path: `/v1/reservations/${created.id}/reply-templates`, token: ownerToken })).body);
    expect(options.map((option) => option.name)).toEqual(['reserva_recebida']);
    const before = context.graphRequests.length;
    const sent = await context.request({ method: 'POST', path: `/v1/reservations/${created.id}/reply-template`, token: ownerToken, body: { templateName: 'reserva_recebida' } });
    expect(sent.status).toBe(200);
    expect(context.graphRequests.length).toBe(before + 1);
    const [audit] = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'conversation.template_sent'), eq(auditEvents.targetId, created.id)));
    expect(audit?.metadata).toEqual({ templateName: 'reserva_recebida' });
  });

  test('an unknown template is refused before anything is sent', async () => {
    const created = dataOf<{ id: string }>((await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...STAY, guestPhone: '5511988880301' } })).body);
    const before = context.graphRequests.length;
    const refused = await context.request({ method: 'POST', path: `/v1/reservations/${created.id}/reply-template`, token: ownerToken, body: { templateName: 'promocao' } });
    expect(refused.status).toBe(400);
    expect(context.graphRequests.length).toBe(before);
  });
});
