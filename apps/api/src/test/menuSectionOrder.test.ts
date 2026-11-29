// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService, sortBySection } from '@/modules/catalog/menuItems.service';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

describe('sections of the menu (pure)', () => {
  const item = (category: string, position: number, name: string) => ({ category, position, name });
  const items = [item('Acompanhamentos', 1, 'Arroz'), item('Entradas', 5, 'Bolinho'), item('Pratos principais', 7, 'Galinhada'), item('Entradas', 6, 'Caldo')];

  test('without configured orders the sections follow their first dish', () => {
    expect(sortBySection({ items, sectionOrders: new Map() }).map((dish) => dish.name)).toEqual(['Arroz', 'Bolinho', 'Caldo', 'Galinhada']);
  });

  test('configured orders win over dish positions', () => {
    const orders = new Map([['Entradas', 1], ['Pratos principais', 2], ['Acompanhamentos', 3]]);
    expect(sortBySection({ items, sectionOrders: orders }).map((dish) => dish.category)).toEqual(['Entradas', 'Entradas', 'Pratos principais', 'Acompanhamentos']);
  });
});

let context: TestContext;
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  [{ id: tenantId = '' } = {}] = await database.select({ id: tenants.id }).from(tenants);
}, 60_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('the configured section order reaches the menu', () => {
  test('setSectionOrder puts the sections in the pack order, whatever the dish positions say', async () => {
    const service = new MenuItemsService(createReservadaCatalogModule(database));
    const base = { description: '', priceCents: 1000, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null };
    await service.create({ tenantId, input: { ...base, category: 'Ordem Acompanhamentos', name: 'Arroz da ordem', position: 1 } });
    await service.create({ tenantId, input: { ...base, category: 'Ordem Entradas', name: 'Caldo da ordem', position: 50 } });
    await service.create({ tenantId, input: { ...base, category: 'Ordem Pratos', name: 'Galinhada da ordem', position: 60 } });
    await service.setSectionOrder({ tenantId, names: ['Ordem Entradas', 'Ordem Pratos', 'Ordem Acompanhamentos'] });
    const categories = (await service.list({ tenantId })).filter((dish) => dish.category.startsWith('Ordem ')).map((dish) => dish.category);
    expect(categories).toEqual(['Ordem Entradas', 'Ordem Pratos', 'Ordem Acompanhamentos']);
  });
});
