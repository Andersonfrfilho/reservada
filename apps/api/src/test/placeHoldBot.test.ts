// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { connectFakeStripe, FAKE_STRIPE_PIX_DATA, startFakeStripe } from './fakeStripe';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

const fakeStripe = startFakeStripe();
let context: TestContext;
let ownerToken = '';
let packageId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009952' });

const linkTo = (code: string | undefined): string => context.sent.filter((message) => message.link?.url.includes(`reserva=${code ?? '-'}`)).at(-1)?.link?.url ?? '';

async function reserveThroughTheBot(paymentChoice?: string, dates: readonly [string, string] = ['11/12', '12/12']): Promise<string> {
  const chat = openChat();
  await chat.text('oi');
  await chat.tap('lodging_packages', 'list');
  await chat.tap(packageId, 'list');
  await chat.tap('reserve');
  await chat.text(dates[0]);
  await chat.text(dates[1]);
  await chat.tap('2', 'list');
  await chat.tap('0', 'list');
  await chat.tap('casal', 'list');
  await chat.tap('profile');
  await chat.tap('skip');
  await chat.tap('skip');
  await chat.tap('no');
  const afterConfirm = bodiesOf(await chat.tap('confirm'));
  return paymentChoice ? `${afterConfirm}\n${bodiesOf(await chat.tap(paymentChoice))}` : afterConfirm;
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO, paymentProviderFetch: fakeStripe.fetch });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé do robô com sinal', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 4 pessoas',
    notes: '', position: 98, isPaused: false,
    details: parsePackageDetails({
      booking: { startWeekdays: [5], nights: 2, checkInTime: '14:00', checkOutTime: '11:00', maxGuests: 4 },
      pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }] },
    }),
  } })).id;
}, 30_000);
afterAll(async () => { fakeStripe.stop(); await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('bot channel', () => {
  test('without paid reservation the robot records the usual pending request', async () => {
    const answer = await reserveThroughTheBot();
    expect(answer).toContain('Seu pedido de reserva foi anotado');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row).toMatchObject({ status: 'pending', channel: 'whatsapp', holdExpiresAt: null, paymentTotalCents: null });
    await database.delete(reservations).where(eq(reservations.packageId, packageId));
  });

  test('with it on, the same step holds the dates: deadline of the WhatsApp channel, quoted terms, one timer', async () => {
    const enabled = await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true } });
    expect(enabled.status).toBe(200);
    const answer = await reserveThroughTheBot();
    expect(answer).toContain('as datas ficam reservadas para você até 07/12 12:00');
    // The product default charges the whole total: no deposit line.
    expect(answer).toContain('Valor total: *R$ 2.100,00*');
    expect(answer).not.toContain('Sinal');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row).toMatchObject({ status: 'awaiting_payment', channel: 'whatsapp', paymentTotalCents: 210_000, depositCents: 210_000, balanceCents: 0, paymentMethod: 'pix' });
    expect(row?.holdExpiresAt?.toISOString()).toBe('2026-12-07T15:00:00.000Z');
    const jobs = await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: row?.id ?? '' });
    expect(jobs.map((job) => [job.kind, job.status])).toEqual([['expire_hold', 'pending']]);
  });

  test('with the Stripe account connected, the robot hands the Pix code alone to copy; inside the cancellation deadline it also asks for the deposit term', async () => {
    await database.delete(reservations).where(eq(reservations.packageId, packageId));
    await connectFakeStripe({ request: context.request, ownerToken });
    const rules = { isPrepaidBookingEnabled: true, paymentPlan: 'deposit', securityDeposit: { mode: 'required', defaultAmountCents: 50_000, cancellationDeadlineDays: 7, guestRules: '' } };
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: rules })).status).toBe(200);
    const answer = await reserveThroughTheBot('pix');
    expect(answer).toContain('Como prefere pagar?');
    expect(answer).toContain('Para pagar por Pix, copie o código da próxima mensagem');
    expect(answer).toContain(FAKE_STRIPE_PIX_DATA);
    expect(answer).toContain('caução de R$ 500,00');
    expect(answer).not.toContain('{{');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row?.securityDepositCents).toBe(50_000);
  });

  test('the guest who picks the credit card gets a button to pay in the Stripe form of their guest area, and no Pix code', async () => {
    await database.delete(reservations).where(eq(reservations.packageId, packageId));
    fakeStripe.clear();
    const answer = await reserveThroughTheBot('card');
    expect(answer).toContain('Pague com cartão pelo link seguro');
    expect(answer).not.toContain(FAKE_STRIPE_PIX_DATA);
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row?.paymentMethod).toBe('card');
    // The button opens the guest area already on this reservation (login as its owner is what lets the guest pay; nothing of the card goes through the chat).
    expect(linkTo(row?.code)).toContain(`reserva=${row?.code}`);
    expect(fakeStripe.countOf('POST', '/v1/payment_intents')).toBeGreaterThan(0);
  });

  test('the guest who picks the boleto gets a button to the guest area, where CPF and address are asked, and no Pix code', async () => {
    await database.delete(reservations).where(eq(reservations.packageId, packageId));
    fakeStripe.clear();
    const rules = { isPrepaidBookingEnabled: true, paymentPlan: 'full', boletoMinDaysBeforeCheckIn: 0, securityDeposit: { mode: 'none', defaultAmountCents: 0, cancellationDeadlineDays: 7, guestRules: '' } };
    expect((await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: rules })).status).toBe(200);
    const answer = await reserveThroughTheBot('boleto', ['18/12', '19/12']);
    expect(answer).toContain('Para pagar por boleto, abra sua área do hóspede');
    expect(answer).not.toContain(FAKE_STRIPE_PIX_DATA);
    expect(answer).not.toContain('{{');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row?.paymentMethod).toBe('boleto');
    expect(linkTo(row?.code)).toContain(`reserva=${row?.code}`);
  });
});
