// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { auditEvents, tenants } from '@/infra/database/schema';
import { updateBeds24RoomContent } from '@/modules/channels/beds24RoomCreator';
import { buildRoomTexts, DESCRIPTION_MAXIMUM_LENGTH } from '@/modules/channels/beds24RoomContent';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { EMPTY_PACKAGE_DETAILS } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { createFakeChannel, type FakeChannel } from './fakeChannelPort';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const source = { name: 'Chalé Alvorada', description: 'Chalé de frente para a serra.', includes: 'Café da manhã\nRoupa de cama', notes: '', details: EMPTY_PACKAGE_DETAILS };

describe('room texts from a package', () => {
  test('description, amenities, inclusions and notes become lines of the content; the name is the headline', () => {
    const details = { ...EMPTY_PACKAGE_DETAILS, content: { ...EMPTY_PACKAGE_DETAILS.content, amenities: [{ icon: 'wifi' as const, label: 'Wi-Fi' }], notes: [{ title: 'Pets', text: 'Aceitamos pets pequenos' }] } };
    const texts = buildRoomTexts({ ...source, details });
    expect(texts.displayName).toBe('Chalé Alvorada');
    expect(texts.contentHeadline).toBe('Chalé Alvorada');
    expect(texts.roomDescription).toBe('Chalé de frente para a serra.');
    expect(texts.contentDescription).toContain('O que tem\n- Wi-Fi');
    expect(texts.contentDescription).toContain('Está incluso\n- Café da manhã\n- Roupa de cama');
    expect(texts.contentDescription).toContain('Bom saber\n- Pets: Aceitamos pets pequenos');
  });

  test('a package with no text still gets its name, and long text is cut at a line end', () => {
    expect(buildRoomTexts({ ...source, description: '', includes: '' }).contentDescription).toBe('Chalé Alvorada');
    const long = buildRoomTexts({ ...source, description: Array.from({ length: 400 }, (_, index) => `linha ${index} com algum texto`).join('\n') });
    expect(long.contentDescription.length).toBeLessThanOrEqual(DESCRIPTION_MAXIMUM_LENGTH);
    expect(long.roomDescription.length).toBeLessThanOrEqual(500);
    expect(long.contentHeadline.length).toBeLessThanOrEqual(50);
  });

  test('the Beds24 call updates the room by id with the texts in Portuguese', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const providerFetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/authentication/token')) return Response.json({ token: 'short' });
      calls.push({ url, body: JSON.parse(String(init?.body)) });
      return Response.json([{ success: true }]);
    }) as unknown as typeof fetch;
    await updateBeds24RoomContent({ refreshToken: 'r', propertyId: 7, providerFetch, rooms: [{ externalRoomId: '769508', texts: buildRoomTexts(source) }] });
    const body = calls[0]?.body as { id: number; roomTypes: { id: number; texts: { language: string; displayName: string }[] }[] }[];
    expect(body[0]?.id).toBe(7);
    expect(body[0]?.roomTypes[0]?.id).toBe(769_508);
    expect(body[0]?.roomTypes[0]?.texts[0]).toMatchObject({ language: 'pt', displayName: 'Chalé Alvorada' });
  });
});

describe('send the room texts', () => {
  const fake: FakeChannel = createFakeChannel();
  let context: TestContext;
  let ownerToken = '';
  let tenantId = '';
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    context = await createTestContext({ channelProviderFactory: fake.factory, channelRoomCreator: fake.roomCreator, channelContentSender: fake.contentSender });
    ownerToken = await context.loginAsOwner();
    const [tenant] = await database.select({ id: tenants.id }).from(tenants);
    tenantId = tenant?.id ?? '';
    const packages = new PackagesService(createReservadaCatalogModule(database));
    const input = { priceCents: 40_000, priceNote: '', includes: 'Café', capacity: '4', notes: '', position: 0, isPaused: false } as const;
    ids['linked'] = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Texto', category: 'lodging', description: 'Vista para a serra' } })).id;
    ids['unlinked'] = (await packages.create({ tenantId, input: { ...input, name: 'Chalé Sem Quarto', category: 'lodging' } })).id;
    await context.request({ method: 'PUT', path: '/v1/channels/connection', token: ownerToken, body: { propertyId: 372_435, refreshToken: 'refresh-token-for-tests-0123456789abcdef' } });
    await context.request({ method: 'PUT', path: '/v1/channels/links', token: ownerToken, body: { links: [{ packageId: ids['linked'], externalRoomId: '1001' }] } });
  }, HOOK_TIMEOUT_MILLISECONDS);

  afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

  test('only linked units are sent, the rest are counted, and the audit keeps counts only', async () => {
    const response = await context.request({ method: 'POST', path: '/v1/channels/rooms/content', token: ownerToken });
    expect(response.status).toBe(200);
    const outcome = dataOf<{ sentCount: number; skippedCount: number }>(response.body);
    expect(outcome.sentCount).toBe(1);
    expect(outcome.skippedCount).toBeGreaterThanOrEqual(1);
    const sent = fake.contentSent.at(-1) ?? [];
    expect(sent).toHaveLength(1);
    expect(sent[0]?.externalRoomId).toBe('1001');
    expect(sent[0]?.texts.contentDescription).toContain('Vista para a serra');
    const audit = await database.select().from(auditEvents).where(eq(auditEvents.action, 'channel_connection.room_content_sent'));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.metadata)).not.toContain('Vista');
  });

  test('the owner only: a request without a token is refused', async () => {
    expect((await context.request({ method: 'POST', path: '/v1/channels/rooms/content' })).status).toBe(401);
  });
});
