// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let ownerToken = '';

const siteForm = async () => dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: ownerToken })).body);

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); });

describe('salvar o formulário do Site', () => {
  test('muda só o que o formulário envia e mantém as chaves de outras telas', async () => {
    const { id: tenantId } = await context.application.services.tenantsService.findBySlug(SLUG);
    const put = (path: string, body: unknown) => context.request({ method: 'PUT', path, token: ownerToken, body });
    expect((await put('/v1/company/guest-activation', { mode: 'required' })).status).toBe(200);
    expect((await put('/v1/birthday-suggestions', { suggestions: { aries: 'Texto de teste para áries' } })).status).toBe(200);
    expect((await put('/v1/company/switches', { isWelcomeSurpriseEnabled: false, isSiteRequestWhatsAppEnabled: false, isUndecidedPackageAllowed: false })).status).toBe(200);
    await context.application.services.tenantsService.mutateSiteSettings({ tenantId, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, phoneVerificationMethod: 'sms' }) });

    const form = await siteForm();
    const saved = await put('/v1/settings/site', { ...form, tagline: 'Nova frase do site', cityLabel: '' });
    expect(saved.status).toBe(200);

    const after = await siteForm();
    expect(after['tagline']).toBe('Nova frase do site');
    expect(after['cityLabel']).toBe('');
    expect(after['guestActivation']).toBe('required');
    expect(after['phoneVerificationMethod']).toBe('sms');
    expect((after['birthdaySuggestions'] as Record<string, string>)['aries']).toBe('Texto de teste para áries');
    expect(after['welcomeSurprise']).toEqual({ isEnabled: false });
    expect(after['guestNotifications']).toEqual({ isSiteRequestWhatsAppEnabled: false });
    expect(after['packageChoice']).toEqual({ isUndecidedAllowed: false });
  });

  test('uma chave com valor padrão que o formulário não envia mantém o valor guardado', async () => {
    const form = await siteForm();
    const { tagline: _omitted, ...withoutTagline } = form;
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: ownerToken, body: withoutTagline })).status).toBe(200);
    expect((await siteForm())['tagline']).toBe('Nova frase do site');
  });
});
