// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { templates } from '@adatechnology/notification-module';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { guestAccounts, reservations, tenants, visitRequests } from '@/infra/database/schema';
import { MAIL_CHANNEL } from '@/modules/mail/mail.constant';
import { describeReservationDates } from '@/modules/mail/mail.service';
import { describeDuration } from '@/modules/mail/mailText';

import { buildValidCpf } from './cpfFixture';
import { markedSubject, waitForMail } from './mailSupport';
import { GUEST_TEST_PASSWORD, createTestContext, dataOf, guestSignUpBody, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function nextGuest() {
  counter += 1;
  return { guestName: 'Maria Souza', guestPhone: `0099955${String(2000 + counter)}`, guestEmail: `lang${counter}@exemplo.test`, guestCpf: buildValidCpf(9100 + counter), ip: `mail-locale-${counter}` };
}

async function requestReservation(params: { readonly query: string; readonly path?: string }) {
  const { ip, ...identity } = nextGuest();
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/${params.path ?? 'reservation-requests'}${params.query}`, ip,
    body: { ...identity, kind: 'event', checkIn: '2031-05-10', checkOut: null, guests: 4, notes: '', acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
  return { code, row, email: identity.guestEmail };
}

describe('the site language is stored from ?lang=', () => {
  test('reservation and quote requests keep the language; absent or unknown means Portuguese', async () => {
    expect((await requestReservation({ query: '?lang=en' })).row?.locale).toBe('en');
    expect((await requestReservation({ query: '?lang=es' })).row?.locale).toBe('es');
    expect((await requestReservation({ query: '?lang=zh' })).row?.locale).toBe('zh-CN');
    expect((await requestReservation({ query: '' })).row?.locale).toBe('pt-BR');
    expect((await requestReservation({ query: '?lang=klingon' })).row?.locale).toBe('pt-BR');
    expect((await requestReservation({ query: '?lang=en', path: 'quote-requests' })).row?.locale).toBe('en');
  });

  test('a visit request keeps the language', async () => {
    const response = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/visit-requests?lang=es`, ip: 'mail-locale-visit',
      body: { guestName: 'Maria Souza', guestPhone: '0099955300', eventDate: '2031-06-10', guests: 30, occasionKind: 'wedding', message: '', acceptsPrivacy: true },
    });
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    const [row] = await database.select({ locale: visitRequests.locale }).from(visitRequests).where(eq(visitRequests.code, code));
    expect(row?.locale).toBe('es');
  });

  test('the account takes the language on sign-up and follows it on every sign-in', async () => {
    counter += 1;
    const guest = { phone: `(00) 95555-${String(3000 + counter)}`, cpf: buildValidCpf(9300 + counter), ip: `mail-locale-account-${counter}`, email: `conta-lang${counter}@exemplo.test` };
    const signUp = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests?lang=en`, ip: guest.ip, body: guestSignUpBody(guest) });
    expect(signUp.status).toBe(201);
    const localeOf = async () => (await database.select({ locale: guestAccounts.locale }).from(guestAccounts).where(eq(guestAccounts.email, guest.email)))[0]?.locale;
    expect(await localeOf()).toBe('en');
    const mail = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Confirm your e-mail'));
    expect(mail.html).toContain('lang="en"');
    expect(mail.html).toContain('Confirm my e-mail');
    expect(mail.html).toContain('valid for');
    const login = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login?lang=zh`, ip: guest.ip, body: { identifier: guest.email, password: GUEST_TEST_PASSWORD } });
    expect(login.status).toBe(200);
    expect(await localeOf()).toBe('zh-CN');
  });
});

describe('guest e-mails go out in the guest language', () => {
  test('an English request gets the English receipt, with the English summary, footer and date', async () => {
    const { code, email } = await requestReservation({ query: '?lang=en' });
    const mail = await waitForMail((candidate) => candidate.toAddress === email && candidate.subject === markedSubject(`We received your reservation request ${code}`));
    expect(mail.html).toContain('lang="en"');
    expect(mail.html).toContain('We received your request, Maria!');
    expect(mail.html).toContain('Reservation summary');
    expect(mail.html).toContain('All rights reserved.');
    expect(mail.html).toContain('Awaiting confirmation');
    expect(mail.html).toContain('May 10, 2031');
    expect(mail.html).not.toContain('Resumo da reserva');
    expect(mail.textBody).toContain(code);
  });

  test('a Chinese reservation is confirmed with the Chinese e-mail and date', async () => {
    const { code, row, email } = await requestReservation({ query: '?lang=zh' });
    const response = await context.request({ method: 'POST', path: `/v1/reservations/${row?.id ?? ''}/status`, token: ownerToken, body: { status: 'confirmed' } });
    expect(response.status).toBe(200);
    const mail = await waitForMail((candidate) => candidate.toAddress === email && candidate.subject === markedSubject(`预订 ${code} 已确认`));
    expect(mail.html).toContain('lang="zh-CN"');
    expect(mail.html).toContain('已确认');
    expect(mail.html).toContain('2031年5月10日');
  });

  test('a Portuguese request keeps the Portuguese e-mail', async () => {
    const { code, email } = await requestReservation({ query: '' });
    const mail = await waitForMail((candidate) => candidate.toAddress === email && candidate.subject === markedSubject(`Recebemos seu pedido de reserva ${code}`));
    expect(mail.html).toContain('lang="pt-BR"');
    expect(mail.html).toContain('Resumo da reserva');
  });

  test('a company without active English e-mail models falls back to Portuguese and still sends', async () => {
    const english = and(eq(templates.companyId, tenantId), eq(templates.channel, MAIL_CHANNEL), eq(templates.locale, 'en'));
    await database.update(templates).set({ active: false }).where(english);
    try {
      const { code, email } = await requestReservation({ query: '?lang=en' });
      const mail = await waitForMail((candidate) => candidate.toAddress === email && candidate.subject === markedSubject(`Recebemos seu pedido de reserva ${code}`));
      expect(mail.html).toContain('lang="pt-BR"');
      expect(mail.html).toContain('Resumo da reserva');
    } finally {
      await database.update(templates).set({ active: true }).where(english);
    }
  });
});

describe('words the system writes in an e-mail', () => {
  const stay = { checkIn: '2031-05-10', checkOut: '2031-05-12', reservedTime: null };

  test('dates follow the language and Portuguese keeps its format', () => {
    expect(describeReservationDates(stay)).toBe('sáb, 10/05/2031 a seg, 12/05/2031');
    expect(describeReservationDates(stay, 'en')).toBe('Sat, May 10, 2031 to Mon, May 12, 2031');
    expect(describeReservationDates({ ...stay, checkOut: null, reservedTime: '19:30' }, 'es')).toContain('a las 19:30');
    expect(describeReservationDates({ ...stay, checkOut: null }, 'zh-CN')).toContain('2031年5月10日');
  });

  test('durations are spelled in the language', () => {
    expect(describeDuration({ seconds: 86400, locale: 'pt-BR' })).toBe('24 horas');
    expect(describeDuration({ seconds: 86400, locale: 'en' })).toBe('24 hours');
    expect(describeDuration({ seconds: 3600, locale: 'es' })).toBe('1 hora');
    expect(describeDuration({ seconds: 1800, locale: 'zh-CN' })).toBe('30 分钟');
    expect(describeDuration({ seconds: 3600, locale: 'xx' })).toBe('1 hora');
  });
});
