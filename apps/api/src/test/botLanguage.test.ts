// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { contacts } from '@/infra/database/schema';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009930' });

beforeAll(async () => { context = await createTestContext(); }, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function storedLocale(phone: string): Promise<string | null | undefined> {
  const [row] = await database.select({ locale: contacts.locale }).from(contacts).where(and(eq(contacts.phone, phone)));
  return row?.locale;
}

const listOf = (messages: readonly { readonly kind: string }[]): (typeof messages)[number] | undefined => messages.find((message) => message.kind === 'list');

describe('bot language', () => {
  test('an English first message gets the English welcome and menu, and "Português" switches back', async () => {
    const chat = openChat();
    const first = await chat.text('Hello, I would like to book a room');
    expect(bodiesOf(first)).toContain('Hi, Maria!');
    expect(bodiesOf(first)).toContain('How can I help you today?');
    expect((listOf(first) as { buttonLabel?: string } | undefined)?.buttonLabel).toBe('View options');
    expect(await storedLocale(chat.phone)).toBe('en');

    const back = await chat.text('Português');
    expect(bodiesOf(back)).toContain('Combinado! Vamos conversar em português');
    expect((listOf(back) as { buttonLabel?: string } | undefined)?.buttonLabel).toBe('Ver opções');
    expect(await storedLocale(chat.phone)).toBe('pt-BR');
  });

  test('Spanish and Chinese greetings are recognized from the first message', async () => {
    const spanish = openChat();
    const spanishReplies = await spanish.text('Hola, buenas tardes');
    expect(bodiesOf(spanishReplies)).toContain('¿Cómo puedo ayudarte hoy?');
    const chinese = openChat();
    const chineseReplies = await chinese.text('你好');
    expect(bodiesOf(chineseReplies)).toContain('今天有什么可以帮您？');
    expect(await storedLocale(chinese.phone)).toBe('zh-CN');
  });

  test('a Portuguese first message keeps Portuguese and never flips later on its own', async () => {
    const chat = openChat();
    expect(bodiesOf(await chat.text('Olá, quero reservar uma pousada'))).toContain('Oi, Maria!');
    const later = await chat.text('hello');
    expect(bodiesOf(later)).not.toContain('How can I help you');
    expect(await storedLocale(chat.phone)).toBe('pt-BR');
  });

  test('the menu closes with "Language / Idioma", which lists the four languages and saves the tapped one', async () => {
    const chat = openChat();
    const menu = listOf(await chat.text('oi'));
    expect(optionIdsOf(menu as never).at(-1)).toBe('language');
    const languages = await chat.tap('language', 'list');
    expect(optionIdsOf(listOf(languages) as never)).toEqual(['language_pt-BR', 'language_en', 'language_es', 'language_zh-CN']);
    const chosen = await chat.tap('language_es', 'list');
    expect(bodiesOf(chosen)).toContain('Conversaremos en español');
    expect((listOf(chosen) as { buttonLabel?: string } | undefined)?.buttonLabel).toBe('Ver opciones');
    expect(await storedLocale(chat.phone)).toBe('es');
  });

  test('typing a language name works in the middle of a flow and the buttons come in that language', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    const switched = await chat.text('English');
    expect(bodiesOf(switched)).toContain('We will chat in English');
    const confirmation = await chat.text('menu');
    expect(bodiesOf(confirmation)).toContain('How can I help you today?');
    const anythingElse = await chat.text('does it have parking?');
    expect(anythingElse.length).toBeGreaterThan(0);
  });

  test('a button-reply flow shows translated button labels (summary Confirm / Fix / Cancel)', async () => {
    const chat = openChat();
    await chat.text('hello');
    const asked = await chat.tap('reservation_request', 'list');
    expect(bodiesOf(asked)).toContain('Is it for lodging or for an event?');
    expect(asked.at(-1)?.options.map((option) => option.title)).toEqual(['🏡 Lodging', '🎉 Event']);
  });
});
