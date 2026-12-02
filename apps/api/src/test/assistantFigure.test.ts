// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';

import { buildPng } from './imageFixtures';
import { clearCompanyMedia, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const FIGURE = buildPng({ width: 8, height: 12 });

type PublicSite = { brand: { assistantFigureUrl: string | null }; assistant: { name: string; isFabPeekEnabled: boolean } };
type StickerView = { assistantName: string; assistantFigureUrl: string | null; isFabPeekEnabled: boolean };

let context: TestContext;
let ownerToken: string;

async function publicSite(): Promise<PublicSite> {
  return dataOf<PublicSite>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
}

async function uploadFigure(): Promise<Response | undefined> {
  const form = new FormData();
  form.append('file', new Blob([Buffer.from(FIGURE)], { type: 'image/png' }), 'figure.png');
  return context.application.router.handle(new Request('http://localhost/v1/settings/brand/assistantFigure', {
    method: 'POST', body: form, headers: { authorization: `Bearer ${ownerToken}` },
  }), 'ip');
}

async function savePeek(params: { readonly isFabPeekEnabled?: boolean; readonly assistantName?: string }): Promise<StickerView> {
  const response = await context.request({ method: 'PUT', path: '/v1/bot/welcome-sticker', token: ownerToken, body: { isEnabled: false, sendMode: 'first_contact', ...params } });
  expect(response.status).toBe(200);
  return dataOf<StickerView>(response.body);
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  await clearCompanyMedia({ context, token: ownerToken });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('figura do assistente no botão do WhatsApp', () => {
  test('sem figura o site público não traz URL e o espiar vale ligado', async () => {
    const site = await publicSite();
    expect(site.brand.assistantFigureUrl).toBeNull();
    expect(site.assistant.isFabPeekEnabled).toBe(true);
  });

  test('a figura enviada aparece no site público e é servida com o tipo detectado', async () => {
    const response = await uploadFigure();
    expect(response?.status).toBe(200);
    const site = await publicSite();
    expect(site.brand.assistantFigureUrl).toStartWith(`/v1/public/${SLUG}/media/`);
    const served = await context.application.router.handle(new Request(`http://localhost${site.brand.assistantFigureUrl}`), 'ip');
    expect(served?.headers.get('content-type')).toBe('image/png');
  });

  test('desligar o espiar guarda a escolha sem apagar o nome do assistente, e ligar de novo volta ao padrão', async () => {
    await savePeek({ assistantName: 'Fulana' });
    const off = await savePeek({ isFabPeekEnabled: false });
    expect(off).toMatchObject({ assistantName: 'Fulana', isFabPeekEnabled: false });
    expect(off.assistantFigureUrl).not.toBeNull();
    expect(await publicSite()).toMatchObject({ assistant: { name: 'Fulana', isFabPeekEnabled: false } });
    const renamed = await savePeek({ assistantName: 'Beltrana' });
    expect(renamed).toMatchObject({ assistantName: 'Beltrana', isFabPeekEnabled: false });
    expect((await savePeek({ isFabPeekEnabled: true })).isFabPeekEnabled).toBe(true);
  });

  test('remover a figura tira a URL do site público', async () => {
    const response = await context.request({ method: 'DELETE', path: '/v1/settings/brand/assistantFigure', token: ownerToken });
    expect(response.status).toBe(200);
    expect((await publicSite()).brand.assistantFigureUrl).toBeNull();
  });
});
