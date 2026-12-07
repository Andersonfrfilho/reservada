// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { listOutbox, settleMail, tokenOf, waitForMail, markedSubject } from './mailSupport';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const TODAY = readLocalClock({ now: new Date(), timezone: 'America/Sao_Paulo' }).date;
const inDays = (days: number): string => addDaysToIso({ isoDate: TODAY, days });
const OWNER = environment.SEED_OWNER_EMAIL ?? '';
let context: TestContext;
let ownerToken = '';
let tenantId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext({ now: () => new Date(`${TODAY}T13:00:00Z`) });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

function nextGuest() {
  counter += 1;
  return { guestName: 'Maria <b>Souza</b>', guestPhone: `0099988${String(1000 + counter)}`, guestEmail: `maria${counter}@exemplo.test`, guestCpf: buildValidCpf(8000 + counter), ip: `rmail-${counter}` };
}

async function requestReservation() {
  const guest = nextGuest();
  const { ip, ...identity } = guest;
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip,
    body: { ...identity, kind: 'event', checkIn: '2031-05-10', checkOut: null, guests: 4, notes: '', acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
  return { guest, code, id: row?.id ?? '' };
}

async function createDirect(params: { readonly checkIn: string; readonly checkOut?: string | null; readonly kind?: 'lodging' | 'event'; readonly status?: string }) {
  const guest = nextGuest();
  const view = await context.application.services.reservationsService.create({
    tenantId, channel: 'panel',
    input: { kind: params.kind ?? 'event', packageId: null, guestName: guest.guestName, guestPhone: guest.guestPhone, guestEmail: guest.guestEmail, checkIn: params.checkIn, checkOut: params.checkOut ?? null, guests: 2, notes: '' },
  });
  await database.update(reservations).set({ status: params.status ?? 'confirmed' }).where(eq(reservations.id, view.id));
  return { ...guest, id: view.id, code: view.code };
}

const countOf = async (match: (subject: string, to: string) => boolean) => (await listOutbox()).filter((mail) => match(mail.subject, mail.toAddress)).length;

describe('mails around a reservation', () => {
  test('a request sends the guest a receipt and the team a notice, with the guest text escaped', async () => {
    const { guest, code } = await requestReservation();
    const receipt = await waitForMail((mail) => mail.toAddress === guest.guestEmail && mail.subject === markedSubject(`Recebemos seu pedido de reserva ${code}`));
    expect(receipt.html).toContain(code);
    expect(receipt.html).not.toContain('<b>souza');
    const notice = await waitForMail((mail) => mail.toAddress === OWNER && mail.subject === markedSubject(`Nova pré-reserva para conferir · ${code}`));
    expect(notice.html).toContain('&lt;b&gt;souza');
    expect(receipt.textBody).toContain(code);
    expect(receipt.textBody).not.toContain('<');
  });

  test('the new pre-booking notice also reaches the front desk', async () => {
    const frontDeskEmail = 'recepcao-aviso@exemplo.test';
    const created = await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Exemplo', email: frontDeskEmail, role: 'front_desk', password: 'recepcao-aviso-2026' } });
    expect(created.status).toBe(201);
    const { code } = await requestReservation();
    const notice = await waitForMail((mail) => mail.toAddress === frontDeskEmail && mail.subject === markedSubject(`Nova pré-reserva para conferir · ${code}`));
    expect(notice.html).toContain(code);
  });

  test('confirming sends one e-mail with the calendar file and the way to arrive; a repeated event sends nothing more', async () => {
    const { guest, code, id } = await requestReservation();
    const response = await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed' } });
    expect(response.status).toBe(200);
    const confirmed = await waitForMail((mail) => mail.toAddress === guest.guestEmail && mail.subject === markedSubject(`Reserva ${code} confirmada`));
    const attachment = (confirmed.attachments as { filename: string; url: string; contentType: string }[]).find((candidate) => candidate.filename === 'reserva.ics');
    expect(attachment).toMatchObject({ filename: 'reserva.ics', contentType: 'text/calendar' });
    expect(confirmed.html).toContain('calendar.google.com/calendar/render?action=TEMPLATE');
    expect(confirmed.html).toContain('outlook.live.com/calendar/0/deeplink/compose');
    expect(confirmed.html).not.toContain(guest.guestEmail);
    const path = (attachment?.url ?? '').replace(/^https?:\/\/[^/]+/, '');
    const ics = await context.application.router.handle(new Request(`http://localhost${path}`), 'ics-ip');
    expect(ics?.status).toBe(200);
    expect(ics?.headers.get('content-type')).toContain('text/calendar');
    expect(await ics?.text()).toContain('BEGIN:VEVENT');
    const tampered = await context.application.router.handle(new Request(`http://localhost${path.replace(/sig=([0-9a-f])/, (_match, first: string) => `sig=${first === '0' ? '1' : '0'}`)}`), 'ics-ip');
    expect(tampered?.status).toBe(404);
    for (let repeat = 0; repeat < 3; repeat += 1) context.application.services.reservationsService.publish({ tenantId, reservationId: id });
    await settleMail();
    expect(await countOf((subject, to) => to === guest.guestEmail && subject === markedSubject(`Reserva ${code} confirmada`))).toBe(1);
  });

  test('cancelling and refusing tell the guest, each once', async () => {
    const cancelled = await requestReservation();
    await context.request({ method: 'POST', path: `/v1/reservations/${cancelled.id}/status`, token: ownerToken, body: { status: 'cancelled' } });
    const mail = await waitForMail((candidate) => candidate.toAddress === cancelled.guest.guestEmail && candidate.subject === markedSubject(`Sobre sua reserva ${cancelled.code}`));
    expect(mail.html).toContain('Sua reserva foi cancelada');
    const refused = await requestReservation();
    await context.request({ method: 'POST', path: `/v1/reservations/${refused.id}/status`, token: ownerToken, body: { status: 'refused' } });
    const refusal = await waitForMail((candidate) => candidate.toAddress === refused.guest.guestEmail && candidate.subject === markedSubject(`Sobre sua reserva ${refused.code}`));
    expect(refusal.html).toContain('Não foi possível confirmar sua reserva');
  });

  test('a guest without e-mail gets nothing and nothing breaks', async () => {
    const guest = nextGuest();
    const { ip, ...identity } = guest;
    const response = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip,
      body: { ...identity, guestEmail: null, kind: 'event', checkIn: '2031-05-12', checkOut: null, guests: 2, notes: '', acceptsPrivacy: true },
    });
    expect(response.status).toBe(201);
    await settleMail();
    expect(await countOf((_subject, to) => to === guest.guestEmail)).toBe(0);
  });
});

describe('scheduled mails are idempotent', () => {
  test('the reminder goes out two days before and a second run sends nothing more', async () => {
    const booked = await createDirect({ checkIn: inDays(2) });
    const notBooked = await createDirect({ checkIn: inDays(3) });
    const pending = await createDirect({ checkIn: inDays(2), status: 'pending' });
    const clearing = await createDirect({ checkIn: inDays(2), status: 'payment_confirming' });
    await context.application.mailJobs.runDue();
    await context.application.mailJobs.runDue();
    await waitForMail((mail) => mail.toAddress === booked.guestEmail && mail.subject === markedSubject(`Sua reserva ${booked.code} é em breve`));
    await waitForMail((mail) => mail.toAddress === clearing.guestEmail && mail.subject === markedSubject(`Sua reserva ${clearing.code} é em breve`));
    await context.application.mailJobs.runDue();
    await settleMail();
    expect(await countOf((subject, to) => to === booked.guestEmail && subject.includes('é em breve'))).toBe(1);
    expect(await countOf((subject, to) => to === clearing.guestEmail && subject.includes('é em breve'))).toBe(1);
    // A panel booking with an address now gets its receipt; the reminder is what must not go to these two.
    expect(await countOf((subject, to) => subject.includes('é em breve') && (to === notBooked.guestEmail || to === pending.guestEmail))).toBe(0);
  });

  test('the review request needs the link set by the company and goes once, one day after the check-out', async () => {
    const stay = await createDirect({ checkIn: inDays(-3), checkOut: inDays(-1), kind: 'lodging', status: 'payment_confirming' });
    await context.application.mailJobs.runDue();
    await settleMail();
    expect(await countOf((subject, to) => to === stay.guestEmail && subject.startsWith(markedSubject('Como foi sua estadia')))).toBe(0);
    const tenant = await context.application.services.tenantsService.findById(tenantId);
    await database.update(tenants).set({ siteSettings: { ...tenant.siteSettings, reviewUrl: 'https://avaliacoes.exemplo.test/casa' } }).where(eq(tenants.id, tenantId));
    await context.application.mailJobs.runDue();
    await context.application.mailJobs.runDue();
    const review = await waitForMail((mail) => mail.toAddress === stay.guestEmail && mail.subject.startsWith(markedSubject('Como foi sua estadia')));
    expect(review.html).toContain('https://avaliacoes.exemplo.test/casa');
    await settleMail();
    expect(await countOf((subject, to) => to === stay.guestEmail && subject.startsWith(markedSubject('Como foi sua estadia')))).toBe(1);
  });

  test('the daily summary lists arrivals and departures once a day for owners and managers', async () => {
    const arrival = await createDirect({ checkIn: TODAY });
    const departure = await createDirect({ checkIn: inDays(-2), checkOut: TODAY, kind: 'lodging' });
    const clearingArrival = await createDirect({ checkIn: TODAY, status: 'payment_confirming' });
    const clearingDeparture = await createDirect({ checkIn: inDays(-2), checkOut: TODAY, kind: 'lodging', status: 'payment_confirming' });
    await context.application.mailJobs.runDue();
    await context.application.mailJobs.runDue();
    const summary = await waitForMail((mail) => mail.toAddress === OWNER && mail.subject.startsWith(markedSubject('Hoje no ')));
    expect(summary.html).toContain(arrival.code);
    expect(summary.html).toContain(departure.code);
    expect(summary.html).toContain(clearingArrival.code);
    expect(summary.html).toContain(clearingDeparture.code);
    await context.application.mailJobs.runDue();
    await settleMail();
    expect(await countOf((subject, to) => to === OWNER && subject.startsWith(markedSubject('Hoje no ')))).toBe(1);
  });
});

describe('panel password recovery', () => {
  const request = (email: string, ip: string) => context.request({ method: 'POST', path: '/v1/auth/password-reset/request', ip, body: { email } });

  test('unknown and known e-mails answer the same; the link works once and the new password logs in', async () => {
    const known = await request(OWNER, 'staff-reset-1');
    const unknown = await request('ninguem@exemplo.test', 'staff-reset-2');
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    const mail = await waitForMail((candidate) => candidate.toAddress === OWNER && candidate.subject === markedSubject('Redefinição de senha'));
    const token = tokenOf(mail);
    await settleMail();
    expect(await countOf((_subject, to) => to === 'ninguem@exemplo.test')).toBe(0);
    const weak = await context.request({ method: 'POST', path: '/v1/auth/password-reset/confirm', ip: 'staff-reset-3', body: { token, password: 'curta' } });
    expect(weak.status).toBe(400);
    const done = await context.request({ method: 'POST', path: '/v1/auth/password-reset/confirm', ip: 'staff-reset-4', body: { token, password: 'Nova-senha-do-painel-1' } });
    expect(done.status).toBe(204);
    const reused = await context.request({ method: 'POST', path: '/v1/auth/password-reset/confirm', ip: 'staff-reset-5', body: { token, password: 'Outra-senha-do-painel-2' } });
    expect(reused.status).toBe(400);
    const logged = await context.request({ method: 'POST', path: '/v1/auth/login', ip: 'staff-reset-6', body: { email: OWNER, password: 'Nova-senha-do-painel-1' } });
    expect(logged.status).toBe(200);
    await context.request({ method: 'PUT', path: `/v1/staff/${(logged.body['data'] as { staff: { id: string } }).staff.id}/password`, token: (logged.body['data'] as { accessToken: string }).accessToken, body: { password: environment.SEED_OWNER_PASSWORD } });
  });
});

describe('the panel list of captured e-mails', () => {
  test('shows the mode, masks the address, and previews the message for staff who manage the robot', async () => {
    const list = await context.request({ method: 'GET', path: '/v1/email-outbox', token: ownerToken });
    expect(list.status).toBe(200);
    const data = dataOf<{ isTestMode: boolean; items: { id: string; toMasked: string }[] }>(list.body);
    expect(data.isTestMode).toBe(true);
    expect(data.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(data.items)).not.toContain('@exemplo.test');
    const preview = await context.request({ method: 'GET', path: `/v1/email-outbox/${data.items[0]?.id ?? ''}`, token: ownerToken });
    expect(preview.status).toBe(200);
    const previewUrl = dataOf<{ previewUrl: string }>(preview.body).previewUrl;
    const frame = await context.application.router.handle(new Request(`http://localhost${previewUrl}`), 'preview-ip');
    expect(frame?.status).toBe(200);
    expect(frame?.headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'");
    expect(frame?.headers.get('content-security-policy')).not.toContain('script-src');
    expect(frame?.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(await frame?.text()).toContain('<table');
    const forged = await context.application.router.handle(new Request(`http://localhost${previewUrl.replace(/sig=([0-9a-f])/, (_match, first: string) => `sig=${first === '0' ? '1' : '0'}`)}`), 'preview-ip');
    expect(forged?.status).toBe(404);
    expect((await context.request({ method: 'GET', path: '/v1/email-outbox' })).status).toBe(401);
  });
});
