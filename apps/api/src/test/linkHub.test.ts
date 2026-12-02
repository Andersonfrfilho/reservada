// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;
const createdIds: string[] = [];

type AdminLink = { id: string; title: string; isEnabled: boolean; clicks: { total: number; last30Days: number; lastClickedAt?: string } };
type PublicLink = { id: string; title: string; url: string };

async function createLink(body: Record<string, unknown>): Promise<AdminLink> {
  const response = await context.request({ method: 'POST', path: '/v1/link-hub/links', token: ownerToken, body });
  expect(response.status).toBe(201);
  const link = dataOf<AdminLink>(response.body);
  createdIds.push(link.id);
  return link;
}

async function publicLinks(lang?: string): Promise<PublicLink[]> {
  const response = await context.request({ method: 'GET', path: `/v1/link-hub/public/links${lang ? `?lang=${lang}` : ''}` });
  expect(response.status).toBe(200);
  return dataOf<PublicLink[]>(response.body);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await Promise.allSettled(createdIds.map((id) => context.request({ method: 'DELETE', path: `/v1/link-hub/links/${id}`, token: ownerToken })));
  await context.stop();
});

describe('bio links page (link-hub-module)', () => {
  test('an enabled link is public in the visitor language; a switched-off one is not', async () => {
    const shown = await createLink({ title: 'Reservas de teste', url: '/#hospedagem', icon: 'calendar', translations: { en: { title: 'Test bookings' } } });
    const hidden = await createLink({ title: 'Airbnb de teste', url: 'https://www.airbnb.com.br/', icon: 'airbnb', isEnabled: false });

    expect((await publicLinks()).map((link) => link.id)).toContain(shown.id);
    expect((await publicLinks()).map((link) => link.id)).not.toContain(hidden.id);
    expect((await publicLinks('en')).find((link) => link.id === shown.id)?.title).toBe('Test bookings');
    expect((await publicLinks('es')).find((link) => link.id === shown.id)?.title).toBe('Reservas de teste');
  });

  test('a click is counted for an enabled link only, with no login', async () => {
    const link = await createLink({ title: 'Site de teste', url: '/' });
    expect((await context.request({ method: 'POST', path: `/v1/link-hub/public/links/${link.id}/clicks` })).status).toBe(204);
    await context.request({ method: 'PATCH', path: `/v1/link-hub/links/${link.id}`, token: ownerToken, body: { isEnabled: false } });
    expect((await context.request({ method: 'POST', path: `/v1/link-hub/public/links/${link.id}/clicks` })).status).toBe(404);

    const list = await context.request({ method: 'GET', path: '/v1/link-hub/links', token: ownerToken });
    expect(dataOf<AdminLink[]>(list.body).find((item) => item.id === link.id)?.clicks).toEqual({ total: 1, last30Days: 1, lastClickedAt: expect.any(String) });
  });

  test('admin needs content:manage; another tenant link is a 404', async () => {
    expect([401, 403]).toContain((await context.request({ method: 'GET', path: '/v1/link-hub/links' })).status);
    const other = await new TenantsService(database).create(buildExtraTenantParams('outro-links'));
    const foreign = await context.application.linkHub.useCases.createLink.execute({ companyId: other.id, input: { title: 'Outro', url: '/' } });
    expect((await context.request({ method: 'PATCH', path: `/v1/link-hub/links/${foreign.id}`, token: ownerToken, body: { title: 'x' } })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: `/v1/link-hub/public/links/${foreign.id}/clicks` })).status).toBe(404);
    await context.application.linkHub.useCases.removeLink.execute({ companyId: other.id, id: foreign.id });
  });

  test('an unsafe address is refused', async () => {
    const response = await context.request({ method: 'POST', path: '/v1/link-hub/links', token: ownerToken, body: { title: 'x', url: 'javascript:alert(1)' } });
    expect(response.status).toBe(400);
  });
});
