// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { DEMO_CONVERSATION_COUNT, DEMO_CUSTOMER_COUNT, DEMO_EMAIL_DOMAIN, DEMO_FIRST_NAMES, DEMO_PHONE_PREFIX, DEMO_SURNAME, PREVIEW_PREFIX } from './demoData.constant';

export type DemoPerson = {
  readonly name: string;
  readonly firstName: string;
  // Digits as the product stores them (55 + area code 00 + number).
  readonly phone: string;
  readonly email: string;
};

function buildPerson(index: number): DemoPerson {
  const firstName = DEMO_FIRST_NAMES[index] ?? 'Pessoa';
  const phone = `${DEMO_PHONE_PREFIX}${String(index + 1).padStart(3, '0')}`;
  const emailName = firstName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return { name: `${firstName} ${DEMO_SURNAME}`, firstName, phone, email: `${emailName}@${DEMO_EMAIL_DOMAIN}` };
}

// People 1..20 are registered customers and guests; people 21..35 write on the (test) WhatsApp line.
export function buildDemoCustomers(): readonly DemoPerson[] {
  return Array.from({ length: DEMO_CUSTOMER_COUNT }, (_unused, index) => buildPerson(index));
}

export function buildDemoCallers(): readonly DemoPerson[] {
  return Array.from({ length: DEMO_CONVERSATION_COUNT }, (_unused, index) => buildPerson(DEMO_CUSTOMER_COUNT + index));
}

export const toPreviewNumber = (person: DemoPerson): string => `${PREVIEW_PREFIX}${person.phone}`;
