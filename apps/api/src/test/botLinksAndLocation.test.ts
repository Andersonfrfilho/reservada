// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let tenantId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009940' });

async function setLocation(location: { latitude: number; longitude: number; routeUrl: string } | undefined): Promise<void> {
  const [tenant] = await database.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, tenantId));
  const { location: _previous, ...rest } = tenant?.siteSettings ?? ({} as NonNullable<typeof tenant>['siteSettings']);
  await database.update(tenants).set({ siteSettings: { ...rest, ...(location ? { location } : {}) } }).where(eq(tenants.id, tenantId));
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('link buttons and native location', () => {
  test('"Ver no site" is a button and the tenant location follows as a native location message', async () => {
    await setLocation({ latitude: -23.55, longitude: -46.63, routeUrl: 'https://www.google.com/maps/dir/?api=1&destination=-23.55,-46.63' });
    const chat = openChat();
    await chat.text('oi');
    const replies = await chat.tap('site_link', 'list');
    const link = replies.find((message) => message.kind === 'cta_url');
    expect(link?.link?.displayText).toBe('Ver no site');
    expect(link?.link?.url).toMatch(/\/produtos$/);
    const place = replies.find((message) => message.kind === 'location');
    expect(place?.location).toMatchObject({ latitude: -23.55, longitude: -46.63 });
    expect(place?.location?.name).toBeTruthy();
    expect(replies.indexOf(place!)).toBeGreaterThan(replies.indexOf(link!));
  });

  test('without a location configured no location message is sent', async () => {
    await setLocation(undefined);
    const chat = openChat();
    await chat.text('oi');
    const replies = await chat.tap('site_link', 'list');
    expect(replies.some((message) => message.kind === 'location')).toBe(false);
    expect(replies.some((message) => message.kind === 'cta_url')).toBe(true);
  });

  test('a package detail links to that package\'s own page and shows the location', async () => {
    await setLocation({ latitude: -23.55, longitude: -46.63, routeUrl: 'https://www.google.com/maps/dir/?api=1&destination=-23.55,-46.63' });
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    await chat.text('12/12');
    await chat.text('14/12');
    await chat.tap('2', 'list');
    const list = await chat.tap('0', 'list');
    const packageId = list.at(-1)?.options[0]?.id ?? '';
    const details = await chat.tap(packageId, 'list');
    expect(details.find((message) => message.kind === 'cta_url')?.link?.url).toContain(`/detalhe?id=${packageId}`);
    expect(details.some((message) => message.kind === 'location')).toBe(true);
    expect(bodiesOf(details)).not.toContain('http');
  });

  test('the "onde fica" FAQ answer is followed by the native location, other answers are not', async () => {
    await setLocation({ latitude: -23.55, longitude: -46.63, routeUrl: 'https://www.google.com/maps/dir/?api=1&destination=-23.55,-46.63' });
    const chat = openChat();
    await chat.text('oi');
    expect((await chat.text('onde fica?')).some((message) => message.kind === 'location')).toBe(true);
    expect((await chat.text('tem estacionamento?')).some((message) => message.kind === 'location')).toBe(false);
  });
});
