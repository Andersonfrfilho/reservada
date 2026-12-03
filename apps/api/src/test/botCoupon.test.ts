// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { desc } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { COUPONS_BASE_PATH, DEFAULT_LEAD_TAG, LEAD_CONSENT_TEXT } from '@/modules/campaigns/campaign.constant';
import { toModuleWindow } from '@/modules/campaigns/campaignWindow';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const CAMPAIGNS_PATH = `${COUPONS_BASE_PATH}/campaigns`;

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let chaletId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009973' });

function campaignBody(overrides: { isAutomatic?: boolean } = {}) {
  const isAutomatic = overrides.isAutomatic === true;
  return {
    name: 'Inauguração', title: 'Inauguração', text: 'Desconto', terms: '', isActive: true, isAutomatic,
    ...toModuleWindow({ validFrom: '2026-12-01', validTo: '2026-12-31', timezone: 'America/Sao_Paulo' }), usageLimitTotal: null,
    discount: { kind: 'percent', value: 20, maxDiscountCents: null, minSubtotalCents: null }, fixedCode: 'INAUGURA20', leadTag: DEFAULT_LEAD_TAG,
    leadCapture: { enabled: !isAutomatic, fields: { name: 'optional', phone: 'required', email: 'required' }, consentText: LEAD_CONSENT_TEXT },
  };
}

async function saveCampaign(overrides: { isAutomatic?: boolean } = {}): Promise<void> {
  const listed = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: CAMPAIGNS_PATH, token: ownerToken })).body)[0];
  const response = await context.request({ method: listed ? 'PATCH' : 'POST', path: listed ? `${CAMPAIGNS_PATH}/${listed.id}` : CAMPAIGNS_PATH, token: ownerToken, body: campaignBody(overrides) });
  expect(response.status).toBeLessThan(300);
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  chaletId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé com cupom', priceCents: null, priceNote: '', includes: '', capacity: 'até 4 pessoas', notes: '', position: 94, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, maxGuests: 4 }, pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] } }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

async function reachCouponStep(chat: ReturnType<typeof openChat>) {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  await chat.tap('lodging', 'button');
  await chat.tap(chaletId, 'list');
  await chat.text('11/12');
  await chat.text('2');
  await chat.tap('0', 'list');
  await chat.tap('profile', 'button');
  await chat.tap('skip', 'button');
  await chat.tap('skip', 'button');
  return chat.tap('no', 'list');
}

describe('coupon in the bot reservation', () => {
  test('an open campaign that asks for a coupon: "Sim" asks the code and the summary shows the discounted value', async () => {
    await saveCampaign();
    const chat = openChat();
    const asked = await reachCouponStep(chat);
    expect(bodiesOf(asked)).toContain('Tem um cupom de desconto?');
    expect(optionIdsOf(asked.at(-1))).toEqual(['yes', 'no']);
    expect(bodiesOf(await chat.tap('yes', 'button'))).toContain('Qual é o código do seu cupom?');
    const summary = bodiesOf(await chat.text('inaugura20'));
    expect(summary).toContain('Desconto de 20%: -R$ 400,00');
    expect(summary).toContain('Valor com desconto: R$ 1.600,00');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ couponCode: 'INAUGURA20', couponDiscountPercent: 20, discountedPriceCents: 160_000 });
  });

  test('"Não" goes to the summary without a discount; a wrong code can be retyped or dropped', async () => {
    const declined = openChat();
    await reachCouponStep(declined);
    const summary = bodiesOf(await declined.tap('no', 'button'));
    expect(summary).not.toContain('Desconto de');
    expect(summary).toContain('R$ 2.000,00');
    const wrong = openChat();
    await reachCouponStep(wrong);
    await wrong.tap('yes', 'button');
    const invalid = await wrong.text('NAOEXISTE');
    expect(bodiesOf(invalid)).toContain('Não consegui validar esse cupom');
    expect(optionIdsOf(invalid.at(-1))).toEqual(['again', 'no']);
    expect(bodiesOf(await wrong.tap('no', 'button'))).not.toContain('Desconto de');
  });

  test('an automatic campaign shows the discounted value with no question', async () => {
    await saveCampaign({ isAutomatic: true });
    const chat = openChat();
    const summary = bodiesOf(await reachCouponStep(chat));
    expect(summary).not.toContain('Tem um cupom');
    expect(summary).toContain('Oferta Inauguração: -R$ 400,00');
    expect(summary).toContain('Valor com desconto: R$ 1.600,00');
    await chat.tap('confirm', 'button');
    const [row] = await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1);
    expect(row).toMatchObject({ discountedPriceCents: 160_000, couponDiscountPercent: 20 });
  });
});
