// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Run by demoData.test.ts in a child process against a private database (DATABASE_URL is read at import time, so it cannot be swapped in-process).
import { environment } from '@/config/environment';
import { closeDatabase, database } from '@/infra/database/connection';
import { clearDemoData } from '@/infra/database/demoData/demoClear';
import { DemoChat } from '@/infra/database/demoData/demoChat';
import { createDemoApplication } from '@/infra/database/demoData/demoRuntime';
import { seedDemoData } from '@/infra/database/demoData/demoSeed';
import { runMigrations } from '@/infra/database/migrate';
import { seedExampleTenant } from '@/infra/database/seed';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { sql } from 'drizzle-orm';

const REAL_PHONE_DIGITS = '5511999990001';
const TABLES = [
  ['contacts', 'contacts'], ['reservations', 'reservations'], ['orders', 'advance_orders'], ['sessions', 'meta_whatsapp.sessions'],
  ['messages', 'meta_whatsapp.messages'], ['customers', 'customer.customers'], ['notifications', 'notification.notifications'], ['audit', 'audit_events'],
  ['documents', 'meta_whatsapp.documents'],
] as const;

type Fingerprint = Record<string, { readonly count: number; readonly ids: string }>;

async function fingerprint(): Promise<Fingerprint> {
  const entries = await Promise.all(TABLES.map(async ([label, table]) => {
    const rows = await database.execute<{ count: string; ids: string | null }>(sql`SELECT count(*)::text AS count, md5(coalesce(string_agg(id::text, ',' ORDER BY id), '')) AS ids FROM ${sql.raw(table)}`);
    return [label, { count: Number(rows[0]?.count ?? 0), ids: rows[0]?.ids ?? '' }] as const;
  }));
  return Object.fromEntries(entries);
}

// A real contact: a reservation by phone (like the site) and a conversation on the real line; neither may be touched by the demo.
async function createRealActivity(params: { readonly tenantId: string; readonly application: Awaited<ReturnType<typeof createDemoApplication>> }): Promise<void> {
  const { application, tenantId } = params;
  await application.services.reservationsService.create({
    tenantId, channel: 'site',
    input: { kind: 'event', packageId: null, guestName: 'Cliente Real', guestPhone: REAL_PHONE_DIGITS, guestEmail: null, checkIn: '2030-05-10', checkOut: null, guests: 10, notes: '' },
  });
  const chat = new DemoChat({ application, tenantId, person: { name: 'Cliente Real', firstName: 'Cliente', phone: REAL_PHONE_DIGITS, email: 'real@exemplo.test' } });
  await chat.say('oi');
}

async function main(): Promise<void> {
  await runMigrations();
  const { slug } = await seedExampleTenant({ database, environment });
  const tenant = await new TenantsService(database).findBySlug(slug);
  const application = await createDemoApplication();
  await application.seedBotFlows(tenant.id);
  await createRealActivity({ tenantId: tenant.id, application });
  const real = await fingerprint();
  const seeded = await seedDemoData({ application, database, tenantId: tenant.id, isFutureBlocking: false });
  const withDemo = await fingerprint();
  const demoReservations = await database.execute<{ status: string; holding_future: string }>(sql`SELECT status, count(*) FILTER (WHERE check_in >= current_date AND status IN ('pending', 'confirmed'))::text AS holding_future
    FROM reservations WHERE guest_phone ~ '5500900003' GROUP BY status`);
  const orderStatuses = await database.execute<{ status: string }>(sql`SELECT DISTINCT status FROM advance_orders WHERE customer_name LIKE '%Exemplo'`);
  const second = await seedDemoData({ application, database, tenantId: tenant.id, isFutureBlocking: false });
  const afterSecond = await fingerprint();
  const cleared = await clearDemoData({ database, application, tenantId: tenant.id });
  const afterClear = await fingerprint();
  const clearedAgain = await clearDemoData({ database, application, tenantId: tenant.id });
  process.stdout.write(`RESULT ${JSON.stringify({ demoReservations, orderStatuses: orderStatuses.map((row) => row.status), real, seeded, withDemo, second, afterSecond, cleared, afterClear, clearedAgain })}\n`);
  await closeDatabase();
}

await main();
