// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { tenants, type SiteSettings } from '@/infra/database/schema';

import { bodiesOf, createChatOpener, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let originalSettings: SiteSettings | undefined;
let tenantId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009961' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants);
  tenantId = tenant?.id ?? '';
  originalSettings = tenant?.siteSettings;
  await database.update(tenants).set({ siteSettings: { ...originalSettings!, tableBooking: { slots: [{ label: 'Almoço', times: ['11:00', '12:00', '13:00'] }, { label: 'Jantar', times: ['19:00', '20:00'] }] } } }).where(eq(tenants.id, tenantId));
}, 30_000);
afterAll(async () => {
  if (originalSettings) await database.update(tenants).set({ siteSettings: originalSettings }).where(eq(tenants.id, tenantId));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

// Friday 11/12 to Monday 14/12: the seeded restaurant opens Monday to Friday, so only Friday and Monday are offered.
async function requestLodging(chat: BotChat): Promise<void> {
  await chat.text('oi');
  const list = await chat.tap('lodging_packages', 'list');
  await chat.tap(list.at(-1)?.options[0]?.id ?? '', 'list');
  await chat.tap('reserve');
  await chat.text('11/12');
  await chat.text('14/12');
  await chat.tap('2', 'list');
  await chat.tap('0', 'list');
  await chat.tap('profile');
  await chat.tap('skip');
  await chat.tap('skip');
  await chat.tap('no');
  await chat.tap('confirm');
}

describe('table booking with configured periods', () => {
  test('the bot lists the periods of the day and refuses a time that is not one of them', async () => {
    const chat = openChat();
    await requestLodging(chat);
    await chat.tap('table');
    const asked = bodiesOf(await chat.tap('2026-12-14', 'list'));
    expect(asked).toContain('*Almoço*: 11:00 · 12:00 · 13:00');
    expect(asked).toContain('*Jantar*: 19:00 · 20:00');
    const refused = bodiesOf(await chat.text('12:30'));
    expect(refused).toContain('não atende');
    expect(refused).toContain('*Almoço*: 11:00 · 12:00 · 13:00');
    expect(bodiesOf(await chat.text('20:00'))).toContain('Quantos adultos');
  });
});
