// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
// Usage: bun src/infra/database/demoData/agendaFixture.ts --tenant <slug> [--clear]   (or: make agenda-demo TENANT=<slug> [CLEAR=1])
// Fictional holds, portal booking and blocks around today for the panel Agenda (phones 5500900004xxx, labels "Demo agenda"); `--clear` removes exactly those.
import { randomUUID } from 'node:crypto';

import { and, eq, like } from 'drizzle-orm';

import { environment, resolveAppEnvironment } from '@/config/environment';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { addDaysToIso } from '@/shared/time/dates';

import { closeDatabase, database } from '../connection';
import { blockedDates, reservations } from '../schema';
import { readDemoArguments, resolveDemoTenant, write } from './demoCli';

const PHONE_PREFIX = '5500900004';
const BLOCK_LABEL_PREFIX = 'Demo agenda';
const GUESTS = ['Rita Alves', 'Caio Mendes', 'Lia Prado', 'Teo Ramos'] as const;
const HOUR_MILLISECONDS = 3_600_000;

type Plan = { readonly status: 'awaiting_payment' | 'confirmed'; readonly channel: 'site' | 'whatsapp' | 'ota'; readonly offset: number; readonly nights: number; readonly holdHours?: number };

const PLANS: readonly Plan[] = [
  { status: 'awaiting_payment', channel: 'site', offset: 1, nights: 3, holdHours: 5 },
  { status: 'confirmed', channel: 'whatsapp', offset: 6, nights: 2 },
  { status: 'confirmed', channel: 'ota', offset: 0, nights: 4 },
  { status: 'awaiting_payment', channel: 'whatsapp', offset: 9, nights: 2, holdHours: 26 },
  { status: 'confirmed', channel: 'site', offset: 2, nights: 5 },
  { status: 'awaiting_payment', channel: 'site', offset: 4, nights: 2, holdHours: 1.5 },
];

function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

async function clear(tenantId: string): Promise<void> {
  const removed = await database.delete(reservations).where(and(eq(reservations.tenantId, tenantId), like(reservations.guestPhone, `${PHONE_PREFIX}%`))).returning({ id: reservations.id });
  const blocks = await database.delete(blockedDates).where(and(eq(blockedDates.tenantId, tenantId), like(blockedDates.label, `${BLOCK_LABEL_PREFIX}%`))).returning({ id: blockedDates.id });
  write(`Removidos: ${removed.length} reservas, ${blocks.length} bloqueios`);
}

async function seed(tenantId: string): Promise<void> {
  const [existing] = await database.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tenantId, tenantId), like(reservations.guestPhone, `${PHONE_PREFIX}%`))).limit(1);
  if (existing) return write('Já existe: nada a fazer (use --clear antes).');
  const packages = (await new PackagesService(createReservadaCatalogModule(database)).list({ tenantId, onlyActive: true, category: 'lodging' })).slice(0, 4);
  if (packages.length === 0) return write('A empresa não tem pacote de hospedagem.');
  const today = todayIso();
  // Each package gets its stays one after the other (a package never holds two stays on the same night).
  const freeFrom = new Map<string, string>();
  const rows = PLANS.map((plan, index) => {
    const packageId = packages[index % packages.length]?.id ?? '';
    const wanted = addDaysToIso({ isoDate: today, days: plan.offset });
    const free = freeFrom.get(packageId) ?? wanted;
    const checkIn = free > wanted ? free : wanted;
    const checkOut = addDaysToIso({ isoDate: checkIn, days: plan.nights });
    freeFrom.set(packageId, checkOut);
    return {
      tenantId, code: `G${randomUUID().slice(0, 7).toUpperCase()}`, channel: plan.channel, kind: 'lodging', packageId,
      guestName: GUESTS[index % GUESTS.length] ?? 'Rita Alves', guestPhone: `${PHONE_PREFIX}${String(index + 1).padStart(3, '0')}`,
      checkIn, checkOut, guests: 2, adults: 2, status: plan.status,
      holdExpiresAt: plan.holdHours ? new Date(Date.now() + plan.holdHours * HOUR_MILLISECONDS) : null,
      externalSource: plan.channel === 'ota' ? 'portal-demo' : null, externalReference: plan.channel === 'ota' ? `demo-${index + 1}` : null,
    };
  });
  await database.insert(reservations).values(rows);
  await database.insert(blockedDates).values({
    tenantId, label: `${BLOCK_LABEL_PREFIX}: manutenção`, startsOn: addDaysToIso({ isoDate: today, days: 12 }), endsOn: addDaysToIso({ isoDate: today, days: 13 }),
    mode: 'closed', packageIds: packages.slice(0, 1).map((item) => item.id),
  });
  write(`Criados: ${rows.length} reservas e 1 bloqueio em ${packages.length} pacotes`);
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
