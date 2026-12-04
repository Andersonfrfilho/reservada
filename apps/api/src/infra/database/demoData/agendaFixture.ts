// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/demoData/agendaFixture.ts --tenant <slug> [--clear]   (or: make agenda-demo TENANT=<slug> [CLEAR=1])
// Fictional stays for the panel Agenda (phones 5500900004xxx, labels "Demo agenda"): arrivals and departures today, holds with
// urgent and longer deadlines, portal bookings, a full Christmas, a busy New Year, a block and a season that touches no package.
// `--clear` removes exactly those. Never in production.
import { randomUUID } from 'node:crypto';

import { and, eq, inArray, like, notLike } from 'drizzle-orm';

import { environment, resolveAppEnvironment } from '@/config/environment';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { describeError } from '@/shared/errors/describeError';
import { addDaysToIso, BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';

import { closeDatabase, database } from '../connection';
import { blockedDates, bookingSeasons, packageResources, reservations } from '../schema';
import { buildAgendaPlans, firstFreeCheckIn } from './agendaFixturePlans';
import { readDemoArguments, resolveDemoTenant, write } from './demoCli';

const PHONE_PREFIX = '5500900004';
const LABEL_PREFIX = 'Demo agenda';
const GUESTS = ['Rita Alves', 'Caio Mendes', 'Lia Prado', 'Teo Ramos', 'Bia Souto', 'Davi Lins'] as const;
const HOUR_MILLISECONDS = 3_600_000;
const MAXIMUM_UNITS = 6;

type Unit = { readonly packageId: string; readonly stays: { checkIn: string; checkOut: string }[] };

async function clear(tenantId: string): Promise<void> {
  const removed = await database.delete(reservations).where(and(eq(reservations.tenantId, tenantId), like(reservations.guestPhone, `${PHONE_PREFIX}%`))).returning({ id: reservations.id });
  const blocks = await database.delete(blockedDates).where(and(eq(blockedDates.tenantId, tenantId), like(blockedDates.label, `${LABEL_PREFIX}%`))).returning({ id: blockedDates.id });
  const seasons = await database.delete(bookingSeasons).where(and(eq(bookingSeasons.tenantId, tenantId), like(bookingSeasons.name, `${LABEL_PREFIX}%`))).returning({ id: bookingSeasons.id });
  write(`Removidos: ${removed.length} reservas, ${blocks.length} bloqueios, ${seasons.length} temporadas`);
}

// One lodging package per space (two packages on the same space would fight for the same nights).
async function listUnits(tenantId: string): Promise<Unit[]> {
  const packages = await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true, category: 'lodging' });
  const links = packages.length === 0 ? [] : await database.select({ packageId: packageResources.packageId, resourceId: packageResources.resourceId })
    .from(packageResources).where(and(eq(packageResources.tenantId, tenantId), inArray(packageResources.packageId, packages.map((item) => item.id))));
  const usedKeys = new Set<string>();
  const units: Unit[] = [];
  for (const item of packages) {
    const keys = links.filter((link) => link.packageId === item.id).map((link) => link.resourceId);
    const ownKeys = keys.length > 0 ? keys : [item.id];
    if (ownKeys.some((key) => usedKeys.has(key))) continue;
    ownKeys.forEach((key) => usedKeys.add(key));
    units.push({ packageId: item.id, stays: [] });
  }
  return units.slice(0, MAXIMUM_UNITS);
}

// The company's own closed days ("reservas abertas a partir de…", maintenance) are taken: no demo stay lands on top of them.
async function reserveClosedDays(params: { readonly tenantId: string; readonly units: readonly Unit[] }): Promise<void> {
  const closed = await database.select({ startsOn: blockedDates.startsOn, endsOn: blockedDates.endsOn, packageIds: blockedDates.packageIds }).from(blockedDates)
    .where(and(eq(blockedDates.tenantId, params.tenantId), eq(blockedDates.mode, 'closed'), notLike(blockedDates.label, `${LABEL_PREFIX}%`)));
  for (const unit of params.units) {
    for (const block of closed.filter((row) => row.packageIds.length === 0 || row.packageIds.includes(unit.packageId))) {
      unit.stays.push({ checkIn: block.startsOn, checkOut: addDaysToIso({ isoDate: block.endsOn, days: 1 }) });
    }
  }
}

function placePlans(params: { readonly today: string; readonly units: readonly Unit[] }): (typeof reservations.$inferInsert)[] {
  const { units } = params;
  const plans = buildAgendaPlans({ today: params.today, unitCount: units.length });
  let fixedIndex = 0;
  let looseIndex = 0;
  return plans.map((plan, index) => {
    const unit = units[(plan.isFixed ? fixedIndex++ : looseIndex++) % units.length] ?? units[0];
    if (!unit) throw new Error('no unit');
    const checkIn = firstFreeCheckIn({ wanted: plan.checkIn, nights: plan.nights, taken: unit.stays });
    const checkOut = addDaysToIso({ isoDate: checkIn, days: plan.nights });
    unit.stays.push({ checkIn, checkOut });
    const isPortal = plan.channel === 'ota';
    return {
      tenantId: '', code: `G${randomUUID().slice(0, 7).toUpperCase()}`, channel: plan.channel, kind: 'lodging', packageId: unit.packageId,
      guestName: isPortal ? `Reserva ${plan.portal ?? 'portal'}` : GUESTS[index % GUESTS.length] ?? 'Rita Alves',
      guestPhone: `${PHONE_PREFIX}${String(index + 1).padStart(3, '0')}`, checkIn, checkOut, guests: 2, adults: 2, status: plan.status,
      holdExpiresAt: plan.status === 'awaiting_payment' ? new Date(Date.now() + (plan.holdHours ?? 24) * HOUR_MILLISECONDS) : null,
      externalSource: isPortal ? plan.portal ?? 'portal' : null, externalReference: isPortal ? `demo-agenda-${index + 1}` : null,
    };
  });
}

// One row at a time: a stay that collides with a real one already on staging is skipped, the rest still goes in.
async function insertEach(rows: readonly (typeof reservations.$inferInsert)[]): Promise<number> {
  let inserted = 0;
  for (const row of rows) {
    try {
      await database.insert(reservations).values(row);
      inserted += 1;
    } catch (error) {
      write(`Pulada (${row.checkIn}): ${describeError(error).slice(0, 120)}`);
    }
  }
  return inserted;
}

async function seed(tenantId: string): Promise<void> {
  const [existing] = await database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, tenantId), like(reservations.guestPhone, `${PHONE_PREFIX}%`))).limit(1);
  if (existing) return write('Já existe: nada a fazer (use --clear antes).');
  const units = await listUnits(tenantId);
  if (units.length === 0) return write('A empresa não tem pacote de hospedagem.');
  const today = readLocalClock({ now: new Date(), timezone: BUSINESS_TIME_ZONE }).date;
  await reserveClosedDays({ tenantId, units });
  const rows = placePlans({ today, units }).map((row) => ({ ...row, tenantId }));
  const inserted = await insertEach(rows);
  // Two nights of maintenance on the first unit, where it has no stay.
  const firstUnit = units[0];
  const blockStart = firstFreeCheckIn({ wanted: addDaysToIso({ isoDate: today, days: 6 }), nights: 2, taken: firstUnit?.stays ?? [] });
  await database.insert(blockedDates).values({
    tenantId, label: `${LABEL_PREFIX}: manutenção`, startsOn: blockStart, endsOn: addDaysToIso({ isoDate: blockStart, days: 1 }),
    mode: 'closed', packageIds: firstUnit ? [firstUnit.packageId] : [],
  });
  // A package id that does not exist: the agenda shows the season, no package rule or price changes.
  await database.insert(bookingSeasons).values({
    tenantId, name: `${LABEL_PREFIX}: férias de janeiro`, startsOn: `${Number(today.slice(0, 4)) + 1}-01-05`, endsOn: `${Number(today.slice(0, 4)) + 1}-01-25`,
    packageIds: [randomUUID()],
  });
  write(`Criados: ${inserted} de ${rows.length} reservas, 1 bloqueio e 1 temporada em ${units.length} unidades`);
}

async function main(): Promise<number> {
  const args = readDemoArguments(process.argv.slice(2));
  if (!args) {
    write('Informe a empresa: make agenda-demo TENANT=<slug>');
    return 2;
  }
  if (resolveAppEnvironment(environment) === 'production') {
    write('Recusado: dados de demonstração nunca vão para produção.');
    return 2;
  }
  try {
    const tenant = await resolveDemoTenant(args.tenantSlug);
    if (!tenant) return 2;
    if (process.argv.includes('--clear')) await clear(tenant.id);
    else await seed(tenant.id);
    return 0;
  } finally {
    await closeDatabase();
  }
}

process.exitCode = await main();
