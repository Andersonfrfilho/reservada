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
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { bookableResources, packageResources } from '@/infra/database/schema';
import { seedDemoReservations } from '@/infra/database/demoData/demoReservations';
import { TenantsService } from '@/modules/tenants/tenants.service';
import { sql } from 'drizzle-orm';

const EXTRA_LODGING_PACKAGES = 12;
const LODGING_REQUEST_PHONE_SUFFIX = '5500900003028';
const REAL_PHONE_DIGITS = '5511999990001';
const TABLES = [
  ['contacts', 'contacts'], ['reservations', 'reservations'], ['orders', 'advance_orders'], ['sessions', 'meta_whatsapp.sessions'],
  ['messages', 'meta_whatsapp.messages'], ['customers', 'customer.customers'], ['notifications', 'notification.notifications'], ['audit', 'audit_events'],
  ['documents', 'meta_whatsapp.documents'], ['companions', 'reservation_companions'], ['guests', 'guest_accounts'], ['posts', 'content.posts'],
  ['reports', 'content.post_reports'], ['communityImages', 'content.community_images'], ['productImages', 'product_images'],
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

// A company with a long package list: the bot pages it ("Ver mais"), and the lodging scenario must still find a package to pick.
async function createManyLodgingPackages(tenantId: string): Promise<number> {
  const packages = new PackagesService(createReservadaCatalogModule(database));
  for (let index = 0; index < EXTRA_LODGING_PACKAGES; index += 1) {
    await packages.create({ tenantId, input: {
      category: 'lodging', name: `Chalé extra ${index + 1}`, priceCents: 30_000 + index * 1_000, priceNote: 'por noite', includes: 'Café', capacity: 'até 4 hóspedes', notes: '', position: 100 + index, isPaused: false,
    } });
  }
  return (await packages.list({ tenantId, onlyActive: true, category: 'lodging' })).length;
}

// Two weekend-only chalets (Friday start, two fixed nights, occupancy profiles, 2 to 4 guests) that share one space, and a weekend-only event package:
// the demo bookings must start on Fridays and never hold the shared space twice.
async function createWeekendPackages(tenantId: string): Promise<{ readonly packageIds: readonly string[]; readonly eventId: string }> {
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const details = parsePackageDetails({
    booking: { startWeekdays: [5], nights: 2, minGuests: 2, maxGuests: 4 },
    pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 200_000 }, { key: 'familia', label: 'Família', priceCents: 260_000 }] },
  });
  const chalets = await Promise.all(['Casa fim de semana A', 'Casa fim de semana B'].map((name, position) => packages.create({ tenantId, input: {
    category: 'lodging', name, priceCents: 200_000, priceNote: 'fim de semana', includes: 'Café', capacity: 'até 4 pessoas', notes: '', position: position - 10, isPaused: false, details,
  } })));
  const [space] = await database.insert(bookableResources).values({ tenantId, key: 'shared-house', name: 'Casa compartilhada' }).returning({ id: bookableResources.id });
  await database.insert(packageResources).values(chalets.map((chalet) => ({ tenantId, packageId: chalet.id, resourceId: space?.id ?? '' })));
  const event = await packages.create({ tenantId, input: {
    category: 'event', name: 'Festa de sábado', priceCents: 500_000, priceNote: 'por dia', includes: 'Salão', capacity: 'até 80 pessoas', notes: '', position: -10, isPaused: false,
    details: parsePackageDetails({ booking: { startWeekdays: [6], eventDays: 1, minGuests: 10, maxGuests: 80 } }),
  } });
  return { packageIds: chalets.map((chalet) => chalet.id), eventId: event.id };
}

async function main(): Promise<void> {
  await runMigrations();
  const { slug } = await seedExampleTenant({ database, environment });
  const tenant = await new TenantsService(database).findBySlug(slug);
  const application = await createDemoApplication();
  const lodgingPackages = await createManyLodgingPackages(tenant.id);
  const weekend = await createWeekendPackages(tenant.id);
  await application.seedBotFlows(tenant.id);
  await createRealActivity({ tenantId: tenant.id, application });
  const real = await fingerprint();
  const seeded = await seedDemoData({ application, database, tenantId: tenant.id, isFutureBlocking: false });
  const withDemo = await fingerprint();
  const demoReservations = await database.execute<{ status: string; holding_future: string }>(sql`SELECT status, count(*) FILTER (WHERE check_in >= current_date AND status IN ('pending', 'confirmed'))::text AS holding_future
    FROM reservations WHERE guest_phone ~ '5500900003' GROUP BY status`);
  const lodgingRequest = await database.execute<{ kind: string; package_id: string | null }>(sql`SELECT kind, package_id FROM reservations WHERE channel = 'whatsapp' AND guest_phone LIKE ${`%${LODGING_REQUEST_PHONE_SUFFIX}`}`);
  const orderStatuses = await database.execute<{ status: string }>(sql`SELECT DISTINCT status FROM advance_orders WHERE customer_name LIKE '%Exemplo'`);
  const communityPosts = await database.execute<{ status: string; has_revision: boolean; has_note: boolean; images: string }>(sql`SELECT status, pending_revision IS NOT NULL AS has_revision, review_note IS NOT NULL AS has_note,
    (length(body) - length(replace(body, '![', '')))/2 AS images FROM content.posts WHERE origin = 'community' ORDER BY title`);
  const openReports = await database.execute<{ count: string }>(sql`SELECT count(*)::text AS count FROM content.post_reports WHERE resolved_at IS NULL`);
  const weekendBookings = await database.execute<{ kind: string; status: string; start_weekday: string; nights: string | null; guests: number; option: string | null }>(sql`
    SELECT kind, status, extract(dow FROM check_in)::text AS start_weekday, (check_out - check_in)::text AS nights, guests, price_option_key AS option
    FROM reservations WHERE guest_phone ~ '5500900003' AND package_id IN (${sql.join([...weekend.packageIds, weekend.eventId].map((id) => sql`${id}::uuid`), sql`, `)})`);
  const second = await seedDemoData({ application, database, tenantId: tenant.id, isFutureBlocking: false });
  const afterSecond = await fingerprint();
  const cleared = await clearDemoData({ database, application, tenantId: tenant.id });
  const afterClear = await fingerprint();
  const clearedAgain = await clearDemoData({ database, application, tenantId: tenant.id });
  await seedDemoReservations({ database, tenantId: tenant.id, staffId: undefined, isFutureBlocking: true });
  const partialClear = await clearDemoData({ database, application, tenantId: tenant.id });
  const afterPartialClear = await fingerprint();
  const leftoverClaims = await database.execute<{ count: string }>(sql`SELECT count(*)::text AS count FROM reservation_resource_claims`);
  process.stdout.write(`RESULT ${JSON.stringify({ lodgingPackages, lodgingRequest, demoReservations, orderStatuses: orderStatuses.map((row) => row.status), real, seeded, withDemo, communityPosts, openReports: Number(openReports[0]?.count ?? 0), second, weekendBookings, partialClear, afterPartialClear, leftoverClaims: Number(leftoverClaims[0]?.count ?? 0), afterSecond, cleared, afterClear, clearedAgain })}\n`);
  await closeDatabase();
}

await main();
