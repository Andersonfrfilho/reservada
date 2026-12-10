// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants, type SiteSettings } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { legalTemplateOf } from '@/modules/legal/legalTemplates';
import { ignoreWelcomeAnswers } from '@/modules/reservations/welcomeSurprise';

import { buildValidCpf } from './cpfFixture';
import { bodiesOf, createChatOpener, type BotChat } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SLUG = environment.DEFAULT_TENANT_SLUG;

setDefaultTimeout(30_000);

let context: TestContext;
let originalSettings: SiteSettings | undefined;
let tenantId = '';
let packageId = '';
let ownerToken = '';
let cpfSeed = 7300;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009981' });

async function setWelcomeSurprise(isEnabled: boolean | undefined): Promise<void> {
  const { welcomeSurprise: _previous, ...rest } = originalSettings!;
  await database.update(tenants).set({ siteSettings: isEnabled === undefined ? rest : { ...rest, welcomeSurprise: { isEnabled } } }).where(eq(tenants.id, tenantId));
}

async function requestFromSite(ip: string) {
  cpfSeed += 1;
  const body = {
    kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: `(00) 97777-${3000 + cpfSeed - 7300}`, guestEmail: null, guestCpf: buildValidCpf(cpfSeed), checkIn: '2031-03-10', checkOut: '2031-03-12', guests: 2, notes: '', acceptsPrivacy: true,
    bookerGender: 'female', occasionKind: 'birthday', occasionNote: 'Maria', occasionDate: '2031-03-11', lovesNote: 'chocolate',
  };
  const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip, body });
  expect(response.status).toBe(201);
  const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
  return row;
}

async function reachSummaryOrOccasion(chat: BotChat) {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  await chat.tap('lodging', 'button');
  await chat.tap(packageId, 'list');
  await chat.text('12/12');
  await chat.text('14/12');
  await chat.text('2');
  await chat.tap('0', 'list');
  await chat.text('Maria');
  await chat.tap('skip', 'button');
  return chat.tap('skip', 'button');
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  originalSettings = tenant?.siteSettings;
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'lodging', name: 'Cabana sem surpresa', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 96, isPaused: false,
  } })).id;
  ownerToken = await context.loginAsOwner();
}, 30_000);
afterAll(async () => {
  if (originalSettings) await database.update(tenants).set({ siteSettings: originalSettings }).where(eq(tenants.id, tenantId));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('welcome surprise switch', () => {
  test('the site payload says it is on by default and off when the company turns it off', async () => {
    await setWelcomeSurprise(undefined);
    const fallback = dataOf<{ welcomeSurprise: { isEnabled: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(fallback.welcomeSurprise.isEnabled).toBe(true);
    await setWelcomeSurprise(false);
    const off = dataOf<{ welcomeSurprise: { isEnabled: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(off.welcomeSurprise.isEnabled).toBe(false);
  });

  test('on: a site request keeps the answers; off: they are ignored, nothing breaks', async () => {
    await setWelcomeSurprise(true);
    expect(await requestFromSite('welcome-on')).toMatchObject({ occasionKind: 'birthday', occasionNote: 'Maria', bookerGender: 'female', lovesNote: 'chocolate' });
    await setWelcomeSurprise(false);
    expect(await requestFromSite('welcome-off')).toMatchObject({ occasionKind: null, occasionNote: null, occasionDate: null, bookerGender: null, lovesNote: null });
  });

  test('a request without any welcome field works with the switch off', async () => {
    await setWelcomeSurprise(false);
    const body = { kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: '(00) 97777-3098', guestEmail: null, guestCpf: buildValidCpf(7399), checkIn: '2031-04-10', checkOut: '2031-04-12', guests: 2, notes: '', acceptsPrivacy: true };
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'welcome-off-plain', body })).status).toBe(201);
  });

  test('ignoreWelcomeAnswers only drops the answers when off', () => {
    const body: Record<string, unknown> = { guestName: 'Maria Exemplo', occasionKind: 'birthday', lovesNote: 'x', addonIds: ['a'] };
    expect(ignoreWelcomeAnswers({ body, settings: { welcomeSurprise: { isEnabled: true } } as SiteSettings })).toEqual(body);
    expect(ignoreWelcomeAnswers({ body, settings: { welcomeSurprise: { isEnabled: false } } as SiteSettings })).toEqual({ guestName: 'Maria Exemplo', addonIds: ['a'] });
  });

  test('the robot asks "celebrating something?" when on and goes straight to the summary when off', async () => {
    await setWelcomeSurprise(true);
    expect(bodiesOf(await reachSummaryOrOccasion(openChat()))).toContain('Estão comemorando algo especial');
    await setWelcomeSurprise(false);
    const chat = openChat();
    const replies = await reachSummaryOrOccasion(chat);
    expect(bodiesOf(replies)).not.toContain('Estão comemorando algo especial');
    expect(bodiesOf(replies)).toContain('Resumo');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ channel: 'whatsapp', occasionKind: null, occasionNote: null });
  });

  test('the privacy template drops the welcome-surprise bullets (every language) only when off', () => {
    for (const locale of ['pt-BR', 'en', 'es', 'zh-CN'] as const) {
      const on = legalTemplateOf('privacy', locale);
      const off = legalTemplateOf('privacy', locale, { isWelcomeSurpriseEnabled: false });
      expect(on.split('\n').length - off.split('\n').length).toBe(2);
      expect(legalTemplateOf('privacy', locale, { isWelcomeSurpriseEnabled: true })).toBe(on);
    }
  });

  test('the panel switches route reads the defaults, saves both flags and keeps them through a Site form save', async () => {
    await setWelcomeSurprise(undefined);
    const read = dataOf<{ isWelcomeSurpriseEnabled: boolean; isSiteRequestWhatsAppEnabled: boolean; isUndecidedPackageAllowed: boolean; isSiteChatEnabled: boolean; isOrderPaymentEnabled: boolean }>((await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken })).body);
    expect(read).toEqual({ isWelcomeSurpriseEnabled: true, isSiteRequestWhatsAppEnabled: true, isUndecidedPackageAllowed: true, isSiteChatEnabled: false, isOrderPaymentEnabled: true });
    const saved = await context.request({ method: 'PUT', path: '/v1/company/switches', token: ownerToken, body: { isWelcomeSurpriseEnabled: false, isSiteRequestWhatsAppEnabled: false, isUndecidedPackageAllowed: true, isSiteChatEnabled: true } });
    expect(dataOf<{ isWelcomeSurpriseEnabled: boolean }>(saved.body).isWelcomeSurpriseEnabled).toBe(false);
    const site = (await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body;
    const { welcomeSurprise: _a, guestNotifications: _b, packageChoice: _c, siteChat: _d, ...form } = dataOf<Record<string, unknown>>(site);
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form })).status).toBe(200);
    const after = dataOf<{ isWelcomeSurpriseEnabled: boolean; isSiteRequestWhatsAppEnabled: boolean; isUndecidedPackageAllowed: boolean; isSiteChatEnabled: boolean; isOrderPaymentEnabled: boolean }>((await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken })).body);
    expect(after).toEqual({ isWelcomeSurpriseEnabled: false, isSiteRequestWhatsAppEnabled: false, isUndecidedPackageAllowed: true, isSiteChatEnabled: true, isOrderPaymentEnabled: true });
  });
});
