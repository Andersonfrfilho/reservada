// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { eq } from 'drizzle-orm';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, reachArrivalQuestion } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let weekendChaletId = '';
let weekendTenantId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009973' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  weekendTenantId = tenant?.id ?? '';
  weekendChaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé fim de semana fixo', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 4 pessoas',
    notes: '', position: 98, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, checkInTime: '14:00', checkOutTime: '11:00', maxGuests: 4 } }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function atArrivalQuestion() {
  const chat = openChat();
  await chat.text('oi');
  await reachArrivalQuestion(chat);
  return chat;
}

describe('arrival and departure sent together', () => {
  test('two lines: both dates are confirmed and the departure question is skipped', async () => {
    const chat = await atArrivalQuestion();
    const reply = bodiesOf(await chat.text('23/12\n26/12'));
    expect(reply).toContain('Entrada na quarta-feira, 23/12/2026');
    expect(reply).toContain('Saída no sábado, 26/12/2026');
    expect(reply).toContain('3 noites, de quarta 23/12 a sábado 26/12');
    expect(reply).not.toContain('Não consegui entender');
    expect(reply).not.toContain('data de saída');
  });

  test('with the year, written months and "a" between them', async () => {
    const withYear = await atArrivalQuestion();
    expect(bodiesOf(await withYear.text('23/12/2026\n26/12/2026'))).toContain('Saída no sábado, 26/12/2026');
    const written = await atArrivalQuestion();
    expect(bodiesOf(await written.text('23 a 26 de dezembro'))).toContain('3 noites');
    const dash = await atArrivalQuestion();
    expect(bodiesOf(await dash.text('23/12 - 26/12'))).toContain('3 noites');
  });

  test('a departure that is not after the arrival is asked for explicitly', async () => {
    const chat = await atArrivalQuestion();
    const reply = bodiesOf(await chat.text('26/12\n23/12'));
    expect(reply).toContain('Entrada no sábado, 26/12/2026');
    expect(reply).toContain('A saída precisa ser depois da entrada');
    expect(reply).toContain('saída');
  });

  test('a single date keeps asking the departure', async () => {
    const chat = await atArrivalQuestion();
    const reply = bodiesOf(await chat.text('23/12'));
    expect(reply).toContain('Entrada na quarta-feira, 23/12/2026');
    expect(reply).toContain('saída');
    expect(bodiesOf(await chat.text('26/12'))).toContain('3 noites');
  });

  test('a year alone is answered kindly and does not count as a strike', async () => {
    const chat = await atArrivalQuestion();
    expect(bodiesOf(await chat.text('Não entendi'))).toContain('Não consegui entender');
    expect(bodiesOf(await chat.text('De 2026'))).toContain('Anotei o ano');
    expect(bodiesOf(await chat.text('2026'))).toContain('Anotei o ano');
    const afterYears = bodiesOf(await chat.text('23/12\n26/12'));
    expect(afterYears).toContain('3 noites');
  });

  test('with a package picked: its start day is refused, and a fixed length overrides the typed departure', async () => {
    const refused = openChat();
    await refused.text('oi');
    await refused.tap('reservation_request', 'list');
    await refused.tap('lodging');
    await refused.tap(weekendChaletId, 'list');
    expect(bodiesOf(await refused.text('10/12\n12/12'))).toContain('Esse pacote começa só em: sexta');
    const fixed = openChat();
    await fixed.text('oi');
    await fixed.tap('reservation_request', 'list');
    await fixed.tap('lodging');
    await fixed.tap(weekendChaletId, 'list');
    const accepted = bodiesOf(await fixed.text('11/12\n20/12'));
    expect(accepted).toContain('Entrada na sexta-feira, 11/12/2026');
    expect(accepted).not.toContain('20/12');
  });
  test('a weekend package offers its next free weekends: pick one, or "Outra data" to type', async () => {
    const pick = openChat();
    await pick.text('oi');
    await pick.tap('reservation_request', 'list');
    await pick.tap('lodging');
    const list = await pick.tap(weekendChaletId, 'list');
    const rows = list.at(-1)?.options ?? [];
    expect(rows.at(-1)?.title).toContain('Outra data');
    const first = rows[0];
    expect(first?.title).toMatch(/^Sex \d{2}\/\d{2} → Dom \d{2}\/\d{2}$/);
    expect(bodiesOf(await pick.tap(first?.id ?? '', 'list'))).toContain('Entrada na sexta-feira');
    const other = openChat();
    await other.text('oi');
    await other.tap('reservation_request', 'list');
    await other.tap('lodging');
    await other.tap(weekendChaletId, 'list');
    expect(bodiesOf(await other.tap('other', 'list'))).toContain('Qual a data de entrada?');
  });
  test('a typed date the package is already booked on is refused, not carried to the payment', async () => {
    const booked = await context.application.services.reservationsService.create({
      tenantId: weekendTenantId, channel: 'whatsapp',
      input: { kind: 'lodging', packageId: weekendChaletId, guestName: 'Maria Silva', guestPhone: '+5511999990001', guestEmail: null, checkIn: '2027-03-05', checkOut: '2027-03-07', guests: 2, reservedTime: null, notes: '' },
    });
    // Only confirmed reservations hold the days.
    await database.update(reservations).set({ status: 'confirmed' }).where(eq(reservations.id, booked.id));
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap(weekendChaletId, 'list');
    const replies = bodiesOf(await chat.text('05/03/2027\n07/03/2027'));
    expect(replies).toContain('Essas datas já estão reservadas neste pacote.');
  });
});
