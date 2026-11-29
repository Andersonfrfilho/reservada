// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { SITE_LOCALE_CURRENCIES } from '@/shared/i18n/siteCurrencies';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
type RatesBody = { base: string; rates: Record<string, { rate: number; date: string; source: string }> };

async function clearRates(): Promise<void> {
  await database.execute(sql`DELETE FROM "exchange_rates"."rates"`);
}

describe('exchange rates, feature off', () => {
  let context: TestContext;
  beforeAll(async () => { context = await createTestContext({ environmentOverride: { EXCHANGE_RATES_PROVIDER: 'none' } }); }, HOOK_TIMEOUT_MILLISECONDS);
  afterAll(async () => { await context.stop(); });

  test('answers with no rates, so the site shows no conversion', async () => {
    const response = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/exchange-rates` });
    expect(response.status).toBe(200);
    expect(dataOf<RatesBody>(response.body)).toEqual({ base: 'BRL', rates: {} });
    expect(context.application.services.exchangeRatesJob).toBeUndefined();
  });

  test('an unknown company is a 404', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/public/nao-existe-fx/exchange-rates' })).status).toBe(404);
  });
});

describe('exchange rates with the fake provider', () => {
  let context: TestContext;
  beforeAll(async () => {
    context = await createTestContext({ environmentOverride: { EXCHANGE_RATES_PROVIDER: 'fake' } });
    await clearRates();
  }, HOOK_TIMEOUT_MILLISECONDS);
  afterAll(async () => {
    await clearRates();
    await context.stop();
  });

  test('nothing before the first refresh, then the currency of each language, cached for an hour', async () => {
    const path = `/v1/public/${SLUG}/exchange-rates`;
    expect(dataOf<RatesBody>((await context.request({ method: 'GET', path })).body).rates).toEqual({});
    await context.application.services.exchangeRatesJob?.runOnce();
    const response = await context.request({ method: 'GET', path });
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
    const data = dataOf<RatesBody>(response.body);
    expect(Object.keys(data.rates).sort()).toEqual(Object.values(SITE_LOCALE_CURRENCIES).sort());
    expect(data.rates['USD']).toMatchObject({ rate: 5.32, source: 'fake' });
  });
});

describe('locale currencies', () => {
  test('Portuguese has no extra currency and the others have one', () => {
    expect(SITE_LOCALE_CURRENCIES).toEqual({ en: 'USD', es: 'EUR', 'zh-CN': 'CNY' });
  });
});
