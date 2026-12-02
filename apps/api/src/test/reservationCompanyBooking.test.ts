// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservationCompanions, reservations } from '@/infra/database/schema';
import type { CnpjFetch } from '@/modules/reservations/cnpjLookup.service';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const CNPJ = '11222333000181';
const FICTIONAL_COMPANY = {
  razao_social: 'Empresa Exemplo Ltda', nome_fantasia: 'Exemplo Eventos', descricao_situacao_cadastral: 'ATIVA',
  cep: 12345678, logradouro: 'Rua das Flores', numero: '10', complemento: '', bairro: 'Centro', municipio: 'Cidade Exemplo', uf: 'SP',
};
const COMPANION_CPF = buildValidCpf(900);
const COMPANION_RG = 'MG-12.345.678';
const maskedCpf = (cpf: string): string => `•••.•••.•${cpf[7]}${cpf[8]}-${cpf.slice(9)}`;
const INACTIVE_CNPJ = '22333444000181';
const ADULT = { name: 'MARTA da SILVA', ageGroup: 'adult', document: COMPANION_CPF, phone: '(00) 99999-1234' };
const CHILD = { name: 'davi exemplo', ageGroup: 'child', childAge: 6, document: COMPANION_RG };

type CompanionBody = { id: string; name: string; ageGroup: string; documentKind: string | null; documentMasked: string | null; phone: string | null; phoneFormatted: string | null };
type ReservationDetail = {
  id: string; guestName: string; billingKind: string; companionsCount: number; companionDocumentsMasked: string[]; companions: CompanionBody[];
  company: { cnpj: string; cnpjFormatted: string; legalName: string; tradeName: string; cnpjStatus: string | null; isCnpjVerified: boolean } | null;
  history: { action: string; metadata: Record<string, unknown> }[];
};

let context: TestContext;
let ownerToken: string;
let seed = 4000;
let lookupAnswer: () => Promise<Response> = async () => Response.json(FICTIONAL_COMPANY);
let lookupCalls = 0;
const stubbedFetch: CnpjFetch = async () => {
  lookupCalls += 1;
  return lookupAnswer();
};

beforeAll(async () => {
  context = await createTestContext({ cnpjFetch: stubbedFetch });
  ownerToken = await context.loginAsOwner();
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

function bookingBody(extra: Record<string, unknown>, guests = 4) {
  seed += 1;
  return {
    kind: 'event', guestName: 'JOÃO da SILVA', guestPhone: `0099999${String(1000 + seed)}`, guestEmail: null, checkIn: '2031-05-10', checkOut: null,
    adults: guests - 1, children: 1, childrenAges: [6], notes: '', guestCpf: buildValidCpf(seed), acceptsPrivacy: true, ...extra,
  };
}

const book = (extra: Record<string, unknown>, guests = 4) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `company-${seed + 1}`, body: bookingBody(extra, guests) });
const detailOf = async (code: string): Promise<ReservationDetail> => {
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
  return dataOf<ReservationDetail>((await context.request({ method: 'GET', path: `/v1/reservations/${row?.id ?? ''}`, token: ownerToken })).body);
};
const errorOf = (response: { body: Record<string, unknown> }) => response.body['error'] as { code: string; message: string; details?: { path?: string; message: string }[] };

async function bookCompany(params: { readonly companions?: unknown[]; readonly guests?: number } = {}) {
  const response = await book({ billing: { kind: 'company', cnpj: '11.222.333/0001-81' }, companions: params.companions ?? [ADULT, CHILD] }, params.guests ?? 4);
  expect(response.status).toBe(201);
  return dataOf<{ code: string }>(response.body).code;
}

describe('booking on behalf of a company', () => {
  test('the lookup fills the company; staff sees the trade name, the formatted CNPJ, verified, and companions with masked documents only', async () => {
    const code = await bookCompany();
    const detail = await detailOf(code);
    expect(detail.billingKind).toBe('company');
    expect(detail.company).toMatchObject({ cnpj: CNPJ, cnpjFormatted: '11.222.333/0001-81', legalName: 'Empresa Exemplo Ltda', tradeName: 'Exemplo Eventos', cnpjStatus: 'ATIVA', isCnpjVerified: true });
    expect(detail.guestName).toBe('João da Silva');
    expect(detail.companions.map((companion) => companion.name)).toEqual(['Marta da Silva', 'Davi Exemplo']);
    expect(detail.companions[0]).toMatchObject({ documentKind: 'cpf', documentMasked: maskedCpf(COMPANION_CPF), phoneFormatted: '(00) 99999-1234' });
    expect(detail.companions[1]).toMatchObject({ documentKind: 'rg', phone: null });
    expect(detail.companions[1]?.documentMasked).toContain('•');
    const payload = JSON.stringify(detail);
    expect(payload).not.toContain(COMPANION_CPF);
    expect(payload).not.toContain(COMPANION_RG);
    expect(payload).not.toContain('MG-12');
    expect(detail.companionDocumentsMasked).toHaveLength(2);
  });

  test('a registration that is not ATIVA is refused and nothing is saved', async () => {
    lookupAnswer = async () => Response.json({ ...FICTIONAL_COMPANY, descricao_situacao_cadastral: 'BAIXADA' });
    const before = (await database.select().from(reservations)).length;
    const response = await book({ billing: { kind: 'company', cnpj: INACTIVE_CNPJ }, companions: [] });
    lookupAnswer = async () => Response.json(FICTIONAL_COMPANY);
    expect(response.status).toBe(422);
    expect(errorOf(response).code).toBe('COMPANY_CNPJ_NOT_ACTIVE');
    expect((await database.select().from(reservations)).length).toBe(before);
  });

  test('when the lookup is down the legal name is required and the booking is stored as not verified', async () => {
    lookupAnswer = async () => { throw new TypeError('fetch failed'); };
    const cnpj = '11444777000161';
    const withoutName = await book({ billing: { kind: 'company', cnpj }, companions: [] });
    expect(withoutName.status).toBe(400);
    expect(errorOf(withoutName).details?.[0]?.path).toBe('billing.legalName');
    const manual = await book({ billing: { kind: 'company', cnpj, legalName: 'razão manual LTDA' }, companions: [] });
    lookupAnswer = async () => Response.json(FICTIONAL_COMPANY);
    expect(manual.status).toBe(201);
    const detail = await detailOf(dataOf<{ code: string }>(manual.body).code);
    expect(detail.company).toMatchObject({ legalName: 'razão manual LTDA', tradeName: 'razão manual LTDA', cnpjStatus: null, isCnpjVerified: false });
  });

  test('an invalid CNPJ never reaches the lookup', async () => {
    const calls = lookupCalls;
    const response = await book({ billing: { kind: 'company', cnpj: '11.222.333/0001-82' } });
    expect(response.status).toBe(400);
    expect(lookupCalls).toBe(calls);
  });

  test('every companion needs a document, children included, and adults a mobile phone, all reported at once', async () => {
    const response = await book({ billing: { kind: 'company', cnpj: CNPJ }, companions: [{ name: 'Marta Exemplo', ageGroup: 'adult' }, { name: 'Davi Exemplo', ageGroup: 'child', childAge: 4 }] });
    expect(response.status).toBe(400);
    const paths = (errorOf(response).details ?? []).map((detail) => detail.path);
    expect(paths).toEqual(['companions.0.document', 'companions.0.phone', 'companions.1.document']);
    for (const companions of [
      [{ ...ADULT, phone: '(00) 3333-1234' }], [{ ...ADULT, document: '529.982.247-26' }], [{ ...ADULT, document: 'AB' }], [{ ...CHILD, document: '•••.•••.•47-25' }],
    ]) expect((await book({ billing: { kind: 'company', cnpj: CNPJ }, companions })).status).toBe(400);
    const childWithoutPhone = await book({ billing: { kind: 'company', cnpj: CNPJ }, companions: [CHILD] });
    expect(childWithoutPhone.status).toBe(201);
  });

  test('a personal booking keeps companions as before: no document, no phone, even when sent', async () => {
    const response = await book({ companions: [ADULT, { name: 'Davi Exemplo', ageGroup: 'child', childAge: 5 }] });
    expect(response.status).toBe(201);
    const detail = await detailOf(dataOf<{ code: string }>(response.body).code);
    expect(detail.billingKind).toBe('person');
    expect(detail.company).toBeNull();
    expect(detail.companions.map((companion) => [companion.documentKind, companion.documentMasked, companion.phone])).toEqual([[null, null, null], [null, null, null]]);
    const [stored] = await database.select().from(reservationCompanions).where(eq(reservationCompanions.reservationId, detail.id));
    expect(stored?.documentValue).toBeNull();
    const plain = await book({});
    expect(plain.status).toBe(201);
  });

  test('companions in the request cannot exceed the head count minus the booker', async () => {
    const response = await book({ companions: [ADULT, ADULT, ADULT] }, 3);
    expect(response.status).toBe(400);
    expect(errorOf(response).code).toBe('COMPANIONS_LIMIT_EXCEEDED');
  });
});

describe('editing companions of a company booking', () => {
  async function bookCompanyAsGuest() {
    const phone = `0099999${String(1000 + (seed += 1))}`;
    const cpf = buildValidCpf(seed);
    const response = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `edit-${seed}`,
      body: { ...bookingBody({ billing: { kind: 'company', cnpj: CNPJ }, companions: [ADULT, CHILD] }), guestPhone: phone, guestCpf: cpf },
    });
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    const cookie = await openGuestSession({ context, slug: SLUG, phone, cpf, ip: `edit-${seed}` });
    return { code, cookie, path: `/v1/public/${SLUG}/guests/me/reservations/${code}/companions` };
  }

  test('a guest keeps a stored document by sending the id without it; the new rules still apply', async () => {
    const booked = await bookCompanyAsGuest();
    const current = dataOf<CompanionBody[]>((await context.request({ method: 'GET', path: booked.path, headers: { cookie: booked.cookie } })).body);
    expect(JSON.stringify(current)).not.toContain(COMPANION_CPF);
    const kept = await context.request({ method: 'PUT', path: booked.path, headers: { cookie: booked.cookie }, body: { companions: [
      { id: current[0]?.id, name: 'Marta da Silva', ageGroup: 'adult', phone: '(00) 99999-1234' },
      { id: current[1]?.id, name: 'Davi Exemplo', ageGroup: 'child', childAge: 7 },
    ] } });
    expect(kept.status).toBe(200);
    const detail = await detailOf(booked.code);
    expect(detail.companions[0]?.documentKind).toBe('cpf');
    const [stored] = await database.select().from(reservationCompanions).where(eq(reservationCompanions.reservationId, detail.id));
    expect(stored?.documentValue).toBe(COMPANION_CPF);
    const missingDocument = await context.request({ method: 'PUT', path: booked.path, headers: { cookie: booked.cookie }, body: { companions: [{ name: 'Outra Pessoa', ageGroup: 'child', childAge: 3 }] } });
    expect(missingDocument.status).toBe(400);
    expect(errorOf(missingDocument).details?.[0]?.path).toBe('companions.0.document');
  });

  test('BOLA: another guest and staff-less callers cannot read or change the list', async () => {
    const mine = await bookCompanyAsGuest();
    const other = await bookCompanyAsGuest();
    expect((await context.request({ method: 'GET', path: mine.path, headers: { cookie: other.cookie } })).status).toBe(404);
    expect((await context.request({ method: 'PUT', path: mine.path, headers: { cookie: other.cookie }, body: { companions: [] } })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: mine.path })).status).toBe(401);
  });

  test('staff sees the same masked values and the audit trail has no document or phone', async () => {
    const booked = await bookCompanyAsGuest();
    const detail = await detailOf(booked.code);
    const response = await context.request({ method: 'PUT', path: `/v1/reservations/${detail.id}/companions`, token: ownerToken, body: { companions: [
      { id: detail.companions[0]?.id, name: 'Marta da Silva', ageGroup: 'adult', phone: '(00) 98888-7777' },
    ] } });
    expect(response.status).toBe(200);
    const audited = await detailOf(booked.code);
    expect(JSON.stringify(audited.history)).not.toContain(COMPANION_CPF);
    expect(JSON.stringify(audited.history)).not.toContain('98888');
    expect(audited.history.filter((entry) => entry.action === 'reservation.companions_changed').at(-1)?.metadata).toEqual({ previousCount: 2, count: 1 });
  });
});

describe('list, export and customer record', () => {
  test('the list filters company bookings and the export carries company fields and masked documents only', async () => {
    const code = await bookCompany({ companions: [ADULT] });
    const companies = dataOf<{ code: string; billingKind: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?billing=company&perPage=100', token: ownerToken })).body);
    expect(companies.length).toBeGreaterThan(0);
    expect(companies.every((item) => item.billingKind === 'company')).toBe(true);
    const people = dataOf<{ billingKind: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?billing=person&perPage=100', token: ownerToken })).body);
    expect(people.every((item) => item.billingKind === 'person')).toBe(true);
    const byName = dataOf<{ code: string }[]>((await context.request({ method: 'GET', path: '/v1/reservations?search=Exemplo%20Eventos&perPage=100', token: ownerToken })).body);
    expect(byName.some((item) => item.code === code)).toBe(true);
    const csv = await context.application.router.handle(new Request('http://localhost/v1/exports/reservations?format=csv&scope=all&billing=company', { headers: { authorization: `Bearer ${ownerToken}` } }), '127.0.0.1');
    const text = await csv!.text();
    expect(text).toContain('Exemplo Eventos');
    expect(text).toContain('11.222.333/0001-81');
    expect(text).toContain('Documentos dos acompanhantes');
    expect(text).toContain(maskedCpf(COMPANION_CPF));
    expect(text).not.toContain(COMPANION_CPF);
  });

  test('the customer record shows the company on the reservation', async () => {
    const phone = `0099999${String(1000 + (seed += 1))}`;
    const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `record-${seed}`, body: { ...bookingBody({ billing: { kind: 'company', cnpj: CNPJ }, companions: [] }), guestPhone: phone } });
    expect(response.status).toBe(201);
    const found = dataOf<{ id: string }[]>((await context.request({ method: 'GET', path: `/v1/clients/list?search=${encodeURIComponent(phone.slice(2))}`, token: ownerToken })).body);
    const record = await context.request({ method: 'GET', path: `/v1/clients/customers/${found[0]?.id ?? ''}/reservations`, token: ownerToken });
    expect(dataOf<{ companyTradeName: string | null }[]>(record.body).map((row) => row.companyTradeName)).toEqual(['Exemplo Eventos']);
  });
});

describe('company lookup route', () => {
  test('answers the company for a valid CNPJ, refuses an invalid one, and says unavailable when the lookup is down', async () => {
    const found = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/company-lookup/11.222.333%2F0001-81`, ip: 'lookup-1' });
    expect(found.status).toBe(200);
    expect(dataOf<{ status: string; tradeName: string; isActive: boolean; cnpjFormatted: string }>(found.body)).toMatchObject({ status: 'found', tradeName: 'Exemplo Eventos', isActive: true, cnpjFormatted: '11.222.333/0001-81' });
    expect((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/company-lookup/11222333000182`, ip: 'lookup-1' })).status).toBe(400);
    lookupAnswer = async () => { throw new TypeError('fetch failed'); };
    const unavailable = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/company-lookup/11444777000161`, ip: 'lookup-2' });
    lookupAnswer = async () => Response.json(FICTIONAL_COMPANY);
    expect(dataOf<{ status: string }>(unavailable.body).status).toBe('unavailable');
  });
});

describe('names are normalized at the boundary', () => {
  test('sign-up, table booking and panel edit store the title-cased name', async () => {
    const signUp = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/guests`, ip: 'names-1',
      body: { name: 'MARIA  das dores', phone: '0099999 6001', cpf: buildValidCpf(6001), email: 'maria.nomes@exemplo.test', password: 'Senha-forte-2031' },
    });
    expect(signUp.status).toBe(201);
    const cookie = (signUp.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    expect(dataOf<{ name: string }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me`, headers: { cookie } })).body).name).toBe('Maria das Dores');
    const code = await bookCompany({ companions: [] });
    const detail = await detailOf(code);
    const patched = await context.request({ method: 'PATCH', path: `/v1/reservations/${detail.id}`, token: ownerToken, body: { guestName: 'carlos DE souza' } });
    expect(dataOf<{ guestName: string }>(patched.body).guestName).toBe('Carlos de Souza');
  });
});
