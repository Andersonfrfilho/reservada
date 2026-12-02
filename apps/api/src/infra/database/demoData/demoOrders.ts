// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import { RealtimeHub } from '@/infra/http/realtimeHub';
import { AdvanceOrdersService, type AdvanceOrderView, type OrderChannel, type OrderStatus } from '@/modules/catalog/advanceOrders.service';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';

import type { Database } from '../connection';
import { advanceOrders } from '../schema';
import { LOCAL_IP, MILLISECONDS_PER_DAY } from './demoData.constant';
import { buildDemoCustomers } from './demoPeople';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const ORDER_NOTES = ['', 'Sem cebola.', 'Mesa perto da janela, se possível.', '', 'Trazer as sobremesas no final.'] as const;
const ORDER_TIMES = ['12:00', '12:30', '13:00', '19:30'] as const;
const ORDER_CHANNELS: readonly OrderChannel[] = ['whatsapp', 'site', 'whatsapp'];

// Past orders end delivered or cancelled; upcoming ones wait for the kitchen (orders hold no dates, so they block nothing).
const PLAN: readonly { readonly status: OrderStatus; readonly dayOffset: number }[] = [
  { status: 'delivered', dayOffset: -2 }, { status: 'delivered', dayOffset: -5 }, { status: 'delivered', dayOffset: -9 }, { status: 'delivered', dayOffset: -14 },
  { status: 'cancelled', dayOffset: -4 }, { status: 'confirmed', dayOffset: 2 }, { status: 'confirmed', dayOffset: 5 },
  { status: 'pending', dayOffset: 3 }, { status: 'pending', dayOffset: 7 },
];

export type DemoOrdersResult = { readonly views: readonly AdvanceOrderView[] };

export async function seedDemoOrders(params: { readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined }): Promise<DemoOrdersResult> {
  const { database, tenantId } = params;
  const dishes = (await new MenuItemsService(createReservadaCatalogModule(database)).list({ tenantId, onlyAvailable: true })).filter((dish) => dish.priceCents > 0 && dish.minimumAge === null && dish.audience === 'everyone');
  if (dishes.length === 0) return { views: [] };
  const service = new AdvanceOrdersService(database, new RealtimeHub());
  const contactsRepository = new ContactsRepository();
  const people = buildDemoCustomers();
  const views: AdvanceOrderView[] = [];
  for (const [index, step] of PLAN.entries()) {
    const person = people[index % people.length];
    if (!person) continue;
    const contact = await contactsRepository.upsert({ executor: database, tenantId, phone: person.phone, name: person.name });
    const scheduled = new Date(Date.now() + step.dayOffset * MILLISECONDS_PER_DAY);
    const items = [0, 1, 2].slice(0, 1 + (index % 3)).flatMap((position) => {
      const dish = dishes[(index + position) % dishes.length];
      return dish ? [{ menuItemId: dish.id, quantity: 1 + ((index + position) % 3) }] : [];
    });
    const created = await service.create({
      executor: database, tenantId, contactId: contact.id, channel: ORDER_CHANNELS[index % ORDER_CHANNELS.length] ?? 'whatsapp', customerName: person.name,
      scheduledFor: scheduled.toISOString().slice(0, 10), scheduledTime: ORDER_TIMES[index % ORDER_TIMES.length] ?? '12:30', people: 2 + (index % 4),
      notes: ORDER_NOTES[index % ORDER_NOTES.length] ?? '', items,
    });
    const createdAt = new Date(Math.min(Date.now() - 3_600_000, scheduled.getTime() - 2 * MILLISECONDS_PER_DAY));
    await database.update(advanceOrders).set({ createdAt, updatedAt: createdAt }).where(eq(advanceOrders.id, created.id));
    if (step.status !== 'pending') await service.setStatus({ tenantId, actorId: params.staffId ?? NIL_UUID, ip: LOCAL_IP, orderId: created.id, status: step.status });
    const [view] = (await service.list({ tenantId, orderId: created.id })).items;
    if (view) views.push(view);
  }
  return { views };
}
