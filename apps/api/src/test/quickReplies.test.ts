// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { seedQuickReplies } from '@/infra/database/seed';
import { SEED_QUICK_REPLIES } from '@/infra/database/seed-data/quickReplies.seed';
import { SEED_TENANT, buildSeedSiteSettings } from '@/infra/database/seed-data/sitioDaVeinha.seed';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { createTestContext, dataOf, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;
let frontDeskToken: string;

type QuickReplyView = { id: string; title: string; shortcut: string; body: string };

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-qr@teste.local', role: 'front_desk' });
});

afterAll(async () => {
  await context.stop();
});

describe('T2.2 quick replies (meta-whatsapp-module)', () => {
  test('the owner creates, edits and deletes; front desk lists but cannot write', async () => {
    const created = await context.request({
      method: 'POST', path: '/v1/whatsapp/quick-replies', token: ownerToken, body: { title: 'Horário', shortcut: 'horario-teste', body: 'Abrimos às 9h.' },
    });
    expect(created.status).toBe(201);
    const reply = dataOf<QuickReplyView>(created.body);

    const listed = await context.request({ method: 'GET', path: '/v1/whatsapp/quick-replies', token: frontDeskToken });
    expect(listed.status).toBe(200);
    expect(dataOf<QuickReplyView[]>(listed.body).map((item) => item.shortcut)).toContain('horario-teste');

    const blocked = [
      await context.request({ method: 'POST', path: '/v1/whatsapp/quick-replies', token: frontDeskToken, body: { title: 'x', shortcut: 'x', body: 'x' } }),
      await context.request({ method: 'PUT', path: `/v1/whatsapp/quick-replies/${reply.id}`, token: frontDeskToken, body: { title: 'x', shortcut: 'x', body: 'x' } }),
      await context.request({ method: 'DELETE', path: `/v1/whatsapp/quick-replies/${reply.id}`, token: frontDeskToken }),
    ];
    expect(blocked.map((response) => response.status).every((status) => status === 401 || status === 403)).toBe(true);

    const updated = await context.request({
      method: 'PUT', path: `/v1/whatsapp/quick-replies/${reply.id}`, token: ownerToken, body: { title: 'Horário', shortcut: 'horario-teste', body: 'Abrimos às 8h.' },
    });
    expect(dataOf<QuickReplyView>(updated.body).body).toBe('Abrimos às 8h.');
    expect((await context.request({ method: 'DELETE', path: `/v1/whatsapp/quick-replies/${reply.id}`, token: ownerToken })).status).toBe(204);
  });

  test('no login gets no identity, and a repeated shortcut is a 409', async () => {
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: '/v1/whatsapp/quick-replies' })).status);
    const body = { title: 'Dup', shortcut: 'dup-teste', body: 'Texto.' };
    expect((await context.request({ method: 'POST', path: '/v1/whatsapp/quick-replies', token: ownerToken, body })).status).toBe(201);
    expect((await context.request({ method: 'POST', path: '/v1/whatsapp/quick-replies', token: ownerToken, body })).status).toBe(409);
  });

  test('a quick reply of another tenant is invisible and a 404 to edit or delete', async () => {
    const other = await new TenantsService(database).create({
      slug: 'outro-sitio-qr', ...SEED_TENANT, name: 'Outro Sítio', siteSettings: buildSeedSiteSettings({ reservationUrl: 'http://localhost/x' }),
    });
    const foreign = await context.application.whatsapp.module.quickReplies.create.execute({
      companyId: other.id, title: 'De outro', shortcut: 'de-outro', body: 'Texto de outro sítio.',
    });
    const listed = await context.request({ method: 'GET', path: '/v1/whatsapp/quick-replies', token: ownerToken });
    expect(dataOf<QuickReplyView[]>(listed.body).map((item) => item.shortcut)).not.toContain('de-outro');
    const body = { title: 'x', shortcut: 'de-outro', body: 'x' };
    expect((await context.request({ method: 'PUT', path: `/v1/whatsapp/quick-replies/${foreign.id}`, token: ownerToken, body })).status).toBe(404);
    expect((await context.request({ method: 'DELETE', path: `/v1/whatsapp/quick-replies/${foreign.id}`, token: ownerToken })).status).toBe(404);
  });

  test('the seed adds the sítio replies once and leaves what the team wrote', async () => {
    await seedQuickReplies({ database, environment });
    expect((await seedQuickReplies({ database, environment })).created).toBe(0);
    const listed = await context.request({ method: 'GET', path: '/v1/whatsapp/quick-replies', token: frontDeskToken });
    const shortcuts = dataOf<QuickReplyView[]>(listed.body).map((item) => item.shortcut);
    for (const reply of SEED_QUICK_REPLIES) expect(shortcuts).toContain(reply.shortcut);
  });
});
