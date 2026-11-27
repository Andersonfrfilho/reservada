// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { canonicalPhone, reservationPhoneOf } from '@/shared/text/formatters';

import { createTestContext, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

let context: TestContext;
let tenantId = '';

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('canonical Brazilian phone', () => {
  test('a mobile with and without the ninth digit is the same number; landlines and foreign numbers stay', () => {
    expect(canonicalPhone('550099990901')).toBe('5500999990901');
    expect(canonicalPhone('5500999990901')).toBe('5500999990901');
    expect(canonicalPhone('550032221111')).toBe('550032221111');
    expect(canonicalPhone('351912345678')).toBe('351912345678');
  });
});

describe('reservation and conversation are linked whatever the ninth digit', () => {
  test.each([
    { label: 'contact with the 9, session without', contact: '00999990901', session: '550099990901' },
    { label: 'contact without the 9, session with', contact: '0099990902', session: '5500999990902' },
  ])('$label', async ({ contact, session }) => {
    const { reservationsService, conversationsService } = context.application.services;
    const [inserted] = await database.insert(sessions).values({ companyId: tenantId, whatsappNumber: session } as never).returning();
    const created = await reservationsService.create({
      tenantId, channel: 'site',
      input: { kind: 'lodging', packageId: null, guestName: 'Vera Lima', guestPhone: contact, guestEmail: null, checkIn: '2031-06-01', checkOut: '2031-06-03', guests: 2, notes: '' },
    });
    const found = await reservationsService.findById({ tenantId, reservationId: created.id });
    expect(found.conversationId).toBe(inserted?.id ?? '');
    const window = await conversationsService.windowStateForPhone({ tenantId, phone: `55${contact}` });
    expect(window.conversationId).toBe(inserted?.id ?? '');
  });
});

describe('reservationPhoneOf', () => {
  test.each([
    { label: 'real number', whatsappNumber: '5511987654321', expected: '5511987654321' },
    { label: 'real number without the ninth digit', whatsappNumber: '551187654321', expected: '5511987654321' },
    { label: 'simulator number, saved the way the robot saves it', whatsappNumber: '05598000029', expected: '5505598000029' },
    { label: 'simulator number with the country code', whatsappNumber: '0559800000029', expected: '0559800000029' },
  ])('$label', ({ whatsappNumber, expected }) => {
    expect(reservationPhoneOf(whatsappNumber)).toBe(expected);
  });
});
