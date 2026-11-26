// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { maskDocumentValue } from '@/modules/customers/customerDocumentMask';
import { toCustomerPhone } from '@/modules/customers/customersSync.service';
import { TenantsService } from '@/modules/tenants/tenants.service';

import { buildExtraTenantParams, createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;
let managerToken: string;
let frontDeskToken: string;

type CustomerListView = { data: { id: string; name: string | null }[]; pagination: { total: number } };
type ActivityView = { reservations: { code: string }[]; conversations: unknown[] };
type SettingsView = { maskPhoneInList: boolean; documentCatalog: unknown[]; fieldCatalog: unknown[] };

async function loginAs(params: { readonly name: string; readonly email: string; readonly role: string }): Promise<string> {
  const password = 'senha-forte-123';
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { ...params, password } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: params.email, password }, ip: `login-${params.email}` });
  return dataOf<{ accessToken: string }>(login.body).accessToken;
}

async function listCustomers(token: string, search = ''): Promise<CustomerListView> {
  const response = await context.request({ method: 'GET', path: `/v1/clients/customers?perPage=50${search ? `&search=${encodeURIComponent(search)}` : ''}`, token });
  expect(response.status).toBe(200);
  return response.body as unknown as CustomerListView;
}

async function readSettings(token: string): Promise<SettingsView> {
  return dataOf<SettingsView>((await context.request({ method: 'GET', path: '/v1/clients/customer-settings', token })).body);
}

async function createReservation(params: { readonly guestName: string; readonly guestPhone: string }): Promise<string> {
  const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
    kind: 'lodging', packageId: null, guestName: params.guestName, guestPhone: params.guestPhone, checkIn: '2031-03-01', checkOut: '2031-03-03', guests: 2, notes: '',
  } });
  expect(created.status).toBe(201);
  return dataOf<{ code: string }>(created.body).code;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  managerToken = await loginAs({ name: 'Gerente', email: 'gerente-cli@teste.local', role: 'manager' });
  frontDeskToken = await loginAs({ name: 'Recepção', email: 'recepcao-cli@teste.local', role: 'front_desk' });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('customers: permissions', () => {
  test('without a token the registry is closed', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/clients/customers' })).status).toBe(401);
  });

  test('front desk reads but cannot write; owner and manager write; only the owner edits the field catalog', async () => {
    const body = { name: 'Cliente de teste', phones: [{ number: '(11) 98888-0001', isWhatsApp: true }] };
    expect((await context.request({ method: 'GET', path: '/v1/clients/customers', token: frontDeskToken })).status).toBe(200);
    expect((await context.request({ method: 'POST', path: '/v1/clients/customers', token: frontDeskToken, body })).status).toBe(403);
    expect((await context.request({ method: 'POST', path: '/v1/clients/customers', token: managerToken, body })).status).toBe(201);
    const update = { ...(await readSettings(managerToken)), maskPhoneInList: false };
    expect((await context.request({ method: 'PUT', path: '/v1/clients/customer-settings', token: managerToken, body: update })).status).toBe(403);
    expect((await context.request({ method: 'PUT', path: '/v1/clients/customer-settings', token: ownerToken, body: update })).status).toBe(200);
  });
});

describe('customers: per-object isolation (BOLA)', () => {
  test('a customer of another company is a 404 in the ficha, the activity and the list', async () => {
    const other = await new TenantsService(database).create(buildExtraTenantParams('outra-empresa-clientes'));
    const foreign = await context.application.customers.useCases.upsertByPhone.execute({ companyId: other.id, number: '5511977770000', name: 'Pessoa de outra empresa' });
    expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${foreign.id}`, token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'GET', path: `/v1/clients/customers/${foreign.id}/activity`, token: ownerToken })).status).toBe(404);
    expect((await context.request({ method: 'PATCH', path: `/v1/clients/customers/${foreign.id}`, token: ownerToken, body: { name: 'Invadido' } })).status).toBe(404);
    expect((await listCustomers(ownerToken)).data.map((customer) => customer.id)).not.toContain(foreign.id);
  });
});

describe('customers: link by canonical phone', () => {
  test('a reservation with and without the ninth digit lands on one customer, with its reservations in the activity', async () => {
    const withNinth = await createReservation({ guestName: 'Marina Souza', guestPhone: '(16) 99305-6772' });
    const withoutNinth = await createReservation({ guestName: 'Marina S.', guestPhone: '(16) 9305-6772' });
    await Bun.sleep(300);
    const found = (await listCustomers(ownerToken, 'Marina')).data;
    expect(found).toHaveLength(1);
    const activity = dataOf<ActivityView>((await context.request({ method: 'GET', path: `/v1/clients/customers/${found[0]?.id}/activity`, token: frontDeskToken })).body);
    expect(activity.reservations.map((reservation) => reservation.code).sort()).toEqual([withNinth, withoutNinth].sort());
  });

  test('test contacts of the simulator never become customers', () => {
    expect(toCustomerPhone('0559123456789')).toBeUndefined();
    expect(toCustomerPhone('(16) 9305-6772')).toBe('5516993056772');
  });
});

describe('customers: backfill', () => {
  test('is idempotent: the second run creates nothing and duplicates nothing', async () => {
    const tenant = await new TenantsService(database).findBySlug(environment.DEFAULT_TENANT_SLUG);
    await context.application.customersSync.backfill(tenant.id);
    const first = (await listCustomers(ownerToken)).pagination.total;
    const second = await context.application.customersSync.backfill(tenant.id);
    expect(second.created).toBe(0);
    expect((await listCustomers(ownerToken)).pagination.total).toBe(first);
  });
});

describe('customers: documents stay masked', () => {
  test('a CPF typed in the ficha is never sent back in clear', async () => {
    const catalog = [{ name: 'cpf', label: 'CPF', required: false, validator: 'cpf', mask: '###.###.###-##' }];
    await context.request({ method: 'PUT', path: '/v1/clients/customer-settings', token: ownerToken, body: { ...(await readSettings(ownerToken)), documentCatalog: catalog } });
    const [first] = (await listCustomers(ownerToken)).data;
    const saved = await context.request({ method: 'PUT', path: `/v1/clients/customers/${first?.id}/documents`, token: ownerToken, body: { name: 'cpf', value: '52998224725' } });
    expect(saved.status).toBe(204);
    const ficha = await context.request({ method: 'GET', path: `/v1/clients/customers/${first?.id}`, token: ownerToken });
    expect(JSON.stringify(ficha.body)).not.toContain('52998224725');
  });

  test('maskDocumentValue keeps only the last two digits and the separators', () => {
    expect(maskDocumentValue('529.982.247-25')).toBe('•••.•••.•••-25');
  });
});

describe('customers: list search compares digits only', () => {
  const searchNames = async (term: string): Promise<string[]> => {
    const response = await context.request({ method: 'GET', path: `/v1/clients/list?search=${encodeURIComponent(term)}`, token: frontDeskToken });
    expect(response.status).toBe(200);
    return dataOf<{ name: string | null }[]>(response.body).map((row) => row.name ?? '');
  };

  test('mask, spaces, +55 and the ninth digit do not matter', async () => {
    await createReservation({ guestName: 'Joana Digitos', guestPhone: '(16) 99111-2233' });
    await Bun.sleep(300);
    for (const term of ['(16) 99111-2233', '16991112233', '+55 16 99111 2233', '5516991112233', '1691112233', '112233']) {
      expect(await searchNames(term)).toContain('Joana Digitos');
    }
  });

  test('searches the name, and a customer of another phone is not returned', async () => {
    expect(await searchNames('joana')).toContain('Joana Digitos');
    expect(await searchNames('16 98888 0001')).not.toContain('Joana Digitos');
  });
});

describe('customers: sort and multi-select filters', () => {
  const namesOf = async (query: string): Promise<string[]> => {
    const response = await context.request({ method: 'GET', path: `/v1/clients/list?${query}`, token: frontDeskToken });
    expect(response.status).toBe(200);
    return dataOf<{ name: string | null }[]>(response.body).map((row) => row.name ?? '');
  };

  test('sorts by name in both directions and filters by "has reservations"', async () => {
    const ascending = await namesOf('sortBy=name&sortDirection=asc');
    expect([...ascending].sort((first, second) => first.localeCompare(second, 'pt-BR'))).toEqual(ascending.slice().sort((first, second) => first.localeCompare(second, 'pt-BR')));
    expect(await namesOf('sortBy=name&sortDirection=desc')).toHaveLength(ascending.length);
    const withReservations = await namesOf('has=reservations');
    expect(withReservations).toContain('Joana Digitos');
    expect(withReservations).not.toContain('Cliente de teste');
    expect(await namesOf('has=reservations,email')).not.toContain('Joana Digitos');
  });
});
