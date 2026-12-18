// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { auditEvents, guestAccounts, guestGoogleConnections, guestGoogleEvents } from '@/infra/database/schema';
import { createFakeGoogleCalendar } from '@/modules/googleCalendar/googleCalendar.port';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const PATH = `/v1/public/${SLUG}/guests/me/google-calendar`;
const google = createFakeGoogleCalendar();
let context: TestContext;
let owner = '';
let counter = 0;

type Guest = { readonly cookie: string; readonly id: string; readonly ip: string };
type View = { isAvailable: boolean; connection: null | { status: string; accountHint: string | null; hasCalendar: boolean; lastSyncedAt: string | null; problem: string | null } };

async function newGuest(): Promise<Guest> {
  counter += 1;
  const phone = `(00) 95333-${String(1000 + counter)}`;
  const ip = `guest-google-${counter}`;
  const cookie = await signUpGuest({ context, slug: SLUG, phone, cpf: buildValidCpf(8200 + counter), ip, name: `Hospede Agenda ${String(counter)}` });
  const [row] = await database.select().from(guestAccounts).where(eq(guestAccounts.email, `hospede${phone.replace(/\D/g, '')}@exemplo.test`));
  return { cookie, id: row?.id ?? '', ip };
}

const call = (guest: Guest | undefined, method: string, ip?: string) =>
  context.request({ method, path: PATH, ip: ip ?? guest?.ip ?? 'anonymous', ...(guest ? { headers: { cookie: guest.cookie } } : {}) });
const viewOf = async (guest: Guest) => dataOf<View>((await call(guest, 'GET')).body);
const rowOf = async (guest: Guest) => (await database.select().from(guestGoogleConnections).where(eq(guestGoogleConnections.guestAccountId, guest.id)))[0];
const setSwitch = async (isEnabled: boolean) => context.request({ method: 'PUT', path: '/v1/company/guest-google-calendar', token: owner, body: { isEnabled } });

async function startState(guest: Guest): Promise<string> {
  const started = dataOf<{ url: string }>((await call(guest, 'POST')).body);
  return new URL(started.url).searchParams.get('state') ?? '';
}

async function comeBack(state: string, code: string): Promise<string | null> {
  const response = await context.request({ method: 'GET', path: `/v1/google-calendar/oauth/callback?code=${code}&state=${encodeURIComponent(state)}`, ip: `callback-${crypto.randomUUID()}` });
  expect(response.status).toBe(302);
  return response.headers.get('location');
}

const connect = async (guest: Guest, code: string) => comeBack(await startState(guest), code);

beforeAll(async () => {
  context = await createTestContext({ googleCalendarPort: google });
  owner = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => context.stop());

describe('Google Agenda do hóspede (conexão)', () => {
  test('desligada por padrão: tudo responde 404 genérico, e a chave pede a permissão da empresa', async () => {
    const guest = await newGuest();
    expect((await context.request({ method: 'GET', path: '/v1/company/guest-google-calendar' })).status).toBe(401);
    expect(dataOf<{ isEnabled: boolean; isProviderConfigured: boolean }>((await context.request({ method: 'GET', path: '/v1/company/guest-google-calendar', token: owner })).body)).toEqual({ isEnabled: false, isProviderConfigured: true });
    for (const method of ['GET', 'POST', 'DELETE']) expect((await call(guest, method)).status).toBe(404);
  });

  test('GET /guests/me diz se a agenda existe: chave da empresa ligada e provedor configurado', async () => {
    const guest = await newGuest();
    const meOf = async () => dataOf<{ googleCalendarAvailable: boolean }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, ip: guest.ip, headers: { cookie: guest.cookie } })).body).googleCalendarAvailable;
    expect((await setSwitch(false)).status).toBe(200);
    expect(await meOf()).toBe(false);
    expect((await setSwitch(true)).status).toBe(200);
    expect(await meOf()).toBe(true);
    expect((await setSwitch(false)).status).toBe(200);
    expect(await meOf()).toBe(false);
  });

  test('GET /guests/me diz se já há conexão, para o site dimensionar o cartão', async () => {
    const guest = await newGuest();
    expect((await setSwitch(true)).status).toBe(200);
    const connectedOf = async () => dataOf<{ googleCalendarConnected: boolean }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, ip: guest.ip, headers: { cookie: guest.cookie } })).body).googleCalendarConnected;
    expect(await connectedOf()).toBe(false);
    expect(await connect(guest, 'ana-me')).toEndWith('google=ok');
    expect(await connectedOf()).toBe(true);
  });

  test('exige a sessão do hóspede', async () => {
    expect((await call(undefined, 'GET')).status).toBe(401);
    expect((await call(undefined, 'POST')).status).toBe(401);
    expect((await call(undefined, 'DELETE')).status).toBe(401);
  });

  test('conecta: volta ao site, guarda o token selado e nunca o devolve', async () => {
    expect((await setSwitch(true)).status).toBe(200);
    const guest = await newGuest();
    expect(await viewOf(guest)).toMatchObject({ isAvailable: true, connection: null, waiting: [], failedJobs: [] });
    const state = await startState(guest);
    const location = await comeBack(state, 'ana');
    expect(location).toEndWith('/conta?google=ok');
    expect(location).not.toContain('painel');
    const view = await call(guest, 'GET');
    const text = JSON.stringify(view.body);
    expect(dataOf<View>(view.body).connection).toMatchObject({ status: 'connected', accountHint: 'a***@example.test', hasCalendar: false });
    expect(text).not.toContain('refresh');
    const row = await rowOf(guest);
    expect(row?.sealedRefreshToken).not.toContain('refresh-ana');
    expect(row?.tenantId).toBeDefined();
    const audits = JSON.stringify(await database.select().from(auditEvents).where(eq(auditEvents.targetId, row?.id ?? '')));
    expect(audits).toContain('guest_google_calendar.connected');
    expect(audits).not.toContain('refresh');
    expect(audits).not.toContain('example.test');
  });

  test('state forjado, código recusado ou erro do Google nunca conectam', async () => {
    const guest = await newGuest();
    expect(await comeBack('forged.value', 'ana')).toEndWith('/painel/perfil?google=erro');
    expect(await comeBack(await startState(guest), 'bad-code')).toEndWith('/conta?google=erro');
    const response = await context.request({ method: 'GET', path: `/v1/google-calendar/oauth/callback?error=access_denied&state=${encodeURIComponent(await startState(guest))}`, ip: `callback-${crypto.randomUUID()}` });
    expect(response.headers.get('location')).toEndWith('/conta?google=erro');
    expect(await rowOf(guest)).toBeUndefined();
  });

  test('o state da equipe continua levando ao painel', async () => {
    const started = dataOf<{ url: string }>((await context.request({ method: 'POST', path: '/v1/me/google-calendar/connect', token: owner })).body);
    const state = new URL(started.url).searchParams.get('state') ?? '';
    expect(await comeBack(state, 'dono')).toEndWith('/painel/perfil?google=ok');
  });

  test('trocar de conta Google zera a agenda e os eventos guardados e revoga o acesso antigo', async () => {
    const guest = await newGuest();
    expect(await connect(guest, 'maria')).toEndWith('google=ok');
    const first = await rowOf(guest);
    const { calendarId } = await google.createCalendar({ refreshToken: 'refresh-maria', name: 'x', timeZone: 'America/Sao_Paulo' });
    await database.update(guestGoogleConnections).set({ calendarId }).where(eq(guestGoogleConnections.id, first?.id ?? ''));
    await database.insert(guestGoogleEvents).values({ connectionId: first?.id ?? '', reservationId: crypto.randomUUID(), contentHash: 'abc' });
    expect((await viewOf(guest)).connection?.hasCalendar).toBe(true);

    // The same account again keeps what was sent.
    expect(await connect(guest, 'maria')).toEndWith('google=ok');
    expect((await viewOf(guest)).connection?.hasCalendar).toBe(true);
    expect(google.revoked).not.toContain('refresh-maria');

    expect(await connect(guest, 'joana')).toEndWith('google=ok');
    const after = await rowOf(guest);
    expect(after?.id).toBe(first?.id);
    expect(after?.calendarId).toBeNull();
    expect(after?.accountHint).toBe('j***@example.test');
    expect(await database.select().from(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, first?.id ?? ''))).toHaveLength(0);
    expect(google.revoked).toContain('refresh-maria');
  });

  test('desconectar apaga a agenda no Google, revoga o token e remove as linhas', async () => {
    const guest = await newGuest();
    expect(await connect(guest, 'rita')).toEndWith('google=ok');
    const connection = await rowOf(guest);
    const { calendarId } = await google.createCalendar({ refreshToken: 'refresh-rita', name: 'x', timeZone: 'America/Sao_Paulo' });
    await database.update(guestGoogleConnections).set({ calendarId }).where(eq(guestGoogleConnections.id, connection?.id ?? ''));
    await database.insert(guestGoogleEvents).values({ connectionId: connection?.id ?? '', reservationId: crypto.randomUUID(), contentHash: 'abc' });

    expect((await call(guest, 'DELETE')).status).toBe(204);
    expect(google.calendars.has(calendarId)).toBe(false);
    expect(google.revoked).toContain('refresh-rita');
    expect(await rowOf(guest)).toBeUndefined();
    expect(await database.select().from(guestGoogleEvents).where(eq(guestGoogleEvents.connectionId, connection?.id ?? ''))).toHaveLength(0);
    expect(await viewOf(guest)).toMatchObject({ isAvailable: true, connection: null, waiting: [], failedJobs: [] });
    // Again is harmless.
    expect((await call(guest, 'DELETE')).status).toBe(204);
    const audits = JSON.stringify(await database.select().from(auditEvents).where(and(eq(auditEvents.targetId, connection?.id ?? ''))));
    expect(audits).toContain('guest_google_calendar.disconnected');
  });

  test('o hóspede A nunca vê nem mexe na conexão do hóspede B', async () => {
    const a = await newGuest();
    const b = await newGuest();
    expect(await connect(a, 'alice')).toEndWith('google=ok');
    expect(await connect(b, 'bruno')).toEndWith('google=ok');
    expect((await viewOf(a)).connection?.accountHint).toBe('a***@example.test');
    expect((await viewOf(b)).connection?.accountHint).toBe('b***@example.test');
    expect((await call(a, 'DELETE')).status).toBe(204);
    expect(await rowOf(a)).toBeUndefined();
    expect((await viewOf(b)).connection?.accountHint).toBe('b***@example.test');
    expect(google.revoked).toContain('refresh-alice');
    expect(google.revoked).not.toContain('refresh-bruno');
    // The state names the account that asked: A's state never writes onto B.
    const stateOfA = await startState(a);
    expect(await comeBack(stateOfA, 'carol')).toEndWith('google=ok');
    expect((await viewOf(b)).connection?.accountHint).toBe('b***@example.test');
    expect((await viewOf(a)).connection?.accountHint).toBe('c***@example.test');
  });

  test('o token guardado só abre para a empresa e a conta dele', async () => {
    const a = await newGuest();
    const b = await newGuest();
    expect(await connect(a, 'dora')).toEndWith('google=ok');
    expect(await connect(b, 'eva')).toEndWith('google=ok');
    const rowA = await rowOf(a);
    // Copying A's sealed token onto B's row: the next disconnect of B cannot open it, revokes nothing, and still removes B's rows.
    await database.update(guestGoogleConnections).set({ sealedRefreshToken: rowA?.sealedRefreshToken ?? '' }).where(eq(guestGoogleConnections.guestAccountId, b.id));
    const revokedBefore = google.revoked.length;
    expect((await call(b, 'DELETE')).status).toBe(204);
    expect(google.revoked).toHaveLength(revokedBefore);
    expect(await rowOf(b)).toBeUndefined();
    expect(await rowOf(a)).toBeDefined();
  });

  test('provedor desligado ou chave desligada: 404, e o retorno do Google não conecta', async () => {
    const guest = await newGuest();
    const state = await startState(guest);
    expect((await setSwitch(false)).status).toBe(200);
    expect(await comeBack(state, 'fabio')).toEndWith('/conta?google=erro');
    expect(await rowOf(guest)).toBeUndefined();
    for (const method of ['GET', 'POST', 'DELETE']) expect((await call(guest, method)).status).toBe(404);
    expect((await setSwitch(true)).status).toBe(200);
  });

  test('leitura tem limite folgado; conectar tem o limite duro; desconectar nunca é barrado por ele', async () => {
    const guest = await newGuest();
    for (let index = 0; index < 20; index += 1) expect((await call(guest, 'GET', 'flood-ip')).status).toBe(200);
    for (let index = 0; index < 10; index += 1) expect((await call(guest, 'POST', 'flood-ip')).status).toBe(200);
    expect((await call(guest, 'POST', 'flood-ip')).status).toBe(429);
    expect((await call(guest, 'GET', 'flood-ip')).status).toBe(200);
    expect((await call(guest, 'DELETE', 'flood-ip')).status).toBe(204);
  });

  test('salvar o formulário do Site não desliga a chave', async () => {
    expect((await setSwitch(true)).status).toBe(200);
    const form = dataOf<Record<string, unknown>>((await context.request({ method: 'GET', path: '/v1/settings/site', token: owner })).body);
    expect((await context.request({ method: 'PUT', path: '/v1/settings/site', token: owner, body: { ...form, tagline: 'Frase nova' } })).status).toBe(200);
    expect(dataOf<{ isEnabled: boolean }>((await context.request({ method: 'GET', path: '/v1/company/guest-google-calendar', token: owner })).body).isEnabled).toBe(true);
  });
});

describe('GET /guests/me sem provedor', () => {
  test('provedor none: googleCalendarAvailable é falso mesmo com a chave da empresa ligada', async () => {
    const bare = await createTestContext();
    try {
      const token = await bare.loginAsOwner();
      expect((await bare.request({ method: 'PUT', path: '/v1/company/guest-google-calendar', token, body: { isEnabled: true } })).status).toBe(200);
      const phone = '(00) 95333-7001';
      const cookie = await signUpGuest({ context: bare, slug: SLUG, phone, cpf: buildValidCpf(8299), ip: 'guest-google-none', name: 'Hospede Sem Provedor' });
      const me = dataOf<{ googleCalendarAvailable: boolean }>((await bare.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, ip: 'guest-google-none', headers: { cookie } })).body);
      expect(me.googleCalendarAvailable).toBe(false);
    } finally {
      await bare.stop();
    }
  });
});
