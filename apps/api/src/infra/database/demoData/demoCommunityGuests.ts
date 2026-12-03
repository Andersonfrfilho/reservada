// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CommunityAuthorContext } from '@adatechnology/content-module';

import { environment } from '@/config/environment';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { toDefaultDisplayName } from '@/modules/content/communityAuthor.adapter';
import { GuestsService } from '@/modules/guests/guests.service';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { addDaysToIso } from '@/shared/time/dates';

import type { Database } from '../connection';
import { DEMO_COMMUNITY_FIRST_PHONE_NUMBER, DEMO_EMAIL_DOMAIN, DEMO_PHONE_PREFIX, LOCAL_IP, MILLISECONDS_PER_DAY } from './demoData.constant';

export type DemoGuestSpec = { readonly fullName: string; readonly emailName: string };

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const FIRST_STAY_DAYS_AGO = 200;
const DAYS_BETWEEN_STAYS = 6;
const NIGHTS = 2;
const CPF_BASE_SEED = 31_000;
const CPF_SEED_STEP = 7_919;
const CPF_BASE_DIGITS = 9;

function checkDigit(digits: readonly number[]): number {
  const sum = digits.reduce((total, digit, index) => total + digit * (digits.length + 1 - index), 0);
  const remainder = (sum * 10) % 11;
  return remainder === 10 ? 0 : remainder;
}

// Arithmetically valid, derived from the position: never a real person's number.
function buildFictionalCpf(position: number): string {
  const base = String(100_000_000 + (CPF_BASE_SEED + position) * CPF_SEED_STEP).slice(0, CPF_BASE_DIGITS).split('').map(Number);
  const first = checkDigit(base);
  return [...base, first, checkDigit([...base, first])].join('');
}

const toIsoDate = (date: Date): string => date.toISOString().slice(0, 10);

// Each guest gets an account and one confirmed lodging stay that is already over, which is what lets them write.
export async function createDemoCommunityGuests(params: { readonly database: Database; readonly tenantId: string; readonly staffId: string | undefined; readonly specs: readonly DemoGuestSpec[] }): Promise<readonly CommunityAuthorContext[]> {
  const { database, tenantId } = params;
  const reservations = new ReservationsService(database, new ContactsRepository(), new RealtimeHub());
  const guests = new GuestsService(database, reservations, environment.GUEST_IDENTITY_PEPPER ?? '');
  const contexts: CommunityAuthorContext[] = [];
  for (const [position, spec] of params.specs.entries()) {
    const phone = `${DEMO_PHONE_PREFIX}${String(DEMO_COMMUNITY_FIRST_PHONE_NUMBER + position).padStart(3, '0')}`;
    const { guest } = await guests.linkAccount({ tenantId, phone, cpf: buildFictionalCpf(position), name: spec.fullName, email: `${spec.emailName}@${DEMO_EMAIL_DOMAIN}`, ip: LOCAL_IP });
    const checkIn = toIsoDate(new Date(Date.now() - (FIRST_STAY_DAYS_AGO + position * DAYS_BETWEEN_STAYS) * MILLISECONDS_PER_DAY));
    const stay = await reservations.create({
      executor: database, tenantId, channel: 'site', guestAccountId: guest.id,
      input: { kind: 'lodging', packageId: null, guestName: spec.fullName, guestPhone: phone, guestEmail: null, checkIn, checkOut: addDaysToIso({ isoDate: checkIn, days: NIGHTS }), guests: 2, notes: '' },
    });
    await reservations.setStatus({ tenantId, actorId: params.staffId ?? NIL_UUID, ip: LOCAL_IP, reservationId: stay.id, status: 'confirmed', note: '' });
    contexts.push({ companyId: tenantId, accountId: guest.id, defaultDisplayName: toDefaultDisplayName(spec.fullName), referenceMonth: checkIn.slice(0, 7) });
  }
  return contexts;
}
