// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import type { ConversationsService } from '@/modules/whatsapp/conversations.service';
import { PackageOfferService } from '@/modules/whatsapp/packageOffer/packageOffer.service';
import { buildPackageOfferText } from '@/modules/whatsapp/packageOffer/packageOfferText';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let tenantId = '';
let smallId = '';
let largeId = '';

const offerFor = (collected: Record<string, unknown>): PackageOfferService => new PackageOfferService({
  database, packagesService: new PackagesService(createReservadaCatalogModule(database)), reservationsService: new ReservationsService(database, new ContactsRepository(), new RealtimeHub()),
  conversationsService: { context: async () => collected } as unknown as ConversationsService, siteUrl: 'https://site.exemplo.test/',
});

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const packages = new PackagesService(createReservadaCatalogModule(database));
  const base = { category: 'lodging' as const, priceNote: '', includes: '', notes: '', isPaused: false };
  smallId = (await packages.create({ tenantId, input: { ...base, name: 'Chalé pequeno da oferta', priceCents: 50_000, capacity: 'até 2 hóspedes', position: 91 } })).id;
  largeId = (await packages.create({ tenantId, input: { ...base, name: 'Casa grande da oferta', priceCents: 90_000, capacity: 'até 8 hóspedes', position: 92 } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('package offer for a guest who did not pick one', () => {
  test('lists only the packages that take the group, each with its link', async () => {
    const offer = await offerFor({ reservationKind: 'lodging', adults: 4, children: 1 }).build({ tenantId, conversationId: 'x' });
    expect(offer.selectedIds).toContain(largeId);
    expect(offer.selectedIds).not.toContain(smallId);
    expect(offer.packages.find((item) => item.id === smallId)?.fits).toBe(false);
    expect(offer.packages.findIndex((item) => item.id === largeId)).toBeLessThan(offer.packages.findIndex((item) => item.id === smallId));
    expect(offer.text).not.toContain('Chalé pequeno da oferta');
    expect(offer.text).toContain('*Casa grande da oferta*');
    expect(offer.text).toContain(`https://site.exemplo.test/detalhe?id=${largeId}`);
    expect(offer.text).toContain('4 adultos · 1 criança');
  });

  test('the team picks the packages: the message holds exactly those, even one that does not fit', async () => {
    const offer = await offerFor({ reservationKind: 'lodging', adults: 4 }).build({ tenantId, conversationId: 'x', packageIds: [smallId] });
    expect(offer.selectedIds).toEqual([smallId]);
    expect(offer.text).toContain('*Chalé pequeno da oferta*');
    expect(offer.text).not.toContain('Casa grande da oferta');
  });

  test('the message names the dates, the nights and the price, and closes with a single question', () => {
    const text = buildPackageOfferText({
      request: { checkIn: '2026-12-31', checkOut: '2027-01-03', adults: 2, children: 0 },
      packages: [{ id: 'a', name: 'Casa do Lago', url: 'https://x.test/detalhe?id=a', estimateCents: 675_000, fromCents: 450_000 },
        { id: 'b', name: 'Chalé', url: 'https://x.test/detalhe?id=b', estimateCents: undefined, fromCents: null }],
    });
    expect(text).toContain('*qui 31/12 a dom 03/01* (3 noites) · 2 adultos');
    expect(text).toContain('💰 R$ 6.750,00 para essas datas');
    expect(text).toContain('💰 Valor sob consulta');
    expect(text.trim().endsWith('Qual delas você prefere?')).toBe(true);
  });
});
