// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { MIGRATIONS_FOLDER } from '@/infra/database/migrate';
import { channelConnections, channelRoomLinks, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { createChannelConnectionVault } from '@/modules/channels/channelConnectionVault';

import { createFakeChannel, type FakeChannel } from './fakeChannelPort';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(60_000);

const REFRESH_TOKEN = 'refresh-token-for-tests-0123456789abcdef';
const fake: FakeChannel = createFakeChannel();
let context: TestContext;

beforeAll(async () => { context = await createTestContext({ channelProviderFactory: fake.factory }); }, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

// The rollback written in the header of the migration, as the operator would run it: it is what brings the previous shape back here.
function rollbackStatements(file: string): string[] {
  const block = file.slice(file.indexOf('-- ROLLBACK')).split('\n').filter((line) => line.startsWith('--   ') && !line.includes('Then delete')).map((line) => line.slice(5)).join(' ');
  return block.split(';').map((statement) => statement.trim()).filter((statement) => statement !== '');
}

describe('migration 0080: the only connection becomes the first property', () => {
  test('secrets, times, markup and links survive, and the connection still opens', async () => {
    const [tenant] = await database.select({ id: tenants.id }).from(tenants);
    const tenantId = tenant?.id ?? '';
    const packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { name: 'Suíte Norte', category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } })).id;
    const vault = createChannelConnectionVault({ keyId: environment.SECRET_ENVELOPE_KEY_ID, keyBase64: environment.SECRET_ENVELOPE_KEY ?? '' });
    // A row sealed as before the migration: with the company id alone.
    const legacy = { tenantId, connectionId: tenantId };
    const file = readFileSync(join(MIGRATIONS_FOLDER, '0080_channel_several_properties.sql'), 'utf8');
    for (const statement of rollbackStatements(file)) await database.execute(sql.raw(statement));
    const lastPushAt = '2037-01-01T10:00:00.000Z';
    await database.execute(sql`INSERT INTO channel_connections (tenant_id, provider, property_id, sealed_refresh_token, sealed_webhook_secret, status, last_push_at, portal_markup_basis_points, updated_by)
      VALUES (${tenantId}, 'beds24', 500001, ${await vault.seal({ ...legacy, secret: REFRESH_TOKEN, field: 'refreshToken' })}, ${await vault.seal({ ...legacy, secret: 'webhook-secret', field: 'webhookSecret' })}, 'active', ${lastPushAt}, 1500, ${randomUUID()})`);
    await database.execute(sql`INSERT INTO channel_room_links (tenant_id, package_id, external_room_id) VALUES (${tenantId}, ${packageId}, '1001')`);

    for (const statement of file.split('--> statement-breakpoint')) await database.execute(sql.raw(statement));

    const [row] = await database.select().from(channelConnections).where(eq(channelConnections.tenantId, tenantId));
    expect(row).toMatchObject({ id: tenantId, propertyId: 500_001, status: 'active', portalMarkupBasisPoints: 1500 });
    expect(row?.lastPushAt?.toISOString()).toBe(lastPushAt);
    expect(await database.select({ packageId: channelRoomLinks.packageId, connectionId: channelRoomLinks.connectionId, externalRoomId: channelRoomLinks.externalRoomId }).from(channelRoomLinks)).toEqual([{ packageId, connectionId: tenantId, externalRoomId: '1001' }]);
    expect(await context.application.services.channelConnections.open(legacy)).toBeDefined();
    expect(fake.configs.at(-1)).toMatchObject({ refreshToken: REFRESH_TOKEN, webhookSecret: 'webhook-secret', propertyId: 500_001 });
  });
});
