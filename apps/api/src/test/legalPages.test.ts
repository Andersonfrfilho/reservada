// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, dataDeletionRequests, tenants } from '@/infra/database/schema';
import { createStaticHandler } from '@/infra/http/staticFiles';
import { LEGAL_PAGE_KINDS, LEGAL_PLACEHOLDERS } from '@/modules/legal/legal.constant';
import { LEGAL_SLUGS, buildLegalDocument, buildMenuDocument } from '@/modules/legal/legalPageDocument';
import { loadLocalizedLegalDocument } from '@/modules/legal/loadLocalizedLegalDocument';
import { renderMarkdownToHtml } from '@/modules/legal/legalMarkdown';
import { legalTemplateOf } from '@/modules/legal/legalTemplates';
import { buildLegalValues, fillLegalTemplate } from '@/modules/legal/legalValues';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { TranslationsService } from '@/modules/translations/translations.service';
import { SITE_LOCALES, TRANSLATED_SITE_LOCALES, type SiteLocale } from '@/shared/i18n/siteLocales';

import { buildValidCpf } from './cpfFixture';
import { settleMail, listOutbox } from './mailSupport';
import { buildExtraTenantParams, createTestContext, dataOf, signUpGuest, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const OTHER_SLUG = 'outro-estabelecimento';
const PROFILE = {
  tradeName: 'Pousada Exemplo', legalName: 'Pousada Exemplo Ltda', taxId: '11.222.333/0001-81', municipalRegistration: '', stateRegistration: '',
  email: 'contato@exemplo.local', phone: '(00) 99999-0000',
  address: { postalCode: '00000-000', street: 'Rua Exemplo', streetNumber: '10', complement: '', district: 'Centro', city: 'Cidade Exemplo', state: 'SP' },
};
type PublicPage = { kind: string; title: string; markdown: string; updatedOn: string; isCustom: boolean; description: string; locale?: string; isFallback?: boolean; updatedLabel?: string };
type Notice = { category: string; title: string; payload: { link?: string } };

let context: TestContext;
let ownerToken = '';
let frontDeskToken = '';
let phoneCounter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await context.request({ method: 'PUT', path: '/v1/company', token: ownerToken, body: PROFILE });
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia', email: 'bia-legal@teste.local', password: 'bia-12345', role: 'front_desk' } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia-legal@teste.local', password: 'bia-12345' }, ip: 'bia-legal' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

const fetchPage = (kind: string, slug = SLUG, lang = '') => context.request({ method: 'GET', path: `/v1/public/${slug}/legal-pages/${kind}${lang ? `?lang=${lang}` : ''}` });

describe('template filling', () => {
  test('every placeholder in every generic text is a known one, and filling leaves none behind', () => {
    const known = new Set<string>(LEGAL_PLACEHOLDERS.map((placeholder) => placeholder.name));
    const values = buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test' });
    for (const kind of LEGAL_PAGE_KINDS) {
      const template = legalTemplateOf(kind);
      for (const [, name] of template.matchAll(/\{\{(\w+)\}\}/g)) expect(known.has(name ?? '')).toBe(true);
      expect(fillLegalTemplate({ template, values })).not.toContain('{{');
    }
  });

  test('the terms state the cancellation deadline, the refund bands and the yearly limit of the company, in every language, and drop the limit when it is off', () => {
    const rules = resolveBookingRules({ guestCancelMinDaysBeforeCheckIn: 10, guestCancelLimitPerYear: 3 });
    for (const locale of SITE_LOCALES) {
      const values = buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test', locale, bookingRules: rules });
      const terms = fillLegalTemplate({ template: legalTemplateOf('terms', locale), values });
      expect(terms).toContain('10');
      expect(terms).toContain('60');
      expect(terms).toContain('3');
      expect(terms).not.toContain('{{');
    }
    const noLimit = buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test', bookingRules: resolveBookingRules({ guestCancelLimitPerYear: 0 }) });
    expect(noLimit.cancellationRules).not.toContain('por ano');
    expect(buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test', bookingRules: rules }).cancellationRules).toContain('até 3 reservas pagas por ano');
  });

  test('company data goes into the text; without contact data the text points to the site channels', () => {
    const profile = { ...PROFILE, address: { ...PROFILE.address, postalCode: '12345678' } };
    const full = buildLegalValues({ displayName: 'Casa Teste', profile, siteUrl: 'https://site.exemplo.test' });
    expect(full.controllerIdentity).toContain('Pousada Exemplo Ltda');
    expect(full.controllerIdentity).toContain('11.222.333/0001-81');
    expect(full.controllerIdentity).toContain('Rua Exemplo, 10');
    expect(full.contactSentence).toBe('pelo e-mail **contato@exemplo.local** ou pelo WhatsApp ou telefone **(00) 99999-0000**');
    expect(full.jurisdiction).toBe('foro da comarca de Cidade Exemplo/SP');
    expect(full.deletionUrl).toBe('https://site.exemplo.test/exclusao-de-dados');
    const empty = buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test' });
    expect(empty.contactSentence).toBe('pelos canais de contato publicados neste site');
    expect(empty.jurisdiction).toBe('foro do domicílio do consumidor');
    expect(empty.legalName).toBe('Casa Teste');
  });

  test('the markdown renderer escapes markup and keeps only safe links', () => {
    const html = renderMarkdownToHtml('## Título\n\n<script>alert(1)</script> **forte** [ok](https://a.test/x?y=1&z=2) [mau](javascript:alert(1))\n\n- um\n- dois');
    expect(html).toContain('<h2>Título</h2>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<strong>forte</strong>');
    expect(html).toContain('<a href="https://a.test/x?y=1&amp;z=2" rel="noreferrer">ok</a>');
    expect(html).not.toContain('href="javascript');
    expect(html).toContain('<ul><li>um</li><li>dois</li></ul>');
  });
});

describe('public pages and the owner text', () => {
  test('the three pages are public, filled with the company data and dated', async () => {
    for (const kind of LEGAL_PAGE_KINDS) {
      const response = await fetchPage(kind);
      expect(response.status).toBe(200);
      const page = dataOf<PublicPage>(response.body);
      expect(page.isCustom).toBe(false);
      expect(page.markdown).not.toContain('{{');
      expect(page.markdown).toContain('Pousada Exemplo');
      expect(page.updatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(page.description.length).toBeGreaterThan(20);
    }
    expect(dataOf<PublicPage>((await fetchPage('privacy')).body).markdown).toContain('11.222.333/0001-81');
    expect((await fetchPage('nada')).status).toBe(404);
    expect((await fetchPage('privacy', 'empresa-que-nao-existe')).status).toBe(404);
  });

  test('the owner text replaces the template, gets today as its date, accepts placeholders and survives a site save; empty goes back', async () => {
    const saved = await context.request({ method: 'PUT', path: '/v1/settings/legal-pages/terms', token: ownerToken, body: { body: '## Regras próprias\n\nFale com {{displayName}} em {{termsUrl}}.' } });
    expect(saved.status).toBe(200);
    const page = dataOf<PublicPage>((await fetchPage('terms')).body);
    expect(page.isCustom).toBe(true);
    expect(page.markdown).toContain('Regras próprias');
    expect(page.markdown).toContain('Fale com Pousada Exemplo em http');
    expect(page.updatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const site = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: site })).status).toBe(200);
    expect(dataOf<PublicPage>((await fetchPage('terms')).body).isCustom).toBe(true);
    expect(dataOf<PublicPage>((await fetchPage('privacy')).body).isCustom).toBe(false);
    const listed = dataOf<{ pages: { kind: string; isCustom: boolean; templateMarkdown: string }[] }>((await context.request({ method: 'GET', path: '/v1/settings/legal-pages', token: ownerToken })).body);
    expect(listed.pages.find((entry) => entry.kind === 'terms')?.isCustom).toBe(true);
    expect(listed.pages.find((entry) => entry.kind === 'terms')?.templateMarkdown).toContain('Estes termos explicam');
    await context.request({ method: 'PUT', path: '/v1/settings/legal-pages/terms', token: ownerToken, body: { body: '   ' } });
    expect(dataOf<PublicPage>((await fetchPage('terms')).body).isCustom).toBe(false);
  });

  test('only people with the settings permission edit the pages; anonymous gets 401', async () => {
    const attempt = { method: 'PUT', path: '/v1/settings/legal-pages/privacy', body: { body: 'x' } };
    expect((await context.request({ ...attempt })).status).toBe(401);
    expect((await context.request({ ...attempt, token: frontDeskToken })).status).toBe(403);
    expect((await context.request({ method: 'GET', path: '/v1/settings/legal-pages', token: frontDeskToken })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: '/v1/settings/legal-pages/inventada', token: ownerToken, body: { body: 'x' } })).status).toBe(404);
  });
});

describe('the pages in every site language', () => {
  const TITLES: Readonly<Record<SiteLocale, string>> = { 'pt-BR': 'Política de Privacidade', en: 'Privacy Policy', es: 'Política de Privacidad', 'zh-CN': '隐私政策' };
  const LANG: Readonly<Record<SiteLocale, string>> = { 'pt-BR': '', en: 'en', es: 'es', 'zh-CN': 'zh' };
  const translations = new TranslationsService(database);

  async function tenantId(): Promise<string> {
    const [tenant] = await database.select().from(tenants).where(eq(tenants.slug, SLUG));
    return tenant?.id ?? '';
  }

  test('every locale has all three templates with the same placeholders, and filling leaves none behind', () => {
    const values = (locale: SiteLocale) => buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://site.exemplo.test', locale });
    for (const kind of LEGAL_PAGE_KINDS) {
      const original = [...new Set([...legalTemplateOf(kind).matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]))].sort();
      for (const locale of TRANSLATED_SITE_LOCALES) {
        const template = legalTemplateOf(kind, locale);
        expect([...new Set([...template.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]))].sort()).toEqual(original);
        expect(fillLegalTemplate({ template, values: values(locale) })).not.toContain('{{');
        expect(template).not.toBe(legalTemplateOf(kind));
      }
    }
  });

  test('company data is written in the locale of the page', () => {
    const profile = { ...PROFILE, address: { ...PROFILE.address, postalCode: '12345678' } };
    const build = (locale: SiteLocale) => buildLegalValues({ displayName: 'Casa Teste', profile, siteUrl: 'https://site.exemplo.test', locale });
    expect(build('en').contactSentence).toBe('by e-mail at **contato@exemplo.local** or by WhatsApp or phone at **(00) 99999-0000**');
    expect(build('en').controllerIdentity).toContain('registered under CNPJ 11.222.333/0001-81');
    expect(build('es').controllerIdentity).toContain('con sede en Rua Exemplo, 10');
    expect(build('es').jurisdiction).toBe('el foro de la comarca de Cidade Exemplo/SP, Brasil');
    expect(build('zh-CN').controllerIdentity).toContain('是本页所述个人数据处理的责任方');
    expect(buildLegalValues({ displayName: 'Casa Teste', profile: undefined, siteUrl: 'https://s.test', locale: 'en' }).contactSentence).toBe('through the contact channels published on this site');
  });

  test('the generic text is served in English, Spanish and Chinese with the date in the language', async () => {
    for (const locale of SITE_LOCALES) {
      const page = dataOf<PublicPage>((await fetchPage('privacy', SLUG, LANG[locale])).body);
      expect(page.locale).toBe(locale);
      expect(page.isFallback).toBe(false);
      expect(page.isCustom).toBe(false);
      expect(page.title).toBe(TITLES[locale]);
      expect(page.markdown).not.toContain('{{');
      expect(page.markdown).toContain('Pousada Exemplo Ltda');
      // Spec 011: the guest's own Google calendar (purpose, consent, data sent, retention and erasure) is in the policy in every language.
      expect(page.markdown).toMatch(/Google (Agenda|Calendar|日历)/);
      expect(page.markdown.match(/Google (Agenda|Calendar|日历)/g)!.length).toBeGreaterThanOrEqual(3);
    }
    const english = dataOf<PublicPage>((await fetchPage('privacy', SLUG, 'en')).body);
    expect(english.markdown).toContain('Brazilian General Data Protection Law (LGPD, Law No. 13,709/2018)');
    expect(english.updatedLabel).toBe('December 18, 2026');
    expect(dataOf<PublicPage>((await fetchPage('terms', SLUG, 'es')).body).markdown).toContain('Estos términos explican');
    expect(dataOf<PublicPage>((await fetchPage('deletion', SLUG, 'zh')).body).updatedLabel).toBe('2026年12月18日');
    expect(dataOf<PublicPage>((await fetchPage('privacy', SLUG, 'xx')).body).locale).toBe('pt-BR');
  });

  test('an owner text with a translation serves the translation; without one it serves the Portuguese text flagged as fallback', async () => {
    await context.request({ method: 'PUT', path: '/v1/settings/legal-pages/deletion', token: ownerToken, body: { body: 'Texto próprio de {{displayName}}.' } });
    const id = await tenantId();
    try {
      const withoutTranslation = dataOf<PublicPage>((await fetchPage('deletion', SLUG, 'en')).body);
      expect(withoutTranslation.isCustom).toBe(true);
      expect(withoutTranslation.isFallback).toBe(true);
      expect(withoutTranslation.markdown).toBe('Texto próprio de Pousada Exemplo.');
      expect(withoutTranslation.title).toBe('Data deletion');
      expect(dataOf<PublicPage>((await fetchPage('deletion')).body).isFallback).toBe(false);

      await translations.save({ tenantId: id, entityType: 'site', entityKey: 'site', locale: 'en', fields: { 'legalPages.deletion.body': "{{displayName}}'s own text." } });
      const translated = dataOf<PublicPage>((await fetchPage('deletion', SLUG, 'en')).body);
      expect(translated.isFallback).toBe(false);
      expect(translated.markdown).toBe("Pousada Exemplo's own text.");
      expect(dataOf<PublicPage>((await fetchPage('deletion', SLUG, 'es')).body).isFallback).toBe(true);
      expect(dataOf<PublicPage>((await fetchPage('deletion')).body).markdown).toBe('Texto próprio de Pousada Exemplo.');
    } finally {
      await translations.save({ tenantId: id, entityType: 'site', entityKey: 'site', locale: 'en', fields: {} });
      await context.request({ method: 'PUT', path: '/v1/settings/legal-pages/deletion', token: ownerToken, body: { body: '' } });
    }
  });

  test('the server head: title per locale, the menu summary translated, and unknown paths ignored', async () => {
    const { legalPagesService } = context.application.services;
    const id = await tenantId();
    const [tenant] = await database.select().from(tenants).where(eq(tenants.id, id));
    if (!tenant) throw new Error('tenant missing');
    const load = (path: string, locale: SiteLocale) => loadLocalizedLegalDocument({ tenant, path, locale, legalPagesService, translations });
    for (const locale of SITE_LOCALES) expect((await load('privacidade', locale))?.title).toBe(`${TITLES[locale]} — Pousada Exemplo`);
    expect((await load('termos', 'en'))?.bodyHtml).toContain('Last updated: ');
    expect((await load('termos', 'zh-CN'))?.bodyHtml).toContain('最后更新: ');
    expect((await load('cardapio', 'en'))?.title).toBe('Menu — Pousada Exemplo');
    expect((await load('cardapio', 'es'))?.title).toBe('Menú — Pousada Exemplo');
    expect((await load('cardapio', 'zh-CN'))?.title).toBe('菜单 — Pousada Exemplo');
    expect((await load('cardapio', 'en'))?.description).toContain('menu');
    await translations.save({ tenantId: id, entityType: 'site', entityKey: 'site', locale: 'en', fields: { 'restaurant.summary': 'Home cooking by the river.' } });
    try {
      expect((await load('cardapio', 'en'))?.description).toBe('Home cooking by the river.');
    } finally {
      await translations.save({ tenantId: id, entityType: 'site', entityKey: 'site', locale: 'en', fields: {} });
    }
    expect(await load('produtos', 'en')).toBeUndefined();
    expect(buildMenuDocument({ siteName: 'X', summary: '' }).title).toBe('Cardápio — X');
  });
});

describe('the pages in the raw HTML (crawlers that do not run scripts)', () => {
  test('the site index is served with the title, the description and the text of the page', async () => {
    const root = await mkdtemp(join(tmpdir(), 'reservada-legal-'));
    try {
      const siteRoot = join(root, 'apps/frontend-site/dist');
      await mkdir(siteRoot, { recursive: true });
      await writeFile(join(siteRoot, 'index.html'), '<html><head><meta name="description" content="Faça seu pedido." />\n<title>Reservada</title></head><body><div id="root"></div></body></html>');
      const { legalPagesService } = context.application.services;
      const handler = createStaticHandler({
        repositoryRoot: root,
        loadLegalDocument: async (path) => {
          const [tenant] = await database.select().from(tenants).where(eq(tenants.slug, SLUG));
          const view = tenant && LEGAL_SLUGS.has(path) ? await legalPagesService.renderBySlug({ tenant, slug: path }) : undefined;
          return tenant && view ? buildLegalDocument({ view, siteName: tenant.name }) : undefined;
        },
      });
      const privacy = await (await handler(new Request('http://localhost/privacidade')))?.text();
      expect(privacy).toContain('<title>Política de Privacidade — Pousada Exemplo</title>');
      expect(privacy).toContain('<meta name="description" content="Como Pousada Exemplo trata');
      expect(privacy).toContain('Pousada Exemplo Ltda');
      expect(privacy).toContain('Última atualização:');
      expect(await (await handler(new Request('http://localhost/termos/')))?.text()).toContain('<h1>Termos de Uso</h1>');
      expect(await (await handler(new Request('http://localhost/exclusao-de-dados')))?.text()).toContain('Excluir minha conta e meus dados');
      const other = await (await handler(new Request('http://localhost/produtos')))?.text();
      expect(other).toContain('<title>Reservada</title>');
      expect(other).not.toContain('Política de Privacidade');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('guest data-deletion request', () => {
  const requestPath = (slug = SLUG) => `/v1/public/${slug}/guests/me/data-deletion-request`;

  async function newGuest(slug = SLUG): Promise<string> {
    phoneCounter += 1;
    return signUpGuest({ context, slug, phone: `(00) 96666-${String(1000 + phoneCounter)}`, cpf: buildValidCpf(4000 + phoneCounter), ip: `legal-guest-${phoneCounter}` });
  }
  const ask = (cookie: string, params: { readonly method?: string; readonly slug?: string; readonly ip?: string } = {}) => context.request({
    method: params.method ?? 'POST', path: requestPath(params.slug), ip: params.ip ?? 'legal-ask', headers: { cookie },
  });

  test('requires a signed-in guest of that company', async () => {
    expect((await context.request({ method: 'POST', path: requestPath(), ip: 'legal-anon' })).status).toBe(401);
    expect((await context.request({ method: 'GET', path: requestPath(), ip: 'legal-anon' })).status).toBe(401);
    await new TenantsService(database).create(buildExtraTenantParams(OTHER_SLUG));
    const cookie = await newGuest();
    expect((await ask(cookie, { slug: OTHER_SLUG, ip: 'legal-cross' })).status).toBe(401);
  });

  test('creates one request, notifies the team by bell and e-mail, audits it, and repeating it creates nothing new', async () => {
    const cookie = await newGuest();
    expect(dataOf<{ status: string }>((await ask(cookie, { method: 'GET' })).body).status).toBe('none');
    const first = await ask(cookie, { ip: 'legal-first' });
    expect(first.status).toBe(201);
    const state = dataOf<{ status: string; deadlineOn: string }>(first.body);
    expect(state.status).toBe('pending');
    expect(state.deadlineOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const again = await ask(cookie, { ip: 'legal-first' });
    expect(again.status).toBe(200);
    expect(dataOf<{ status: string }>(again.body).status).toBe('pending');

    const requests = await database.select().from(dataDeletionRequests);
    const mine = requests.filter((row) => row.status === 'pending');
    expect(mine.length).toBeGreaterThanOrEqual(1);

    const notices = dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body).filter((notice) => notice.category === 'privacy');
    expect(notices.length).toBe(1);
    expect(notices[0]?.payload.link).toBe('/privacidade');
    const frontDeskNotices = dataOf<Notice[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: frontDeskToken })).body);
    expect(frontDeskNotices.some((notice) => notice.category === 'privacy')).toBe(false);

    await settleMail();
    const mails = (await listOutbox()).filter((mail) => mail.subject.includes('Pedido de exclusão de dados'));
    expect(mails.length).toBe(1);
    expect(mails[0]?.html).not.toContain('Hóspede Teste');

    const trail = await database.select().from(auditEvents).where(and(eq(auditEvents.action, 'data_deletion.requested'), eq(auditEvents.actorKind, 'guest')));
    expect(trail.length).toBe(1);
    expect(trail[0]?.ip).toBe('legal-first');
  });

  test('is rate limited per guest', async () => {
    const cookie = await newGuest();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) statuses.push((await ask(cookie, { ip: 'legal-flood' })).status);
    expect(statuses.at(-1)).toBe(429);
  });

  test('the team lists, closes and cannot touch the requests of another company', async () => {
    const list = async (token = ownerToken) => context.request({ method: 'GET', path: '/v1/data-deletion-requests?status=pending', token });
    expect((await list(frontDeskToken)).status).toBe(403);
    expect((await context.request({ method: 'GET', path: '/v1/data-deletion-requests' })).status).toBe(401);
    const items = dataOf<{ id: string; guestName: string; status: string }[]>((await list()).body);
    expect(items.length).toBeGreaterThanOrEqual(1);
    const target = items[0]?.id ?? '';

    const foreignCookie = await newGuest(OTHER_SLUG);
    expect((await ask(foreignCookie, { slug: OTHER_SLUG, ip: 'legal-foreign' })).status).toBe(201);
    const [foreign] = await database.select().from(dataDeletionRequests).innerJoin(tenants, eq(tenants.id, dataDeletionRequests.tenantId)).where(eq(tenants.slug, OTHER_SLUG));
    const foreignId = foreign?.data_deletion_requests.id ?? '';
    expect(items.some((item) => item.id === foreignId)).toBe(false);
    expect((await context.request({ method: 'POST', path: `/v1/data-deletion-requests/${foreignId}/resolve`, token: ownerToken, body: { outcome: 'completed' } })).status).toBe(404);

    expect((await context.request({ method: 'POST', path: `/v1/data-deletion-requests/${target}/resolve`, token: ownerToken, body: { outcome: 'bogus' } })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: `/v1/data-deletion-requests/${target}/resolve`, token: ownerToken, body: { outcome: 'completed' } })).status).toBe(204);
    expect((await context.request({ method: 'POST', path: `/v1/data-deletion-requests/${target}/resolve`, token: ownerToken, body: { outcome: 'completed' } })).status).toBe(404);
    const closed = await database.select().from(auditEvents).where(eq(auditEvents.action, 'data_deletion.completed'));
    expect(closed.length).toBe(1);
  });

  test('after the request is closed the guest can ask again', async () => {
    const cookie = await newGuest();
    expect((await ask(cookie, { ip: 'legal-reopen' })).status).toBe(201);
    const [row] = await database.select().from(dataDeletionRequests).where(eq(dataDeletionRequests.status, 'pending')).limit(50);
    expect(row).toBeDefined();
    const open = (await database.select().from(dataDeletionRequests)).filter((entry) => entry.status === 'pending');
    for (const entry of open) await database.update(dataDeletionRequests).set({ status: 'declined', resolvedAt: new Date() }).where(eq(dataDeletionRequests.id, entry.id));
    expect((await ask(cookie, { ip: 'legal-reopen' })).status).toBe(201);
  });
});
