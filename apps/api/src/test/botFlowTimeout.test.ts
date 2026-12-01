// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { messages, sessions } from '@adatechnology/meta-whatsapp-module';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { readFlowTimeoutMinutes } from '@/modules/bot/flowTimeout/flowTimeout';

import { createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009960' });

beforeAll(async () => { context = await createTestContext(); }, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function ageConversation(params: { readonly chat: BotChat; readonly minutes: number }): Promise<void> {
  const [session] = await database.select({ id: sessions.id }).from(sessions).where(eq(sessions.whatsappNumber, params.chat.phone));
  await database.update(messages).set({ createdAt: sql`${messages.createdAt} - make_interval(mins => ${params.minutes})` }).where(eq(messages.sessionId, session?.id ?? ''));
}

async function setTimeoutMinutes(minutes: number | undefined): Promise<void> {
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants);
  await database.update(tenants).set({ siteSettings: { ...tenant?.siteSettings, flowTimeoutMinutes: minutes } as typeof tenants.$inferInsert.siteSettings }).where(eq(tenants.id, tenant?.id ?? ''));
}

async function openLodgingQuestion(chat: BotChat): Promise<string[]> {
  const greeting = await chat.text('oi');
  await chat.tap('lodging_packages', 'list');
  return optionIdsOf(greeting.at(-1));
}

describe('a conversation stopped in the middle of a flow', () => {
  test('after the timeout the next message starts the robot over', async () => {
    await setTimeoutMinutes(undefined);
    const chat = openChat();
    const menuIds = await openLodgingQuestion(chat);
    await ageConversation({ chat, minutes: 61 });
    const reply = await chat.text('11/12');
    expect(optionIdsOf(reply.at(-1))).toEqual(menuIds);
  });

  test('inside the timeout the flow goes on where it stopped', async () => {
    const chat = openChat();
    const menuIds = await openLodgingQuestion(chat);
    await ageConversation({ chat, minutes: 30 });
    const reply = await chat.text('11/12');
    expect(optionIdsOf(reply.at(-1))).not.toEqual(menuIds);
  });

  test('0 minutes never expires, and the setting is read with the hour as default', async () => {
    await setTimeoutMinutes(0);
    const chat = openChat();
    const menuIds = await openLodgingQuestion(chat);
    await ageConversation({ chat, minutes: 600 });
    const reply = await chat.text('11/12');
    expect(optionIdsOf(reply.at(-1))).not.toEqual(menuIds);
    await setTimeoutMinutes(undefined);
    expect(readFlowTimeoutMinutes(undefined)).toBe(60);
    expect(readFlowTimeoutMinutes(15)).toBe(15);
    expect(readFlowTimeoutMinutes(-3)).toBe(60);
  });
});
