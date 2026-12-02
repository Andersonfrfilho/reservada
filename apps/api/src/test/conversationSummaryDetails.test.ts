// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { withSummaryDetails } from '@/modules/whatsapp/conversationSummaryDetails';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

let context: TestContext;
let tenantId = '';
let packageId = '';

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'lodging', name: 'Chalé do resumo', priceCents: 100_000, priceNote: '', includes: '', capacity: 'até 4 hóspedes', notes: '', position: 90, isPaused: false,
  } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('conversation summary details', () => {
  test('the package the guest picked is named even when the conversation lost the name', async () => {
    const details = await withSummaryDetails({ database, tenantId, context: { reservationKind: 'lodging', packageId, packageName: null } });
    expect(details['packageName']).toBe('Chalé do resumo');
  });

  test('what the robot collected wins, and an unknown code or another company adds nothing', async () => {
    expect((await withSummaryDetails({ database, tenantId, context: { packageId, packageName: 'Nome guardado' } }))['packageName']).toBe('Nome guardado');
    const otherCompany = await withSummaryDetails({ database, tenantId: '00000000-0000-4000-8000-000000000000', context: { packageId, reservationCode: 'RES-NADA00' } });
    expect(otherCompany['packageName']).toBeUndefined();
    expect(otherCompany['reservationStatus']).toBeUndefined();
  });

  test('a guest without robot answers shows the latest reservation of the phone', async () => {
    const created = (await context.request({ method: 'POST', path: '/v1/reservations', token: await context.loginAsOwner(), body: {
      kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: '5516988221999', checkIn: '2027-02-05', checkOut: '2027-02-07', guests: 2, notes: '',
    } })).body as { data: { code: string } };
    const details = await withSummaryDetails({ database, tenantId, context: {}, whatsappNumber: '5516988221999' });
    expect(details['reservationCode']).toBe(created.data.code);
    expect(details['guestName']).toBe('Maria Exemplo');
    expect(details['reservationStatus']).toBe('pending');
    const robot = await withSummaryDetails({ database, tenantId, context: { reservationKind: 'event' }, whatsappNumber: '5516988221999' });
    expect(robot['reservationCode']).toBeUndefined();
  });
});

