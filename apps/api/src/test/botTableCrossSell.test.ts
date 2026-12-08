// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009960' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

beforeAll(async () => { context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO }); }, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

// Friday 11/12 to Monday 14/12: the seeded restaurant opens Monday to Friday, so only Friday and Monday are offered.
async function requestLodging(chat: BotChat): Promise<SentMessage[]> {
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
  return chat.tap('confirm');
}

describe('stay to restaurant cross-sell', () => {
  test('offers a table once, right after the lodging request, and books a restaurant reservation inside the stay', async () => {
    const chat = openChat();
    const done = await requestLodging(chat);
    expect(bodiesOf(done)).toMatch(/```RES-\w+```/);
    const offer = lastOf(done);
    expect(offer?.body).toContain('reservar mesa durante a sua estadia');
    expect(offer?.options.map((option) => option.title)).toEqual(['🍽️ Reservar mesa', 'Agora não']);

    const days = await chat.tap('table');
    expect(optionIdsOf(lastOf(days))).toEqual(['2026-12-11', '2026-12-14']);
    await chat.tap('2026-12-14', 'list');
    expect(bodiesOf(await chat.text('20:00'))).toContain('não atende');
    expect(bodiesOf(await chat.text('12'))).toContain('Quantos adultos');
    await chat.tap('2', 'list');
    const summary = await chat.tap('0', 'list');
    expect(bodiesOf(summary)).toContain('*Resumo da mesa*');
    expect(bodiesOf(summary)).toContain('segunda-feira, 14/12/2026\nHorário: 12:00');
    expect(bodiesOf(summary)).toContain('Nome: Maria');
    expect(optionIdsOf(lastOf(summary))).toEqual(['confirm', 'fix', 'cancel']);
    const confirmed = await chat.tap('confirm');
    expect(bodiesOf(confirmed)).toMatch(/```RES-\w+```/);
    const rows = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    const table = rows.find((row) => row.kind === 'restaurant');
    expect(table).toMatchObject({ checkIn: '2026-12-14', checkOut: null, guests: 2, reservedTime: '12:00', channel: 'whatsapp' });
    expect(rows.some((row) => row.kind === 'lodging')).toBe(true);
  });

  test('"Agora não" ends politely and a second lodging request in the same conversation is not offered again', async () => {
    const chat = openChat();
    const done = await requestLodging(chat);
    expect(optionIdsOf(lastOf(done))).toEqual(['table', 'no']);
    const declined = await chat.tap('no');
    expect(optionIdsOf(lastOf(declined))).toEqual(['menu', 'human', 'thanks']);
    await chat.tap('menu');
    const again = await requestLodging(chat).catch(() => []);
    expect(bodiesOf(again)).not.toContain('reservar mesa durante');
  });

  test('"Corrigir" changes the day and checks the hour again', async () => {
    const chat = openChat();
    await requestLodging(chat);
    await chat.tap('table');
    await chat.tap('2026-12-11', 'list');
    await chat.text('18:00');
    await chat.text('12:30');
    await chat.tap('2', 'list');
    await chat.tap('0', 'list');
    await chat.tap('fix');
    const changed = await chat.tap('day', 'list');
    expect(optionIdsOf(lastOf(changed))).toEqual(['2026-12-11', '2026-12-14']);
    const summary = await chat.tap('2026-12-14', 'list');
    expect(bodiesOf(summary)).toContain('segunda-feira, 14/12/2026\nHorário: 12:30');
  });
});
