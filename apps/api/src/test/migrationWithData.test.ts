// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { runCatalogMigrations } from '@adatechnology/catalog-module';
import { runCouponMigrations } from '@adatechnology/coupon-module';
import { runContentMigrations } from '@adatechnology/content-module';
import { runMetaWhatsAppMigrations } from '@adatechnology/meta-whatsapp-module';
import { runNotificationMigrations } from '@adatechnology/notification-module';
import { runUserMigrations } from '@adatechnology/user-module';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { MIGRATIONS_FOLDER } from '@/infra/database/migrate';

import { HOOK_TIMEOUT_MILLISECONDS, resetDatabase } from './testApplication';

const LAST_MAIN_MIGRATION_INDEX = 1;
const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const STAFF_ID = '22222222-2222-4222-8222-222222222222';
const MENU_ITEM_ID = '33333333-3333-4333-8333-333333333333';
const PACKAGE_ID = '44444444-4444-4444-8444-444444444444';
const PHONE = '+5500999990000';
const CAMPAIGN_ID = '55555555-5555-4555-8555-555555555555';
const LEAD_ID = '66666666-6666-4666-8666-666666666666';
const CUSTOMER_ID = '77777777-7777-4777-8777-777777777777';
const COUPONS_MIGRATION = '0031_coupons_to_module';

const botTexts: Readonly<Record<string, string>> = {
  welcome: 'Oi, {nome}! Bem-vindo ao *{estabelecimento}*.',
  human_out_of_hours: 'Atendemos {horario}.',
  order_ask_quantity: 'Quantas porções de *{prato}*?',
  order_confirmed: 'Pedido *{codigo}* anotado.',
  reservation_confirmed: 'Reserva *{codigo}* anotada.',
  menu_button: 'Ver opções',
  fallback: 'Não entendi, {nome}.',
};

async function runStatements(file: string): Promise<void> {
  const statements = readFileSync(join(MIGRATIONS_FOLDER, `${file}.sql`), 'utf8').split('--> statement-breakpoint');
  for (const statement of statements) await database.execute(sql.raw(statement));
}

async function appMigrationTags(): Promise<string[]> {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8')) as { entries: { idx: number; tag: string }[] };
  return journal.entries.sort((first, second) => first.idx - second.idx).map((entry) => entry.tag);
}

async function insertCouponRows(): Promise<void> {
  await database.execute(sql`INSERT INTO coupon_campaigns (id, tenant_id, title, text, discount_percent, valid_from, valid_to, coupon_code, is_active, is_automatic, terms, lead_tag)
    VALUES (${CAMPAIGN_ID}, ${TENANT_ID}, 'Inauguração', 'Ganhe 20%.', 20, '2026-12-01', '2026-12-31', 'BEMVINDO20', true, false, 'Não cumulativo.', 'cupom-teste')`);
  await database.execute(sql`INSERT INTO campaign_leads (id, tenant_id, campaign_id, customer_id, name, phone, email_key, coupon_code, consented_at)
    VALUES (${LEAD_ID}, ${TENANT_ID}, ${CAMPAIGN_ID}, ${CUSTOMER_ID}, 'Maria', '5500966661000', 'maria@exemplo.test', 'BEMVINDO20', '2026-12-02T12:00:00Z')`);
}

async function insertMainFormatRows(): Promise<void> {
  await database.execute(sql`INSERT INTO tenants (id, slug, name, site_settings) VALUES (${TENANT_ID}, 'exemplo', 'Exemplo', '{}'::jsonb)`);
  await database.execute(sql`INSERT INTO staff_users (id, tenant_id, name, email, password_hash, role)
    VALUES (${STAFF_ID}, ${TENANT_ID}, 'Dona', 'Dona@Exemplo.Local', '$argon2id$hash', 'owner')`);
  await database.execute(sql`INSERT INTO menu_items (id, tenant_id, category, name, price_cents, position)
    VALUES (${MENU_ITEM_ID}, ${TENANT_ID}, 'Pratos', 'Galinhada', 4500, 1)`);
  await database.execute(sql`INSERT INTO packages (id, tenant_id, category, name, price_cents, capacity)
    VALUES (${PACKAGE_ID}, ${TENANT_ID}, 'lodging', 'Chalé 1', 39000, 'até 4 hóspedes')`);
  for (const [key, body] of Object.entries(botTexts)) {
    await database.execute(sql`INSERT INTO bot_texts (tenant_id, key, body) VALUES (${TENANT_ID}, ${key}, ${body})`);
  }
  await database.execute(sql`INSERT INTO reservations (tenant_id, code, channel, kind, package_id, guest_name, guest_phone, check_in, check_out, guests)
    VALUES (${TENANT_ID}, 'RES-AAAAA', 'site', 'lodging', ${PACKAGE_ID}, 'Maria', ${PHONE}, '2027-01-10', '2027-01-12', 2)`);
}

describe('migrations 0002-0006 over data in the main format', () => {
  beforeAll(async () => {
    if (!environment.DATABASE_URL.includes('_test')) throw new Error('refusing to reset a non-test database');
    for (const schema of ['public', 'meta_whatsapp', '"user"', 'catalog', 'notification', 'content', 'coupons', 'drizzle']) {
      await database.execute(sql.raw(`DROP SCHEMA IF EXISTS ${schema} CASCADE`));
    }
    await database.execute(sql`CREATE SCHEMA public`);
    // Same order as runMigrations, but the app folder is applied by hand so it can stop after 0001.
    await runUserMigrations({ db: database, migrate });
    await runCatalogMigrations({ db: database, migrate });
    await runNotificationMigrations({ db: database, migrate });
    await runContentMigrations({ db: database, migrate });
    await runCouponMigrations({ db: database, migrate });
    const tags = await appMigrationTags();
    for (const tag of tags.slice(0, LAST_MAIN_MIGRATION_INDEX + 1)) await runStatements(tag);
    await insertMainFormatRows();
    for (const tag of tags.slice(LAST_MAIN_MIGRATION_INDEX + 1)) {
      if (tag === COUPONS_MIGRATION) await insertCouponRows();
      await runStatements(tag);
    }
    await runMetaWhatsAppMigrations({ db: database, migrate, layout: 'journal' });
  }, HOOK_TIMEOUT_MILLISECONDS);

  afterAll(async () => {
    await resetDatabase();
  }, HOOK_TIMEOUT_MILLISECONDS);

  test('staff keep their id, e-mail (lowercase) and role in the user-module', async () => {
    const rows = await database.execute(sql`SELECT id, email, role, audience, company_id FROM "user"."users" WHERE id = ${STAFF_ID}`);
    expect(rows[0]).toMatchObject({ id: STAFF_ID, email: 'dona@exemplo.local', role: 'owner', audience: 'staff', company_id: TENANT_ID });
  });

  test('menu item and package keep their ids in the catalog and the reservation still points at the package', async () => {
    const products = await database.execute(sql`SELECT id, name FROM catalog.products WHERE company_id = ${TENANT_ID} ORDER BY name`);
    expect(products.map((row) => row['id'])).toEqual([PACKAGE_ID, MENU_ITEM_ID]);
    const linked = await database.execute(sql`
      SELECT p.name FROM reservations r JOIN catalog.products p ON p.id = r.package_id WHERE r.code = 'RES-AAAAA'`);
    expect(linked[0]?.['name']).toBe('Chalé 1');
  });

  test('robot texts become templates with the old variables translated, per key', async () => {
    const rows = await database.execute(sql`
      SELECT key, body FROM notification.templates WHERE company_id = ${TENANT_ID} AND key LIKE 'bot.%'`);
    const bodyOf = Object.fromEntries(rows.map((row) => [String(row['key']), String(row['body'])]));
    expect(bodyOf['bot.welcome']).toBe('Oi, {{contactFirstName}}! Bem-vindo ao *{{tenantName}}*.');
    expect(bodyOf['bot.human_out_of_hours']).toBe('Atendemos {{businessHoursText}}.');
    expect(bodyOf['bot.order_ask_quantity']).toBe('Quantas porções de *{{orderItemName}}*?');
    expect(bodyOf['bot.order_confirmed']).toBe('Pedido *{{orderCode}}* anotado.');
    expect(bodyOf['bot.reservation_confirmed']).toBe('Reserva *{{reservationCode}}* anotada.');
    expect(bodyOf['bot.fallback']).toBe('Não entendi, {{contactFirstName}}.');
    expect(bodyOf['bot.menu_button']).toBeUndefined();
    expect(Object.values(bodyOf).some((body) => /\{[a-z]+\}/.test(body.replace(/\{\{|\}\}/g, '')))).toBe(false);
  });

  test('the coupon campaign and its contact move to the coupon module with ids, code, discount, window (inclusive days in the company zone) and consent', async () => {
    const [campaign] = await database.execute(sql`SELECT * FROM coupons.campaigns WHERE id = ${CAMPAIGN_ID}`);
    expect(campaign).toMatchObject({ company_id: TENANT_ID, title: 'Inauguração', discount_kind: 'percent', discount_value: 20, code_mode: 'fixed', fixed_code: 'BEMVINDO20', is_active: true, is_automatic: false, lead_tag: 'cupom-teste' });
    expect(new Date(String(campaign?.['starts_at'])).toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(new Date(String(campaign?.['ends_at'])).toISOString()).toBe('2027-01-01T03:00:00.000Z');
    expect(campaign?.['lead_capture']).toMatchObject({ enabled: true, fields: { phone: 'required', email: 'required' } });
    const [code] = await database.execute(sql`SELECT code, status FROM coupons.coupons WHERE campaign_id = ${CAMPAIGN_ID}`);
    expect(code).toMatchObject({ code: 'BEMVINDO20', status: 'active' });
    const [lead] = await database.execute(sql`SELECT * FROM coupons.leads WHERE id = ${LEAD_ID}`);
    expect(lead).toMatchObject({ campaign_id: CAMPAIGN_ID, name: 'Maria', phone: '5500966661000', email: 'maria@exemplo.test', customer_ref: CUSTOMER_ID, coupon_code: 'BEMVINDO20' });
    expect(new Date(String(lead?.['consented_at'])).toISOString()).toBe('2026-12-02T12:00:00.000Z');
    const legacy = await database.execute(sql`SELECT id FROM coupon_campaigns WHERE id = ${CAMPAIGN_ID}`);
    expect(legacy).toHaveLength(1);
  });

  test('old tables are gone', async () => {
    const rows = await database.execute(sql`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('bot_texts', 'staff_users', 'menu_items', 'packages')`);
    expect(rows).toHaveLength(0);
  });
});
