// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { StayRulesService } from '@/modules/stayRules/stayRules.service';
import { STAY_RULE_KIND } from '@/modules/stayRules/stayRule.schema';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

// Friday 10 a.m. in São Paulo, before the season (dates typed as DD/MM land in 2041).
const NOW = new Date('2040-12-20T13:00:00Z');
const NOTICE = 'Excepcionalmente de janeiro a fevereiro você pode chegar na quarta, quinta ou sexta e ficar até domingo, mínimo de 2 diárias.';

setDefaultTimeout(30_000);

let context: TestContext;
let chaletId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009971' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const tenantId = tenant?.id ?? '';
  const packagesService = new PackagesService(createReservadaCatalogModule(database));
  chaletId = (await packagesService.create({ tenantId, input: {
    category: 'lodging', name: 'Chalé de verão', priceCents: 210_000, priceNote: 'fim de semana', includes: '', capacity: 'até 4 pessoas', notes: '', position: 96, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, checkInTime: '10:00', checkOutTime: '18:00', maxGuests: 4 } }),
  } })).id;
  await new StayRulesService(database, packagesService).save({ tenantId, actorId: undefined, ip: undefined, rule: { kind: STAY_RULE_KIND.SEASON, body: {
    name: 'Temporada de verão', startsOn: '2041-01-01', endsOn: '2041-02-28', packageIds: [], startWeekdays: [3, 4, 5], endWeekday: 0, nights: null, minNights: 2,
    pricing: null, notice: NOTICE, campaignLine: '', isActive: true,
  } } });
}, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function listFor(params: { readonly checkIn: string; readonly checkOut: string }): Promise<{ readonly confirmation: string; readonly options: string[] }> {
  const chat = openChat();
  await chat.text('oi');
  await chat.tap('lodging_packages', 'list');
  const confirmation = bodiesOf(await chat.text(params.checkIn));
  await chat.text(params.checkOut);
  await chat.tap('2', 'list');
  return { confirmation, options: optionIdsOf(lastOf(await chat.tap('0', 'list'))) };
}

describe('the season in the bot', () => {
  test('a Wednesday arrival in the season is offered, with the season notice right on the date', async () => {
    const inSeason = await listFor({ checkIn: '02/01', checkOut: '04/01' });
    expect(inSeason.confirmation).toContain(NOTICE);
    expect(inSeason.options).toContain(chaletId);
  });

  test('outside the season the Wednesday arrival is not offered and no notice is sent', async () => {
    const outside = await listFor({ checkIn: '06/03', checkOut: '08/03' });
    expect(outside.confirmation).not.toContain(NOTICE);
    expect(outside.options).not.toContain(chaletId);
  });

  test('with the package picked, an arrival outside the season days is refused with the reason and the notice', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    await chat.tap(chaletId, 'list');
    const refused = bodiesOf(await chat.text('05/01'));
    expect(refused).toContain('Em Temporada de verão, a entrada do pacote Chalé de verão é só em: quarta a sexta');
    expect(refused).toContain(NOTICE);
    const outside = bodiesOf(await chat.text('06/03'));
    expect(outside).toContain('Esse pacote começa só em: sexta');
  });

  test('reserving from the card on a Wednesday records the stay through Sunday', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    await chat.text('09/01');
    await chat.text('10/01');
    await chat.tap('2', 'list');
    await chat.tap('0', 'list');
    await chat.tap(chaletId, 'list');
    await chat.tap('reserve');
    await chat.tap('profile');
    await chat.tap('skip');
    await chat.tap('skip');
    const summary = bodiesOf(await chat.tap('no'));
    expect(summary).toContain('Saída: domingo, 13/01/2041');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, chaletId));
    expect(row).toMatchObject({ checkIn: '2041-01-09', checkOut: '2041-01-13' });
  });
});
