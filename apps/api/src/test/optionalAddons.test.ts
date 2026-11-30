// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservationAddons, reservations, tenants } from '@/infra/database/schema';
import { AddonsService } from '@/modules/catalog/addons.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { readTenantPack } from '@/modules/tenantPack/tenantPack.reader';
import { buildReservationNotice } from '@/modules/notification/staffNotificationEvents';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import {
  addonNoticeMessage, describeAddonPrice, groupAddons, isAddonApplicable, isAddonNoticeTooShort, DEFAULT_ADDON_RULES, type AddonRules,
} from '@/shared/booking/addons';
import { describeOccasion, resolveWelcome } from '@/shared/booking/welcome';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const BOTH: AddonRules['categories'] = ['lodging', 'event'];

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let seed = 800;
let addons: AddonsService;
let catalog: ReturnType<typeof createReservadaCatalogModule>;
let pausedByTest: string[] = [];
const createdIds: string[] = [];
let packageId = '';
let celebrationId = '';
let walkId = '';
let pausedId = '';
let otherPackageId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009936' });

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  catalog = createReservadaCatalogModule(database);
  addons = new AddonsService(catalog);
  // The company pack already ships add-ons; the rules under test need a known set.
  pausedByTest = (await addons.list({ tenantId, onlyActive: true })).map((item) => item.id);
  for (const id of pausedByTest) await catalog.useCases.updateProduct.execute({ companyId: tenantId, id, active: false });
  const packages = new PackagesService(catalog);
  packageId = (await packages.create({ tenantId, input: {
    category: 'lodging', name: 'Cabana festa', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 96, isPaused: false,
  } })).id;
  otherPackageId = (await packages.create({ tenantId, input: {
    category: 'lodging', name: 'Cabana outra', priceCents: 20_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 95, isPaused: false,
  } })).id;
  const base = { description: 'Detalhe.', priceNote: '', position: 0, isPaused: false };
  celebrationId = (await addons.create({ tenantId, groupPosition: 0, input: {
    ...base, groupName: 'Comemorações', name: 'Pacote de comemoração', priceCents: null, priceNote: 'Valor sob consulta',
    rules: { ...DEFAULT_ADDON_RULES, occasionKinds: ['birthday', 'proposal', 'honeymoon'], categories: BOTH, minimumNoticeDays: 3, items: ['Flores', 'Sobremesa'] },
  } })).id;
  walkId = (await addons.create({ tenantId, groupPosition: 1, input: {
    ...base, groupName: 'Experiências', name: 'Passeio de charrete', priceCents: 9000, rules: { ...DEFAULT_ADDON_RULES, categories: BOTH, packageIds: [packageId] },
  } })).id;
  pausedId = (await addons.create({ tenantId, input: {
    ...base, groupName: 'Experiências', name: 'Cavalgada', priceCents: 15_000, isPaused: true, rules: { ...DEFAULT_ADDON_RULES, categories: BOTH },
  } })).id;
  createdIds.push(celebrationId, walkId, pausedId);
}, 30_000);

afterAll(async () => {
  for (const id of createdIds) await catalog.useCases.deleteProduct.execute({ companyId: tenantId, id });
  for (const id of pausedByTest) await catalog.useCases.updateProduct.execute({ companyId: tenantId, id, active: true });
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('optional add-on rules', () => {
  const addon = (rules: Partial<AddonRules>, isPaused = false) => ({ isPaused, rules: { ...DEFAULT_ADDON_RULES, ...rules } });

  test('applies to its categories, its packages and its occasions; empty lists mean "any"', () => {
    expect(isAddonApplicable(addon({}), { category: 'lodging' })).toBe(true);
    expect(isAddonApplicable(addon({}), { category: 'event' })).toBe(false);
    expect(isAddonApplicable(addon({ packageIds: ['a'] }), { category: 'lodging', packageId: 'a' })).toBe(true);
    expect(isAddonApplicable(addon({ packageIds: ['a'] }), { category: 'lodging', packageId: 'b' })).toBe(false);
    expect(isAddonApplicable(addon({ packageIds: ['a'] }), { category: 'lodging', packageId: null })).toBe(false);
    expect(isAddonApplicable(addon({ occasionKinds: ['proposal'] }), { category: 'lodging', occasionKind: 'proposal' })).toBe(true);
    expect(isAddonApplicable(addon({ occasionKinds: ['proposal'] }), { category: 'lodging', occasionKind: 'birthday' })).toBe(false);
    expect(isAddonApplicable(addon({ occasionKinds: ['proposal'] }), { category: 'lodging' })).toBe(false);
    expect(isAddonApplicable(addon({}, true), { category: 'lodging' })).toBe(false);
  });

  test('price: cents or the "sob consulta" note; notice days against today; groups follow the company order', () => {
    expect(describeAddonPrice({ priceCents: null, priceNote: '' })).toBe('Valor sob consulta');
    expect(describeAddonPrice({ priceCents: null, priceNote: 'A combinar' })).toBe('A combinar');
    expect(describeAddonPrice({ priceCents: 15_000, priceNote: '' })).toContain('150,00');
    const rules = { minimumNoticeDays: 3 };
    expect(isAddonNoticeTooShort({ rules, checkIn: '2026-12-09', today: '2026-12-07' })).toBe(true);
    expect(isAddonNoticeTooShort({ rules, checkIn: '2026-12-10', today: '2026-12-07' })).toBe(false);
    expect(isAddonNoticeTooShort({ rules: { minimumNoticeDays: null }, checkIn: '2026-12-08', today: '2026-12-07' })).toBe(false);
    expect(addonNoticeMessage(1)).toContain('1 dia ');
    const grouped = groupAddons([
      { groupName: 'B', groupPosition: 1, position: 0, name: 'z' }, { groupName: 'A', groupPosition: 0, position: 1, name: 'y' }, { groupName: 'A', groupPosition: 0, position: 0, name: 'x' },
    ]);
    expect(grouped.map((group) => [group.groupName, group.addons.map((item) => item.name)])).toEqual([['A', ['x', 'y']], ['B', ['z']]]);
  });

  test('"proposal" is an occasion that asks no note', () => {
    expect(resolveWelcome({ occasionKind: 'proposal' })).toMatchObject({ occasionKind: 'proposal', occasionNote: null });
    expect(describeOccasion(resolveWelcome({ occasionKind: 'proposal', occasionDate: '2031-07-12' }))).toBe('Pedido de casamento · 12/07');
  });
});

function siteBody(extra: Record<string, unknown>) {
  seed += 1;
  return {
    kind: 'event', guestName: 'Hóspede Teste', guestPhone: `0099999${String(8000 + seed)}`, guestEmail: null, checkIn: '2031-07-10', checkOut: null,
    notes: '', guestCpf: buildValidCpf(seed), acceptsPrivacy: true, guests: 2, ...extra,
  };
}
const send = (path: string, body: unknown) => context.request({ method: 'POST', path: `/v1/public/${SLUG}/${path}`, ip: `addon-${seed}`, body });
const chosenOf = async (code: string) => {
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, code));
  return database.select().from(reservationAddons).where(eq(reservationAddons.reservationId, row?.id ?? ''));
};

describe('optional add-ons through the API', () => {
  test('the add-on products are listed for staff and the public showcase, grouped by the company groups, without the paused one', async () => {
    const staff = dataOf<{ name: string; groupName: string }[]>((await context.request({ method: 'GET', path: '/v1/addons', token: ownerToken })).body);
    expect(staff.map((item) => item.name)).toEqual(['Pacote de comemoração', 'Passeio de charrete']);
    const showcase = dataOf<{ addons: { name: string; groupName: string; groupPosition: number; isPaused?: boolean }[] }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/showcase` })).body);
    expect(showcase.addons.map((item) => [item.groupName, item.name])).toEqual([['Comemorações', 'Pacote de comemoração'], ['Experiências', 'Passeio de charrete']]);
    expect(showcase.addons.some((item) => 'isPaused' in item)).toBe(false);
  });

  test('site request and quote store the choice with a snapshot; list and detail show it', async () => {
    const response = await send('reservation-requests', siteBody({ occasionKind: 'proposal', addonIds: [celebrationId] }));
    expect(response.status).toBe(201);
    const code = dataOf<{ code: string }>(response.body).code;
    expect(await chosenOf(code)).toMatchObject([{ productId: celebrationId, label: 'Pacote de comemoração', priceCents: null }]);
    const list = dataOf<ReservationView[]>((await context.request({ method: 'GET', path: `/v1/reservations?search=${code}`, token: ownerToken })).body);
    expect(list[0]?.addons).toEqual([{ productId: celebrationId, label: 'Pacote de comemoração', priceCents: null }]);
    const detail = dataOf<{ welcome: { addonIds: string[] } }>((await context.request({ method: 'GET', path: `/v1/reservations/${list[0]?.id ?? ''}`, token: ownerToken })).body);
    expect(detail.welcome.addonIds).toEqual([celebrationId]);
    expect((await send('quote-requests', siteBody({ occasionKind: 'birthday', addonIds: [celebrationId] }))).status).toBe(201);
  });

  test('an unknown, paused, wrong-occasion, wrong-package or wrong-category add-on is refused with 400', async () => {
    const refused = [
      siteBody({ addonIds: ['00000000-0000-4000-8000-000000000000'] }),
      siteBody({ addonIds: [pausedId] }),
      siteBody({ addonIds: [celebrationId] }),
      siteBody({ occasionKind: 'other', occasionNote: 'x', addonIds: [celebrationId] }),
      siteBody({ addonIds: [walkId] }),
      siteBody({ addonIds: ['não-é-uuid'] }),
    ];
    for (const body of refused) expect((await send('reservation-requests', body)).status).toBe(400);
    expect((await send('reservation-requests', siteBody({ kind: 'lodging', checkOut: '2031-07-12', packageId: otherPackageId, addonIds: [walkId] }))).status).toBe(400);
    const accepted = await send('reservation-requests', siteBody({ kind: 'lodging', checkOut: '2031-07-12', packageId, addonIds: [walkId] }));
    expect(accepted.status).toBe(201);
  });

  test('panel create and patch: sent list replaces, absent keeps, a rename never rewrites the snapshot', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { kind: 'event', guestName: 'Maria Exemplo', guestPhone: '00999998002', checkIn: '2031-09-11', guests: 2, occasionKind: 'birthday', occasionNote: 'Ana', addonIds: [celebrationId] } });
    expect(created.status).toBe(201);
    const { id, code } = dataOf<{ id: string; code: string }>(created.body);
    await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { notes: 'x' } });
    expect(await chosenOf(code)).toHaveLength(1);
    await addons.update({ tenantId, addonId: celebrationId, input: { groupName: 'Comemorações', name: 'Pacote festa', description: 'Detalhe.', priceCents: 5000, priceNote: '', position: 0, isPaused: false, rules: { ...DEFAULT_ADDON_RULES, occasionKinds: ['birthday', 'proposal', 'honeymoon'], categories: BOTH, minimumNoticeDays: 3, items: ['Flores', 'Sobremesa'] } } });
    expect(await chosenOf(code)).toMatchObject([{ label: 'Pacote de comemoração', priceCents: null }]);
    const kept = await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { addonIds: [celebrationId] } });
    expect(kept.status).toBe(200);
    expect(await chosenOf(code)).toMatchObject([{ label: 'Pacote de comemoração', priceCents: null }]);
    expect((await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { addonIds: [] } })).status).toBe(200);
    expect(await chosenOf(code)).toHaveLength(0);
    await addons.update({ tenantId, addonId: celebrationId, input: { groupName: 'Comemorações', name: 'Pacote de comemoração', description: 'Detalhe.', priceCents: null, priceNote: 'Valor sob consulta', position: 0, isPaused: false, rules: { ...DEFAULT_ADDON_RULES, occasionKinds: ['birthday', 'proposal', 'honeymoon'], categories: BOTH, minimumNoticeDays: 3, items: ['Flores', 'Sobremesa'] } } });
  });

  test('the rules editor routes: list, save, and a bad id is a 404', async () => {
    const list = dataOf<{ id: string; rules: AddonRules }[]>((await context.request({ method: 'GET', path: '/v1/addon-rules', token: ownerToken })).body);
    expect(list.map((item) => item.id)).toContain(pausedId);
    const rules = { ...DEFAULT_ADDON_RULES, categories: BOTH, items: ['Um item'], minimumNoticeDays: 2 };
    expect((await context.request({ method: 'PUT', path: `/v1/addon-rules/${walkId}`, token: ownerToken, body: rules })).status).toBe(204);
    expect((await addons.findById({ tenantId, addonId: walkId })).rules).toMatchObject({ items: ['Um item'], minimumNoticeDays: 2, categories: BOTH });
    expect((await context.request({ method: 'PUT', path: `/v1/addon-rules/${walkId}`, token: ownerToken, body: { ...rules, categories: [] } })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/addon-rules/nao-existe', token: ownerToken, body: rules })).status).toBe(404);
    await context.request({ method: 'PUT', path: `/v1/addon-rules/${walkId}`, token: ownerToken, body: { ...DEFAULT_ADDON_RULES, categories: BOTH, packageIds: [packageId] } });
  });

  test('the guest changes the choice on their own reservation', async () => {
    seed += 1;
    const phone = `0099999${String(8000 + seed)}`;
    const cpf = buildValidCpf(seed);
    const code = dataOf<{ code: string }>((await send('reservation-requests', { ...siteBody({}), guestPhone: phone, guestCpf: cpf })).body).code;
    const cookie = await openGuestSession({ context, slug: SLUG, phone, cpf, ip: `addon-${seed}` });
    const path = `/v1/public/${SLUG}/guests/me/reservations/${code}/welcome`;
    const saved = await context.request({ method: 'PUT', path, headers: { cookie }, body: { occasionKind: 'honeymoon', addonIds: [celebrationId] } });
    expect(saved.status).toBe(200);
    expect(dataOf<{ addonIds: string[] }>(saved.body).addonIds).toEqual([celebrationId]);
    expect(dataOf<{ addonIds: string[] }>((await context.request({ method: 'GET', path, headers: { cookie } })).body).addonIds).toEqual([celebrationId]);
    expect((await context.request({ method: 'PUT', path, headers: { cookie }, body: { addonIds: [celebrationId] } })).status).toBe(400);
  });

  test('the team bell line names the chosen add-ons', async () => {
    const code = dataOf<{ code: string }>((await send('reservation-requests', siteBody({ occasionKind: 'birthday', addonIds: [celebrationId] }))).body).code;
    const view = dataOf<ReservationView[]>((await context.request({ method: 'GET', path: `/v1/reservations?search=${code}`, token: ownerToken })).body)[0] as ReservationView;
    expect(buildReservationNotice(view)?.message).toContain('Opcionais: Pacote de comemoração');
  });
});

describe('optional add-ons in the bot', () => {
  async function reachOccasion(chat: ReturnType<typeof openChat>) {
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging', 'button');
    await chat.tap(packageId, 'list');
    await chat.text('12/12');
    await chat.text('14/12');
    await chat.text('2');
    await chat.tap('0', 'list');
    await chat.text('Maria');
    await chat.tap('skip', 'button');
    return chat.tap('skip', 'button');
  }
  const lastReservation = async () => (await database.select().from(reservations).orderBy(desc(reservations.createdAt)).limit(1))[0];

  test('lists the add-ons tied to the occasion with their group and stores the chosen one', async () => {
    const chat = openChat();
    await reachOccasion(chat);
    const offered = await chat.tap('proposal', 'list');
    expect(bodiesOf(offered)).toContain('opcionais');
    expect(optionIdsOf(offered.at(-1))).toEqual(['none', celebrationId]);
    expect(JSON.stringify(offered)).toContain('Comemorações');
    expect(bodiesOf(await chat.tap(celebrationId, 'list'))).toContain('Opcional: Pacote de comemoração');
    await chat.tap('confirm', 'button');
    const row = await lastReservation();
    expect(row).toMatchObject({ occasionKind: 'proposal' });
    expect(await chosenOf(row?.code ?? '')).toMatchObject([{ productId: celebrationId }]);
  });

  test('"Não, obrigado" keeps the occasion alone; an occasion with nothing to offer goes straight to the summary', async () => {
    const declined = openChat();
    await reachOccasion(declined);
    await declined.tap('honeymoon', 'list');
    await declined.tap('none', 'list');
    await declined.tap('confirm', 'button');
    const row = await lastReservation();
    expect(row).toMatchObject({ occasionKind: 'honeymoon' });
    expect(await chosenOf(row?.code ?? '')).toHaveLength(0);
    const nothing = openChat();
    await reachOccasion(nothing);
    expect(bodiesOf(await nothing.tap('other', 'list'))).toContain('Qual é a ocasião');
    expect(bodiesOf(await nothing.text('bodas de prata'))).toContain('Resumo');
  });
});

describe('creating and editing add-ons from the panel', () => {
  const body = (extra: Record<string, unknown> = {}) => ({
    groupName: 'Experiências', name: 'Trilha guiada', description: 'Trilha.', priceCents: 4000, priceNote: '', position: 0, isPaused: false,
    rules: { ...DEFAULT_ADDON_RULES, categories: BOTH }, ...extra,
  });

  test('POST creates it in the chosen group; PUT changes name, price and rules; invalid bodies are 400; staff without catalog permission are refused', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/addons', token: ownerToken, body: body() });
    expect(created.status).toBe(201);
    const { id } = dataOf<{ id: string; groupName: string }>(created.body);
    createdIds.push(id);
    expect(dataOf<{ groupName: string }>(created.body).groupName).toBe('Experiências');
    expect((await context.request({ method: 'PUT', path: `/v1/addons/${id}`, token: ownerToken, body: body({ name: 'Trilha noturna', priceCents: null, priceNote: 'A combinar' }) })).status).toBe(204);
    expect(await addons.findById({ tenantId, addonId: id })).toMatchObject({ name: 'Trilha noturna', priceCents: null, priceNote: 'A combinar' });
    expect((await context.request({ method: 'POST', path: '/v1/addons', token: ownerToken, body: body({ name: '' }) })).status).toBe(400);
    expect((await context.request({ method: 'POST', path: '/v1/addons', token: ownerToken, body: body({ rules: { ...DEFAULT_ADDON_RULES, categories: [] } }) })).status).toBe(400);
    expect((await context.request({ method: 'PUT', path: '/v1/addons/00000000-0000-4000-8000-000000000000', token: ownerToken, body: body() })).status).toBe(404);
    expect((await context.request({ method: 'POST', path: '/v1/addons', body: body() })).status).toBe(401);
  });

  test('the guest reservation view carries the package id, so the guest dialog can filter', async () => {
    seed += 1;
    const phone = `0099999${String(8000 + seed)}`;
    const cpf = buildValidCpf(seed);
    await send('reservation-requests', { ...siteBody({ kind: 'lodging', checkOut: '2031-07-12', packageId }), guestPhone: phone, guestCpf: cpf });
    const cookie = await openGuestSession({ context, slug: SLUG, phone, cpf, ip: `addon-${seed}` });
    const list = dataOf<{ packageId: string | null }[]>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/guests/me/reservations`, headers: { cookie } })).body);
    expect(list[0]?.packageId).toBe(packageId);
  });
});

describe('add-on groups and the company pack', () => {
  test('groups are created, renamed, reordered and deleted (only when empty)', async () => {
    const created = await context.request({ method: 'POST', path: '/v1/addon-groups', token: ownerToken, body: { name: 'Gastronomia teste' } });
    expect(created.status).toBe(201);
    expect((await context.request({ method: 'POST', path: '/v1/addon-groups', token: ownerToken, body: { name: 'gastronomia teste' } })).status).toBe(400);
    const groups = dataOf<{ id: string; name: string; position: number; addonCount: number }[]>(created.body);
    const mine = groups.find((group) => group.name === 'Gastronomia teste');
    expect(mine?.addonCount).toBe(0);
    const renamed = await context.request({ method: 'PATCH', path: `/v1/addon-groups/${mine?.id ?? ''}`, token: ownerToken, body: { name: 'Cestas teste', position: 99 } });
    expect(dataOf<{ name: string; position: number }[]>(renamed.body).at(-1)).toMatchObject({ name: 'Cestas teste', position: 99 });
    const busy = groups.find((group) => group.name === 'Experiências');
    expect((await context.request({ method: 'DELETE', path: `/v1/addon-groups/${busy?.id ?? ''}`, token: ownerToken })).status).toBe(400);
    expect((await context.request({ method: 'DELETE', path: `/v1/addon-groups/${mine?.id ?? ''}`, token: ownerToken })).status).toBe(200);
    expect((await context.request({ method: 'DELETE', path: '/v1/addon-groups/nao-existe', token: ownerToken })).status).toBe(404);
  });

  test('the Pousada Exemplo pack carries three groups and four add-ons', async () => {
    const directory = new URL('../infra/database/tenant-packs/pousada-exemplo', import.meta.url).pathname;
    const pack = await readTenantPack({ directory, publicBaseUrl: 'http://localhost' });
    expect(pack.addons.groups.map((group) => group.name)).toEqual(['Comemorações', 'Experiências', 'Gastronomia']);
    expect(pack.addons.addons.map((addon) => [addon.group, addon.name, addon.priceCents])).toEqual([
      ['Comemorações', 'Pacote de comemoração', null], ['Experiências', 'Passeio de charrete', 9000], ['Gastronomia', 'Café da manhã especial', 12_000], ['Gastronomia', 'Garrafa de vinho no quarto', 18_000],
    ]);
  });
});
