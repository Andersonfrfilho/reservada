// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';
import { TemplatePreviewStore } from '@/modules/mail/mailTemplatePreview';

import { buildValidCpf } from './cpfFixture';
import { markedSubject, waitForMail } from './mailSupport';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const RENAMED = 'Pousada Prévia Teste';
const KEY = MAIL_TEMPLATE_KEY.GUEST_EMAIL_CONFIRMATION;
const MODEL_PATH = new URL('../modules/mail/templates/account-guest-email-confirmation.html', import.meta.url);
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let originalName = '';
let packageName = '';

async function fetchRaw(path: string): Promise<Response> {
  const response = await context.application.router.handle(new Request(`http://localhost${path}`), 'preview-raw');
  if (!response) throw new Error(`no route for ${path}`);
  return response;
}

type Preview = { html: string; subject: string; url: string };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  originalName = tenant?.name ?? '';
  await database.update(tenants).set({ name: RENAMED }).where(eq(tenants.id, tenantId));
  packageName = (await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true }))[0]?.name ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.update(tenants).set({ name: originalName }).where(eq(tenants.id, tenantId));
  await context.stop();
});

const preview = (body: string, token: string | null = ownerToken, key: string = KEY) =>
  context.request({ method: 'POST', path: '/v1/mail-templates/preview', body: { key, subject: 'Confirme seu e-mail', body }, ...(token ? { token } : {}) });

describe('e-mail model preview', () => {
  test('is rendered with the company name, a real package, brand header, button and footer, never the example company', async () => {
    const body = readFileSync(MODEL_PATH, 'utf8');
    const response = await preview(body);
    expect(response.status).toBe(200);
    const { html, subject } = dataOf<Preview>(response.body);
    expect(subject).toBe(markedSubject('Confirme seu e-mail'));
    expect(html).toContain(RENAMED);
    expect(html).not.toContain('Pousada Exemplo');
    expect(html).toContain('Confirmar meu e-mail');
    expect(html).toContain('background:#');
    expect(packageName).not.toBe('');
  });

  test('the sample of a model that shows the package uses a real package of the company, not the catalog example', async () => {
    const body = readFileSync(new URL('../modules/mail/templates/guest-prebooking-received.html', import.meta.url), 'utf8');
    const { html } = dataOf<Preview>((await preview(body, ownerToken, MAIL_TEMPLATE_KEY.GUEST_PREBOOKING_RECEIVED)).body);
    expect(html).toContain(packageName.replace(/&/g, '&amp;'));
    expect(html).not.toContain('Chalé Jardim');
  });

  test('is served as a signed, short-lived document with its own content policy, sandboxed and equal to the returned html', async () => {
    const { html, url } = dataOf<Preview>((await preview('<p>Olá {{tenantName}}</p>{{logoHtml}}')).body);
    const served = await fetchRaw(url);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toContain('text/html');
    expect(await served.text()).toBe(html);
    expect(served.headers.get('content-security-policy')).toContain('sandbox');
    expect(served.headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'");
    expect(html).toContain(`Olá ${RENAMED}`);
    expect((await fetchRaw(url.replace(/sig=[0-9a-f]{4}/, 'sig=0000'))).status).toBe(404);
  });

  test('refuses a model with script, and needs the permission to edit the robot', async () => {
    expect((await preview('<p>x</p><script>alert(1)</script>')).status).toBe(400);
    expect((await preview('<p>x</p>', null)).status).toBe(401);
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia Prévia', email: 'bia-previa@teste.local', password: 'bia-12345', role: 'front_desk' } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia-previa@teste.local', password: 'bia-12345' }, ip: 'bia-previa' });
    expect((await preview('<p>x</p>', dataOf<{ accessToken: string }>(login.body).accessToken)).status).toBe(403);
  });

  test('is the same HTML the guest receives: the model sent for real equals the preview built from the same values', async () => {
    const phone = '(00) 95555-4001';
    const email = 'previa-igual@exemplo.test';
    const signUp = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: 'previa-igual', body: guestSignUpBody({ phone, cpf: buildValidCpf(6001), email, name: 'Maria Silva', password: GUEST_TEST_PASSWORD }) });
    expect(signUp.status).toBe(201);
    const sent = await waitForMail((mail) => mail.toAddress === email && mail.subject === markedSubject('Confirme seu e-mail'));
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.email, email));
    expect(account?.id).toBeTruthy();
    const { html } = dataOf<Preview>((await preview(readFileSync(MODEL_PATH, 'utf8'))).body);
    const mask = (value: string): string => value.replace(/href="[^"]*"/g, 'href="#"').replace(/<img[^>]*>/g, '<img>').replace(/https?:\/\/[^\s<"]+/g, 'URL').replace(/\s+/g, ' ');
    expect(mask(html)).toBe(mask(sent.html));
  });
});

describe('preview store', () => {
  test('keeps a document only for its time to live and caps how many it holds', () => {
    let now = 1_000;
    const store = new TemplatePreviewStore(() => now);
    const id = store.put('<p>a</p>');
    expect(store.find(id)).toBe('<p>a</p>');
    now += 11 * 60 * 1000;
    expect(store.find(id)).toBeUndefined();
    const ids = Array.from({ length: 205 }, (_, index) => store.put(`<p>${index}</p>`));
    expect(store.find(ids[0] ?? '')).toBeUndefined();
    expect(store.find(ids[204] ?? '')).toBe('<p>204</p>');
  });
});
