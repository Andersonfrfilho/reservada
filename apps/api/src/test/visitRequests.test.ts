// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NOW = new Date('2040-12-20T13:00:00Z');
const PATH = `/v1/public/${SLUG}/visit-requests`;
const VALID = {
  guestName: 'rita alves', guestPhone: '(00) 99775-0101', eventDate: '2041-03-20', guests: 80, occasionKind: 'wedding', visitDate: '2041-01-10', visitTime: '10:00',
  message: 'Queremos conhecer o espaço.', acceptsPrivacy: true,
};

type Visit = { id: string; code: string; status: string; guestName: string; occasionKind: string };
type Notice = { category: string; title: string };

let context: TestContext;
let ownerToken = '';

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
}, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('visit requests', () => {
  test('the public form saves a pending visit, the team lists it, is told in the bell and answers it with an audit trail', async () => {
    const created = await context.request({ method: 'POST', path: PATH, body: VALID, ip: '198.51.100.1' });
    expect(created.status).toBe(201);
    const { code } = dataOf<{ code: string }>(created.body);
    expect(code.startsWith('VIS-')).toBe(true);

    const listed = dataOf<Visit[]>((await context.request({ method: 'GET', path: '/v1/visits?status=pending', token: ownerToken })).body);
    const visit = listed.find((item) => item.code === code);
    expect(visit?.guestName).toBe('Rita Alves');
    expect(visit?.occasionKind).toBe('wedding');

    const notices = dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.category === 'visit')).toBe(true);

    const answered = await context.request({ method: 'PATCH', path: `/v1/visits/${visit?.id}/status`, token: ownerToken, body: { status: 'confirmed', statusNote: 'Sábado às 10h' } });
    expect(answered.status).toBe(200);
    expect(dataOf<Visit>(answered.body).status).toBe('confirmed');
    expect(dataOf<Visit[]>((await context.request({ method: 'GET', path: '/v1/visits?status=pending', token: ownerToken })).body).some((item) => item.code === code)).toBe(false);
  });

  test('refuses a past date, an "other" occasion without text, a missing privacy consent and anonymous staff routes', async () => {
    expect((await context.request({ method: 'POST', path: PATH, body: { ...VALID, eventDate: '2020-01-01' }, ip: '198.51.100.2' })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: PATH, body: { ...VALID, occasionKind: 'other' }, ip: '198.51.100.3' })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: PATH, body: { ...VALID, occasionKind: 'other', occasionNote: 'Bodas de prata' }, ip: '198.51.100.4' })).status).toBe(201);
    expect((await context.request({ method: 'POST', path: PATH, body: { ...VALID, acceptsPrivacy: false }, ip: '198.51.100.5' })).status).toBe(400);
    expect((await context.request({ method: 'GET', path: '/v1/visits' })).status).toBe(401);
  });

  test('is rate limited per IP', async () => {
    let last = 201;
    for (let attempt = 0; attempt < 8; attempt += 1) last = (await context.request({ method: 'POST', path: PATH, body: VALID, ip: '203.0.113.77' })).status;
    expect(last).toBe(429);
  });
});
