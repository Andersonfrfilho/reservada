// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, reservations } from '@/infra/database/schema';
import { MAIL_TEMPLATE_KEY } from '@/modules/mail/mail.constant';

import { buildValidCpf } from './cpfFixture';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';
import { listOutbox, settleMail, waitForMail } from './mailSupport';

// Someone who knows another person's phone and CPF books with them and their own e-mail, then tries to take the account over.
const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

const cookieOf = (response: { headers: Headers }): string => (response.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
const tokenOf = (html: string): string => /token=([A-Za-z0-9_-]+)/.exec(html)?.[1] ?? '';

function nextVictim(): { phone: string; cpf: string; email: string; attackerEmail: string; ip: string } {
  counter += 1;
  return {
    phone: `(00) 97777-${String(3000 + counter)}`, cpf: buildValidCpf(7000 + counter), email: `dona-${counter}@exemplo.test`, attackerEmail: `golpe-${counter}@exemplo.test`, ip: `takeover-${counter}`,
  };
}

async function book(params: { readonly phone: string; readonly cpf: string; readonly email: string; readonly ip: string; readonly checkIn: string; readonly checkOut: string }): Promise<{ readonly id: string; readonly tenantId: string; readonly code: string }> {
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: params.ip,
    body: { kind: 'lodging', guestName: 'Hóspede Fictício', guestPhone: params.phone, guestCpf: params.cpf, guestEmail: params.email, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, notes: '', acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  const [row] = await database.select({ id: reservations.id, tenantId: reservations.tenantId, code: reservations.code }).from(reservations)
    .where(eq(reservations.guestEmail, params.email)).orderBy(reservations.createdAt);
  if (!row) throw new Error('reservation not stored');
  return row;
}

const accountOf = async (phoneDigits: string) => (await database.select().from(guestAccounts)).find((row) => row.phone.replace(/\D/g, '').endsWith(phoneDigits.slice(-8)));

describe('a booking with someone else\'s phone and CPF never opens their account', () => {
  test('the confirmation mailed to the booker\'s own e-mail carries no "create your password" link, and the account keeps its e-mail', async () => {
    const victim = nextVictim();
    await book({ ...victim, checkIn: '2032-02-10', checkOut: '2032-02-12' });
    const attack = await book({ ...victim, email: victim.attackerEmail, ip: `${victim.ip}-x`, checkIn: '2032-03-10', checkOut: '2032-03-12' });
    await context.application.services.mailService.sendGuestReservationMailOrThrow({
      tenantId: attack.tenantId, reservationId: attack.id, templateKey: MAIL_TEMPLATE_KEY.GUEST_RESERVATION_CONFIRMED, dedupeSuffix: 'takeover-confirmed', buttons: 'location',
    });
    const mailed = await waitForMail((mail) => mail.toAddress === victim.attackerEmail && mail.subject.includes(`Reserva ${attack.code} confirmada`));
    expect(mailed.html).not.toContain('Criar minha senha');
    expect(mailed.html).not.toContain('redefinir-senha');
    const account = await accountOf(victim.phone.replace(/\D/g, ''));
    expect(account?.email).toBe(victim.email);
    expect(account?.passwordHash).toBeNull();
  });

  test('"create the password" with phone + CPF of an account that has an e-mail opens nothing: the link goes to the owner\'s e-mail', async () => {
    const victim = nextVictim();
    await book({ ...victim, checkIn: '2032-04-10', checkOut: '2032-04-12' });
    const attempt = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/guests/password-setup`, ip: `${victim.ip}-x`,
      body: { phone: victim.phone, cpf: victim.cpf, password: GUEST_TEST_PASSWORD, email: victim.attackerEmail },
    });
    expect(attempt.status).toBe(409);
    expect((attempt.body['error'] as { code: string }).code).toBe('GUEST_PASSWORD_LINK_SENT');
    expect(cookieOf(attempt)).toBe('');
    const ownerMail = await waitForMail((mail) => mail.toAddress === victim.email && mail.html.includes('Criar minha senha'));
    expect(tokenOf(ownerMail.html)).not.toBe('');
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.toAddress === victim.attackerEmail)).toHaveLength(0);
    const account = await accountOf(victim.phone.replace(/\D/g, ''));
    expect(account?.email).toBe(victim.email);
    expect(account?.passwordHash).toBeNull();
    const asAttacker = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${victim.ip}-y`, body: { identifier: victim.attackerEmail, password: GUEST_TEST_PASSWORD } });
    expect(asAttacker.status).toBe(401);
  });

  test('signing up with that phone + CPF and another e-mail neither sets the password nor swaps the e-mail', async () => {
    const victim = nextVictim();
    await book({ ...victim, checkIn: '2032-05-10', checkOut: '2032-05-12' });
    const attempt = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: `${victim.ip}-x`,
      body: { name: 'Outra Pessoa', phone: victim.phone, cpf: victim.cpf, email: victim.attackerEmail, password: GUEST_TEST_PASSWORD, acceptsPrivacy: true },
    });
    expect(attempt.status).toBe(409);
    expect(cookieOf(attempt)).toBe('');
    const account = await accountOf(victim.phone.replace(/\D/g, ''));
    expect(account?.email).toBe(victim.email);
    expect(account?.passwordHash).toBeNull();
  });
});

describe('the buttons of guest e-mails lead an account with no password to create it', () => {
  test('the request receipt brings "Criar minha senha" while the account has none; once it has a password, the plain way in', async () => {
    const victim = nextVictim();
    const first = await book({ ...victim, checkIn: '2032-06-10', checkOut: '2032-06-12' });
    const receipt = await waitForMail((mail) => mail.toAddress === victim.email && mail.subject.includes(first.code) && mail.html.includes('Criar minha senha'));
    expect(receipt.html).toMatch(/redefinir-senha\?token=[A-Za-z0-9_-]+&amp;acao=criar/);
    expect(receipt.html).not.toContain(encodeURIComponent(victim.email));
    const created = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/password-reset/confirm`, ip: victim.ip, body: { token: tokenOf(receipt.html), password: GUEST_TEST_PASSWORD } });
    expect(created.status).toBe(204);
    const login = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: victim.ip, body: { identifier: victim.email, password: GUEST_TEST_PASSWORD } });
    expect(login.status).toBe(200);
    const second = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: victim.ip, headers: { cookie: cookieOf(login) },
      body: { kind: 'lodging', guestName: 'Hóspede Fictício', guestPhone: victim.phone, guestCpf: victim.cpf, guestEmail: victim.email, checkIn: '2032-07-10', checkOut: '2032-07-12', guests: 2, notes: '', acceptsPrivacy: true },
    });
    expect(second.status).toBe(201);
    const code = dataOf<{ code: string }>(second.body).code;
    const later = await waitForMail((mail) => mail.toAddress === victim.email && mail.subject.includes(code));
    expect(later.html).not.toContain('Criar minha senha');
  });
});
