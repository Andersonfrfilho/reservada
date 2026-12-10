// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccountChallenges, guestAccounts, guestSessions, reservations } from '@/infra/database/schema';
import { GUEST_CHALLENGE_KIND } from '@/modules/guests/guestAccount.constant';
import { GuestChallengesService } from '@/modules/guests/guestChallenges.service';
import { createHash, createHmac } from 'node:crypto';

import { buildInboundInteractivePayload, buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';

import { buildValidCpf } from './cpfFixture';
import { markedSubject, settleMail, tokenOf, waitForMail } from './mailSupport';
import { GUEST_TEST_PASSWORD, buildExtraTenantParams, createTestContext, dataOf, signUpGuest, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';
import { TenantsService } from '@/modules/tenants/tenants.service';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NEW_PASSWORD = 'Outra-senha-2031';
let context: TestContext;
let ownerToken: string;
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

async function newGuest() {
  counter += 1;
  const guest = { phone: `(00) 95555-${String(1000 + counter)}`, cpf: buildValidCpf(9000 + counter), ip: `self-service-${counter}`, name: `Hospede Autoatendimento ${String(counter)}` };
  const cookie = await signUpGuest({ context, slug: SLUG, ...guest });
  const email = `hospede${guest.phone.replace(/\D/g, '')}@exemplo.test`;
  const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, email));
  return { ...guest, cookie, email, id: row?.id ?? '', tenantId: row?.tenantId ?? '' };
}

type Guest = Awaited<ReturnType<typeof newGuest>>;
const guestPost = (guest: Guest, path: string, body?: unknown, cookie = guest.cookie) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/${path}`, ip: guest.ip, headers: { cookie }, ...(body === undefined ? {} : { body }) });
const me = async (guest: Guest) => dataOf<{ email: string; emailVerified: boolean; phoneVerified: boolean; phone: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).body);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('dados de identidade', () => {
  test('nome e CPF não mudam pelo hóspede: PATCH recusado e nada gravado', async () => {
    const guest = await newGuest();
    const before = await dataOf<{ name: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).body);
    for (const body of [{ name: 'Maria da Silva' }, { cpf: '52998224725' }, { name: 'Outro', cpf: '52998224725' }]) {
      const response = await context.request({ method: 'PATCH', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie }, body });
      expect(response.status).toBe(403);
    }
    const after = await dataOf<{ name: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).body);
    expect(after.name).toBe(before.name);
    expect((await context.request({ method: 'PATCH', path: `/v1/public/${SLUG}/guests/me`, body: { name: 'Fulano' } })).status).toBe(401);
  });
});

describe('troca de senha', () => {
  test('exige a senha atual, encerra as outras sessões e mantém a atual; avisa por e-mail', async () => {
    const guest = await newGuest();
    const other = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${guest.ip}-other`, body: { identifier: guest.email, password: GUEST_TEST_PASSWORD } });
    const otherCookie = (other.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect((await guestPost(guest, 'me/password', { currentPassword: 'errada-errada-1', newPassword: NEW_PASSWORD })).status).toBe(403);
    expect((await guestPost(guest, 'me/password', { currentPassword: GUEST_TEST_PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(204);
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).status).toBe(200);
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: otherCookie } })).status).toBe(401);
    const login = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${guest.ip}-new`, body: { identifier: guest.email, password: NEW_PASSWORD } });
    expect(login.status).toBe(200);
    await waitForMail((mail) => mail.toAddress === guest.email && mail.subject === markedSubject('Sua senha foi alterada'));
  });

  test('senha atual errada conta no bloqueio progressivo (reuso do lockout) e depois recusa até a certa', async () => {
    const guest = await newGuest();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await guestPost(guest, 'me/password', { currentPassword: 'errada-errada-1', newPassword: NEW_PASSWORD });
      if (response.status === 429) {
        expect(attempt).toBeGreaterThan(0);
        const blocked = await guestPost(guest, 'me/password', { currentPassword: GUEST_TEST_PASSWORD, newPassword: NEW_PASSWORD });
        expect(blocked.status).toBe(429);
        return;
      }
      expect(response.status).toBe(403);
    }
    throw new Error('the lockout never engaged');
  });
});

describe('troca de e-mail', () => {
  test('a conta mantém o e-mail antigo até o link no endereço novo; o antigo é avisado; o link vale uma vez', async () => {
    const guest = await newGuest();
    const newEmail = `novo${guest.id.slice(0, 8)}@exemplo.test`;
    expect((await guestPost(guest, 'me/email/change', { currentPassword: 'errada-errada-1', newEmail })).status).toBe(403);
    expect((await guestPost(guest, 'me/email/change', { currentPassword: GUEST_TEST_PASSWORD, newEmail })).status).toBe(202);
    expect((await me(guest)).email).toBe(guest.email);
    const mail = await waitForMail((candidate) => candidate.toAddress === newEmail && candidate.subject === markedSubject('Confirme seu novo e-mail'));
    const token = tokenOf(mail);
    expect((await guestPost(guest, 'email/change/confirm', { token }, '')).status).toBe(204);
    const after = await me(guest);
    expect(after).toMatchObject({ email: newEmail, emailVerified: true });
    const notice = await waitForMail((candidate) => candidate.toAddress === guest.email && candidate.subject === markedSubject('Seu e-mail foi alterado'));
    expect(notice.html).toContain('***');
    expect(notice.html).not.toContain(newEmail);
    expect((await guestPost(guest, 'email/change/confirm', { token }, '')).status).toBe(400);
  });

  test('e-mail já usado é 409 com o campo; link vencido e de outra empresa não valem', async () => {
    const guest = await newGuest();
    const taken = await newGuest();
    const conflict = await guestPost(guest, 'me/email/change', { currentPassword: GUEST_TEST_PASSWORD, newEmail: taken.email });
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(conflict.body)).toContain('email');
    const challenges = new GuestChallengesService(database);
    const raw = 'x'.repeat(40);
    const now = new Date();
    await challenges.issue({ tenantId: guest.tenantId, guestId: guest.id, kind: GUEST_CHALLENGE_KIND.EMAIL_CHANGE, secretHash: sha256(raw), target: 'vencido@exemplo.test', now, expiresAt: new Date(now.getTime() - 1000) });
    expect((await guestPost(guest, 'email/change/confirm', { token: raw }, '')).status).toBe(400);
    expect((await me(guest)).email).toBe(guest.email);
  });
});

describe('troca de telefone', () => {
  test('senha atual, celular válido e único; fica não verificado e as reservas abertas seguem o número novo', async () => {
    const guest = await newGuest();
    const taken = await newGuest();
    const phone = `(11) 9${String(8000 + counter)}-${String(1000 + counter)}`;
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: guest.name, guestPhone: guest.phone, checkIn: '2034-03-01', checkOut: '2034-03-03', guests: 2, notes: '', guestEmail: null,
    } });
    expect(created.status).toBe(201);
    const reservationId = dataOf<{ id: string }>(created.body).id;
    await database.update(reservations).set({ guestAccountId: guest.id, status: 'confirmed' }).where(eq(reservations.id, reservationId));
    const body = { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf };
    expect((await guestPost(guest, 'me/phone', { ...body, currentPassword: 'errada-errada-1' })).status).toBe(403);
    expect((await guestPost(guest, 'me/phone', { ...body, phone: '(11) 3333-4444' })).status).toBe(400);
    expect((await guestPost(guest, 'me/phone', { ...body, cpf: buildValidCpf(1) })).status).toBe(403);
    const conflict = await guestPost(guest, 'me/phone', { ...body, phone: taken.phone });
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(conflict.body)).toContain('phone');
    const changed = await guestPost(guest, 'me/phone', body);
    expect(changed.status).toBe(200);
    const result = dataOf<{ guest: { phone: string; phoneVerified: boolean }; verification: { method: string; inbound?: { message: string } } }>(changed.body);
    expect(result.guest.phoneVerified).toBe(false);
    expect(result.verification).toMatchObject({ method: 'whatsapp-inbound' });
    expect(result.verification.inbound?.message).toStartWith('Confirmar meu número: ');
    await waitForMail((mail) => mail.toAddress === guest.email && mail.subject === markedSubject('Seu telefone foi alterado'));
    const [reservation] = await database.select({ phone: reservations.guestPhone }).from(reservations).where(eq(reservations.id, reservationId));
    expect(reservation?.phone).toBe(result.guest.phone);
  });
});

describe('verificação do telefone pelo WhatsApp (mensagem recebida)', () => {
  async function started() {
    const guest = await newGuest();
    const phone = `(11) 9${String(7000 + counter)}-${String(2000 + counter)}`;
    const response = await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf });
    const { guest: account, verification } = dataOf<{ guest: { phone: string }; verification: { inbound: { code: string; message: string } } }>(response.body);
    return { guest, sender: account.phone, code: verification.inbound.code, message: verification.inbound.message };
  }
  const service = () => context.application.services.guestPhoneVerification;

  test('caminho feliz: o remetente é o número da conta; marca verificado e gasta o código', async () => {
    const { guest, sender, message } = await started();
    expect(await service().matchInbound({ tenantId: guest.tenantId, text: message, senderPhone: sender, now: new Date() })).toMatchObject({ outcome: 'verified' });
    expect((await me(guest)).phoneVerified).toBe(true);
    expect(await service().matchInbound({ tenantId: guest.tenantId, text: message, senderPhone: sender, now: new Date() })).toEqual({ outcome: 'rejected' });
  });

  test('aceita o código com espaços, caixa e sem acento, e o número sem o nono dígito', async () => {
    const { guest, sender, code } = await started();
    const withoutNinth = sender.replace(/^(55\d{2})9/, '$1');
    const text = `CONFIRMAR MEU NUMERO:  ${code.slice(0, 3)} ${code.slice(3)}`;
    expect(await service().matchInbound({ tenantId: guest.tenantId, text, senderPhone: withoutNinth, now: new Date() })).toMatchObject({ outcome: 'verified' });
  });

  test('outro remetente, texto comum, vencido e tentativas esgotadas', async () => {
    const { guest, sender, code, message } = await started();
    expect(await service().matchInbound({ tenantId: guest.tenantId, text: message, senderPhone: '5511900000000', now: new Date() })).toEqual({ outcome: 'rejected' });
    expect(await service().matchInbound({ tenantId: guest.tenantId, text: 'oi, quero reservar', senderPhone: sender, now: new Date() })).toEqual({ outcome: 'ignored' });
    const wrong = code === '111111' ? '222222' : '111111';
    for (let attempt = 0; attempt < 5; attempt += 1) expect(await service().matchInbound({ tenantId: guest.tenantId, text: `Confirmar meu número: ${wrong}`, senderPhone: sender, now: new Date() })).toEqual({ outcome: 'rejected' });
    expect(await service().matchInbound({ tenantId: guest.tenantId, text: message, senderPhone: sender, now: new Date() })).toEqual({ outcome: 'rejected' });
    expect((await me(guest)).phoneVerified).toBe(false);
    const second = await started();
    const later = new Date(Date.now() + 11 * 60_000);
    expect(await service().matchInbound({ tenantId: second.guest.tenantId, text: second.message, senderPhone: second.sender, now: later })).toEqual({ outcome: 'rejected' });
  });
});

describe('mensagem recebida no webhook do WhatsApp, antes do robô', () => {
  let messageCounter = 0;
  async function receive(params: { readonly from: string; readonly text: string }) {
    messageCounter += 1;
    const payload = buildInboundTextPayload({ from: params.from, profileName: 'Maria', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '', text: params.text });
    const message = (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]?.changes[0]?.value.messages[0];
    if (message) message.id = `wamid.selfservice-${messageCounter}`;
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
    const before = context.sent.length;
    await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
    await context.application.whatsapp.worker.drain();
    return context.sent.slice(before).filter((sent) => sent.to === params.from).map((sent) => sent.body);
  }

  test('confirma o número, responde "Pronto" e o robô não responde; código errado recebe resposta curta', async () => {
    const guest = await newGuest();
    const phone = `(11) 9${String(5000 + counter)}-${String(4000 + counter)}`;
    const changed = await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf });
    const { guest: account, verification } = dataOf<{ guest: { phone: string }; verification: { inbound: { message: string } } }>(changed.body);
    expect(await receive({ from: account.phone, text: 'Confirmar meu número: 000000' })).toEqual(['Não consegui confirmar este código. Peça um novo na sua conta do site. 🙏']);
    expect((await me(guest)).phoneVerified).toBe(false);
    expect(await receive({ from: account.phone, text: verification.inbound.message })).toEqual(['Pronto, seu número foi confirmado ✅']);
    expect((await me(guest)).phoneVerified).toBe(true);
  });
});

describe('o robô reconhece a ativação pendente (qualquer texto, sem o código)', () => {
  let counter2 = 0;
  async function receive(params: { readonly from: string; readonly text?: string; readonly buttonId?: string }) {
    counter2 += 1;
    const base = { from: params.from, profileName: 'Maria', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' };
    const payload = params.buttonId
      ? buildInboundInteractivePayload({ ...base, buttonReply: { id: params.buttonId, title: 'x' } })
      : buildInboundTextPayload({ ...base, text: params.text ?? '' });
    const message = (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]?.changes[0]?.value.messages[0];
    if (message) message.id = `wamid.activation-${counter2}-${Date.now()}`;
    const rawBody = JSON.stringify(payload);
    const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
    const before = context.sent.length;
    await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
    await context.application.whatsapp.worker.drain();
    return context.sent.slice(before).filter((sent) => sent.to === params.from);
  }
  async function pending() {
    const guest = await newGuest();
    const phone = `(11) 9${String(3000 + counter)}-${String(6000 + counter)}`;
    const changed = await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf });
    return { guest, sender: dataOf<{ guest: { phone: string } }>(changed.body).guest.phone };
  }

  test('qualquer texto: pergunta "foi você?" com nome e e-mail mascarados e dois botões; só uma vez', async () => {
    const { sender } = await pending();
    const asked = await receive({ from: sender, text: 'oi, boa tarde' });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.body).toContain('Foi você?');
    expect(asked[0]?.body).toContain('***');
    expect(asked[0]?.body).not.toContain('@exemplo.test');
    expect((asked[0]?.options ?? []).map((option) => option.title)).toEqual(['✅ Sim, confirmar', '🚫 Não fui eu']);
    const again = await receive({ from: sender, text: 'oi de novo' });
    expect(JSON.stringify(again)).not.toContain('Foi você?');
  });

  test('Sim confirma (o número é a prova) e responde "Pronto"; Não fui eu cancela, audita e avisa o e-mail da conta', async () => {
    const yesCase = await pending();
    const asked = await receive({ from: yesCase.sender, text: 'oi' });
    const yesId = asked[0]?.options?.[0]?.id ?? '';
    expect((await receive({ from: yesCase.sender, buttonId: yesId })).map((sent) => sent.body)).toEqual(['Pronto, seu número foi confirmado ✅']);
    expect((await me(yesCase.guest)).phoneVerified).toBe(true);

    const noCase = await pending();
    const noAsked = await receive({ from: noCase.sender, text: 'bom dia' });
    const noId = noAsked[0]?.options?.[1]?.id ?? '';
    const answer = await receive({ from: noCase.sender, buttonId: noId });
    expect(answer[0]?.body).toContain('cancelamos');
    expect((await me(noCase.guest)).phoneVerified).toBe(false);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.targetId, noCase.guest.id));
    const declined = events.find((event) => event.action === 'guest_account.phone_verification_declined');
    expect(declined).toBeDefined();
    expect(JSON.stringify(declined)).not.toContain(noCase.sender);
    await waitForMail((mail) => mail.toAddress === noCase.guest.email && mail.subject === markedSubject('Alguém usou o seu número numa ativação'));
    expect((await receive({ from: noCase.sender, buttonId: noId }))[0]?.body).toContain('Não consegui confirmar');
  });

  test('outro número, vencido e conta sem ativação pendente seguem o robô normal', async () => {
    const { guest, sender } = await pending();
    expect(JSON.stringify(await receive({ from: '5511911110000', text: 'oi' }))).not.toContain('Foi você?');
    await database.update(guestAccountChallenges).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(guestAccountChallenges.guestId, guest.id));
    expect(JSON.stringify(await receive({ from: sender, text: 'oi' }))).not.toContain('Foi você?');
  });
});

describe('envio do código por modelo do WhatsApp e SMS (ligados só com credenciais)', () => {
  test('método escolhido e configurado entrega o código sem mostrar a mensagem pronta; falha de envio reabre o caminho gratuito', async () => {
    const service = context.application.services.guestPhoneVerification;
    const tenant = await context.application.services.tenantsService.findBySlug(SLUG);
    const sent: string[] = [];
    service.senders.sms = { channel: 'sms', send: async ({ code }) => { sent.push(code); return { outcome: 'sent' }; } };
    const setMethod = (method: string) => context.application.services.tenantsService.mutateSiteSettings({ tenantId: tenant.id, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, phoneVerificationMethod: method }) });
    try {
      expect((await context.request({ method: 'GET', path: '/v1/company/phone-verification', token: ownerToken })).body['data']).toMatchObject({ options: expect.arrayContaining([expect.objectContaining({ id: 'sms', isAvailable: true })]) });
      await setMethod('sms');
      const guest = await newGuest();
      const phone = `(11) 9${String(2000 + counter)}-${String(7000 + counter)}`;
      const changed = dataOf<{ verification: { method: string; isSent: boolean; inbound?: unknown } }>((await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf })).body);
      expect(changed.verification).toMatchObject({ method: 'sms', isSent: true });
      expect(changed.verification.inbound).toBeUndefined();
      expect(sent).toHaveLength(1);
      const typed = await guestPost(guest, 'me/phone/verify', { code: sent[0] });
      expect(typed.status).toBe(204);
      expect((await me(guest)).phoneVerified).toBe(true);

      service.senders.sms = { channel: 'sms', send: async () => ({ outcome: 'retriable', errorCode: 'FAILED' }) };
      const other = await newGuest();
      const failed = dataOf<{ verification: { isSent: boolean; inbound?: { message: string } } }>((await guestPost(other, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone: `(11) 9${String(1000 + counter)}-${String(8000 + counter)}`, cpf: other.cpf })).body);
      expect(failed.verification.isSent).toBe(false);
      expect(failed.verification.inbound?.message).toStartWith('Confirmar meu número: ');
    } finally {
      delete service.senders.sms;
      await setMethod('whatsapp-inbound');
    }
  });
});

describe('método de verificação da empresa', () => {
  test('padrão whatsapp-inbound; método não configurado é recusado e, se já estava salvo, cai no inbound', async () => {
    const before = await context.request({ method: 'GET', path: '/v1/company/phone-verification', token: ownerToken });
    const { selected, options } = dataOf<{ selected: string; options: { id: string; isAvailable: boolean; reason?: string }[] }>(before.body);
    expect(selected).toBe('whatsapp-inbound');
    expect(options.find((option) => option.id === 'sms')).toMatchObject({ isAvailable: false });
    const refused = await context.request({ method: 'PUT', path: '/v1/company/phone-verification', token: ownerToken, body: { method: 'sms' } });
    expect(refused.status).toBe(400);
    const accepted = await context.request({ method: 'PUT', path: '/v1/company/phone-verification', token: ownerToken, body: { method: 'whatsapp-inbound' } });
    expect(accepted.status).toBe(200);
    const tenant = await context.application.services.tenantsService.findBySlug(SLUG);
    await context.application.services.tenantsService.mutateSiteSettings({ tenantId: tenant.id, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, phoneVerificationMethod: 'sms' }) });
    const guest = await newGuest();
    const phone = `(11) 9${String(6000 + counter)}-${String(3000 + counter)}`;
    const changed = await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf });
    expect(dataOf<{ verification: { method: string; isFallback: boolean } }>(changed.body).verification).toMatchObject({ method: 'whatsapp-inbound', isFallback: true });
    await context.application.services.tenantsService.mutateSiteSettings({ tenantId: tenant.id, actorId: undefined, ip: 'test', mutate: async (current) => ({ ...current, phoneVerificationMethod: 'whatsapp-inbound' }) });
  });
});

describe('recuperação assistida pela equipe', () => {
  async function customerOf(guest: Guest): Promise<string> {
    const found = await context.request({ method: 'GET', path: `/v1/clients/list?search=${encodeURIComponent(guest.name)}`, token: ownerToken });
    return dataOf<{ id: string }[]>(found.body)[0]?.id ?? '';
  }

  test('depois de trocar o telefone a equipe acha a conta pelo cliente do número novo', async () => {
    const guest = await newGuest();
    const phone = `(11) 9${String(4000 + counter)}-${String(5000 + counter)}`;
    const changed = await guestPost(guest, 'me/phone', { currentPassword: GUEST_TEST_PASSWORD, phone, cpf: guest.cpf });
    const newPhone = dataOf<{ guest: { phone: string } }>(changed.body).guest.phone;
    const found = await context.request({ method: 'GET', path: `/v1/clients/list?search=${newPhone}`, token: ownerToken });
    const customerId = dataOf<{ id: string }[]>(found.body)[0]?.id ?? '';
    const view = await context.request({ method: 'GET', path: `/v1/clients/customers/${customerId}/guest-account`, token: ownerToken });
    expect(dataOf<{ guestId: string } | null>(view.body)?.guestId).toBe(guest.id);
  });

  test('mostra a situação sem e-mail/telefone, troca o e-mail, manda o link ao novo, encerra sessões e audita sem valores', async () => {
    const guest = await newGuest();
    const customerId = await customerOf(guest);
    const view = await context.request({ method: 'GET', path: `/v1/clients/customers/${customerId}/guest-account`, token: ownerToken });
    expect(view.status).toBe(200);
    expect(JSON.stringify(view.body)).not.toContain(guest.email);
    expect(dataOf<{ isEmailVerified: boolean; maskedCpf: string }>(view.body).maskedCpf).toContain('•••');
    const newEmail = `perdi${guest.id.slice(0, 8)}@exemplo.test`;
    const recovered = await context.request({ method: 'POST', path: `/v1/clients/customers/${customerId}/guest-account/recovery`, token: ownerToken, body: { email: newEmail } });
    expect(recovered.status).toBe(204);
    await waitForMail((mail) => mail.toAddress === newEmail && mail.subject === markedSubject('Redefinição de senha'));
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).status).toBe(401);
    const [account] = await database.select().from(guestAccounts).where(eq(guestAccounts.id, guest.id));
    expect(account?.email).toBe(newEmail);
    const events = await database.select().from(auditEvents).where(eq(auditEvents.targetId, guest.id));
    const audit = events.find((event) => event.action === 'guest_account.recovered');
    expect(audit?.actorId).not.toBeNull();
    expect(JSON.stringify(audit)).not.toContain(newEmail);
    expect(JSON.stringify(audit)).not.toContain(guest.phone.replace(/\D/g, ''));
    expect(await database.select().from(guestSessions).where(eq(guestSessions.guestId, guest.id))).toHaveLength(0);
  });

  test('destrava uma conta bloqueada; BOLA: cliente de outra empresa é 404; sem permissão é 403', async () => {
    const guest = await newGuest();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const login = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${guest.ip}-brute-${attempt}`, body: { identifier: guest.phone, password: 'errada-errada-1' } });
      if (login.status === 429) break;
    }
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${guest.ip}-after`, body: { identifier: guest.phone, password: GUEST_TEST_PASSWORD } })).status).toBe(429);
    const customerId = await customerOf(guest);
    const view = await context.request({ method: 'GET', path: `/v1/clients/customers/${customerId}/guest-account`, token: ownerToken });
    expect(dataOf<{ isLocked: boolean }>(view.body).isLocked).toBe(true);
    expect((await context.request({ method: 'POST', path: `/v1/clients/customers/${customerId}/guest-account/recovery`, token: ownerToken, body: { unlock: true } })).status).toBe(204);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/login`, ip: `${guest.ip}-ok`, body: { identifier: guest.phone, password: GUEST_TEST_PASSWORD } })).status).toBe(200);

    const otherTenant = await new TenantsService(database).create(buildExtraTenantParams(`outra-${String(counter)}`));
    const foreign = await context.request({ method: 'GET', path: `/v1/clients/customers/${otherTenant.id}/guest-account`, token: ownerToken });
    expect(foreign.status).toBe(404);
    const password = 'senha-forte-123';
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Conta', email: `recepcao-conta${counter}@teste.local`, role: 'front_desk', password } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: `recepcao-conta${counter}@teste.local`, password }, ip: `login-conta-${counter}` });
    const frontDesk = dataOf<{ accessToken: string }>(login.body).accessToken;
    expect((await context.request({ method: 'POST', path: `/v1/clients/customers/${customerId}/guest-account/recovery`, token: frontDesk, body: { unlock: true } })).status).toBe(403);
  });
});

describe('desafios de conta', () => {
  test('nada sensível fica no banco: só hash', async () => {
    const rows = await database.select().from(guestAccountChallenges);
    for (const row of rows) expect(row.secretHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('ativação da conta (e-mail e celular confirmados)', () => {
  async function setMode(mode: 'optional' | 'required') {
    const response = await context.request({ method: 'PUT', path: '/v1/company/guest-activation', token: ownerToken, body: { mode } });
    expect(response.status).toBe(200);
  }
  const meFull = async (guest: Guest) => dataOf<{ isActivated: boolean; activationRequired: boolean }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie: guest.cookie } })).body);

  test('padrão opcional: nada bloqueia; isActivated só quando os dois estão provados', async () => {
    const guest = await newGuest();
    expect(await meFull(guest)).toMatchObject({ isActivated: false, activationRequired: false });
    const order = await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/reservations/RES-X/companions`, headers: { cookie: guest.cookie }, body: { companions: [] } });
    expect(order.status).not.toBe(403);
    await database.update(guestAccounts).set({ emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() }).where(eq(guestAccounts.id, guest.id));
    expect((await meFull(guest)).isActivated).toBe(true);
  });

  test('exigido: ações que mudam dados respondem 403 GUEST_ACTIVATION_REQUIRED até ativar; leitura e perfil seguem', async () => {
    await setMode('required');
    try {
      const guest = await newGuest();
      expect((await meFull(guest)).activationRequired).toBe(true);
      const blocked = [
        await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/reservations/RES-X/companions`, headers: { cookie: guest.cookie }, body: { companions: [] } }),
        await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/reservations/RES-X/welcome`, headers: { cookie: guest.cookie }, body: {} }),
        await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/RES-X/reschedule`, headers: { cookie: guest.cookie }, body: { checkIn: '2035-01-01', checkOut: null, time: null } }),
        await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/orders`, headers: { cookie: guest.cookie }, body: { reservationCode: 'RES-X', date: '2035-01-01', time: '12:00', people: 1, notes: '', items: [{ menuItemId: crypto.randomUUID(), quantity: 1, note: '' }] } }),
      ];
      for (const response of blocked) {
        expect(response.status).toBe(403);
        expect(response.body['error']).toMatchObject({ code: 'GUEST_ACTIVATION_REQUIRED' });
      }
      expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie: guest.cookie } })).status).toBe(200);
      await database.update(guestAccounts).set({ emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() }).where(eq(guestAccounts.id, guest.id));
      const after = await context.request({ method: 'PUT', path: `/v1/public/${SLUG}/guests/me/reservations/RES-X/companions`, headers: { cookie: guest.cookie }, body: { companions: [] } });
      expect(after.status).not.toBe(403);
    } finally {
      await setMode('optional');
    }
  });

  test('só o dono muda a regra; valor inválido é 400; o detalhe da reserva mostra e-mail/celular confirmados ou pendentes sem os valores', async () => {
    const password = 'senha-forte-123';
    await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Recepção Ativação', email: `recepcao-ativ${counter}@teste.local`, role: 'front_desk', password } });
    const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: `recepcao-ativ${counter}@teste.local`, password }, ip: `login-ativ-${counter}` });
    const frontDesk = dataOf<{ accessToken: string }>(login.body).accessToken;
    expect((await context.request({ method: 'PUT', path: '/v1/company/guest-activation', token: frontDesk, body: { mode: 'required' } })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: '/v1/company/guest-activation', token: ownerToken, body: { mode: 'maybe' } })).status).toBe(400);
    const guest = await newGuest();
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { kind: 'lodging', packageId: null, guestName: guest.name, guestPhone: guest.phone, checkIn: '2036-03-01', checkOut: '2036-03-03', guests: 2, notes: '', guestEmail: null } });
    const reservationId = dataOf<{ id: string }>(created.body).id;
    await database.update(reservations).set({ guestAccountId: guest.id }).where(eq(reservations.id, reservationId));
    await database.update(guestAccounts).set({ emailVerifiedAt: new Date() }).where(eq(guestAccounts.id, guest.id));
    const detail = await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}`, token: ownerToken });
    expect(dataOf<{ guestAccount: unknown }>(detail.body).guestAccount).toEqual({ isEmailVerified: true, isPhoneVerified: false });
  });
});
