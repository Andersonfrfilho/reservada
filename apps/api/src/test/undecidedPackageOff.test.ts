// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants, type SiteSettings } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SLUG = environment.DEFAULT_TENANT_SLUG;
const UNDECIDED_ROW_ID = 'none';

setDefaultTimeout(30_000);

let context: TestContext;
let originalSettings: SiteSettings | undefined;
let tenantId = '';
let packageId = '';
let ownerToken = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009982' });

async function setUndecidedAllowed(isAllowed: boolean | undefined): Promise<void> {
  const { packageChoice: _previous, ...rest } = originalSettings!;
  await database.update(tenants).set({ siteSettings: isAllowed === undefined ? rest : { ...rest, packageChoice: { isUndecidedAllowed: isAllowed } } }).where(eq(tenants.id, tenantId));
}

async function reachPackageList(chat: BotChat) {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  return chat.tap('lodging', 'button');
}

function requestBody(packageIdOrNull: string | null, cpfSeed: number) {
  return {
    kind: 'lodging', packageId: packageIdOrNull, guestName: 'Maria Exemplo', guestPhone: `(00) 97777-${4000 + cpfSeed}`, guestEmail: null, guestCpf: buildValidCpf(7500 + cpfSeed),
    checkIn: '2031-05-10', checkOut: '2031-05-12', guests: 2, notes: '', acceptsPrivacy: true,
  };
}

const post = (kind: 'reservation-requests' | 'quote-requests', body: unknown, ip: string) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/${kind}`, ip, body });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  originalSettings = tenant?.siteSettings;
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'lodging', name: 'Cabana sem indecisão', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 95, isPaused: false,
  } })).id;
  ownerToken = await context.loginAsOwner();
}, 30_000);
afterAll(async () => {
  if (originalSettings) await database.update(tenants).set({ siteSettings: originalSettings }).where(eq(tenants.id, tenantId));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('"Ainda não sei" no pacote, por empresa', () => {
  test('a chave vale ligada por padrão e aparece no site público', async () => {
    await setUndecidedAllowed(undefined);
    const fallback = dataOf<{ packageChoice: { isUndecidedAllowed: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(fallback.packageChoice.isUndecidedAllowed).toBe(true);
    await setUndecidedAllowed(false);
    const off = dataOf<{ packageChoice: { isUndecidedAllowed: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(off.packageChoice.isUndecidedAllowed).toBe(false);
  });

  test('o robô oferece "Ainda não sei" quando ligado e não oferece quando desligado', async () => {
    await setUndecidedAllowed(true);
    const on = await reachPackageList(openChat());
    expect(on.flatMap((message) => optionIdsOf(message))).toContain(UNDECIDED_ROW_ID);
    await setUndecidedAllowed(false);
    const off = await reachPackageList(openChat());
    const ids = off.flatMap((message) => optionIdsOf(message));
    expect(ids).toContain(packageId);
    expect(ids).not.toContain(UNDECIDED_ROW_ID);
  });

  test('desligado, digitar "não sei" não cria pedido sem pacote: a lista volta', async () => {
    await setUndecidedAllowed(false);
    const chat = openChat();
    await reachPackageList(chat);
    const replies = await chat.text('não sei');
    expect(replies.flatMap((message) => optionIdsOf(message))).toContain(packageId);
    expect(bodiesOf(replies)).not.toContain('data');
    const afterPick = await chat.tap(packageId, 'list');
    expect(afterPick.length).toBeGreaterThan(0);
  });

  test('o pedido do site sem pacote é recusado (400) desligado e aceito ligado; com pacote passa nos dois', async () => {
    await setUndecidedAllowed(false);
    for (const [index, kind] of (['reservation-requests', 'quote-requests'] as const).entries()) {
      const refused = await post(kind, requestBody(null, index), `undecided-off-${kind}`);
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).toContain('Escolha um pacote para continuar');
      expect((await post(kind, requestBody(packageId, index + 10), `undecided-off-ok-${kind}`)).status).toBe(201);
    }
    await setUndecidedAllowed(true);
    for (const [index, kind] of (['reservation-requests', 'quote-requests'] as const).entries()) {
      expect((await post(kind, requestBody(null, index + 20), `undecided-on-${kind}`)).status).toBe(201);
    }
  });

  test('a rota de chaves lê o padrão, grava a chave e a mantém depois de salvar o formulário do Site', async () => {
    await setUndecidedAllowed(undefined);
    const read = dataOf<{ isUndecidedPackageAllowed: boolean }>((await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken })).body);
    expect(read.isUndecidedPackageAllowed).toBe(true);
    const saved = await context.request({ method: 'PUT', path: '/v1/company/switches', token: ownerToken, body: { isWelcomeSurpriseEnabled: true, isSiteRequestWhatsAppEnabled: true, isUndecidedPackageAllowed: false } });
    expect(dataOf<{ isUndecidedPackageAllowed: boolean }>(saved.body).isUndecidedPackageAllowed).toBe(false);
    const { packageChoice: _omitted, ...form } = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: form })).status).toBe(200);
    const after = dataOf<{ isUndecidedPackageAllowed: boolean }>((await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken })).body);
    expect(after.isUndecidedPackageAllowed).toBe(false);
  });
});
