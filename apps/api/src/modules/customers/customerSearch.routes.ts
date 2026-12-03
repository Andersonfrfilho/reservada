// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { CustomerModule } from '@adatechnology/customer-module';
import { sessions } from '@adatechnology/meta-whatsapp-module';
import { customerDocuments, customerPhones, customers } from '@adatechnology/customer-module/schema';
import { and, asc, eq, exists, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';

import type { Database } from '@/infra/database/connection';
import { LIVE_RESERVATION_STATUSES } from '@/modules/reservations/reservation.types';
import { reservations } from '@/infra/database/schema';
import { buildOrderBy, csvEnumList, sortFields } from '@/shared/http/listQuery';
import { ROUTE_AUTH, defineRoute, type RouteDefinition } from '@/infra/http/http.types';
import { actorOf } from '@/modules/staff/staff.routes';
import { PERMISSION } from '@/modules/staff/shared/permissions.constant';
import { BUSINESS_TIME_ZONE, readLocalClock } from '@/shared/time/dates';
import { canonicalPhone, canonicalPhoneSql, formatPhone } from '@/shared/text/formatters';

import { CUSTOMERS_BASE_PATH } from './customersModule';

const MAXIMUM_PER_PAGE = 100;
const DEFAULT_PER_PAGE = 20;
const MINIMUM_DIGITS_TO_MATCH = 3;
const LOCAL_PHONE_LENGTHS = [10, 11];
const FULL_PHONE_LENGTHS = [12, 13];
const COUNTRY_PREFIX = '55';
const VISIBLE_PHONE_DIGITS = 4;

const SORT_FIELD = { NAME: 'name', EMAIL: 'email', CREATED_AT: 'createdAt' } as const;
const HAS = { EMAIL: 'email', RESERVATIONS: 'reservations', CONVERSATIONS: 'conversations' } as const;

// "Reserva" filter: the customer's phone (canonical) appears in reservations of that situation; quotes never count.
export const RESERVATION_FILTER = {
  ANY: 'any', PENDING: 'pending', UPCOMING: 'upcoming', STAYING_NOW: 'staying_now', STAYED: 'stayed', NONE: 'none',
} as const;
const RESERVATION_FILTER_VALUES = Object.values(RESERVATION_FILTER) as [string, ...string[]];

const querySchema = z.object({
  search: z.string().trim().max(80).optional(),
  ...sortFields([SORT_FIELD.NAME, SORT_FIELD.EMAIL, SORT_FIELD.CREATED_AT]),
  has: csvEnumList([HAS.EMAIL, HAS.RESERVATIONS, HAS.CONVERSATIONS]),
  reservation: csvEnumList(RESERVATION_FILTER_VALUES),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(MAXIMUM_PER_PAGE).default(DEFAULT_PER_PAGE),
});

// Compares digits only: mask, spaces, parentheses and +55 are ignored, and a full number matches with or without the ninth digit.
export function toPhoneSearchDigits(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < MINIMUM_DIGITS_TO_MATCH) return undefined;
  if (LOCAL_PHONE_LENGTHS.includes(digits.length)) return canonicalPhone(`${COUNTRY_PREFIX}${digits}`);
  if (FULL_PHONE_LENGTHS.includes(digits.length) && digits.startsWith(COUNTRY_PREFIX)) return canonicalPhone(digits);
  return digits;
}

function escapeLike(text: string): string {
  return text.replace(/[%_\\]/g, (character) => `\\${character}`);
}

function maskedPhone(number: string): string {
  const formatted = formatPhone(number);
  if (/^\(\d{2}\) \d+-\d{4}$/.test(formatted)) return formatted.replace(/(\) )\d+(-\d{4})$/, '$1•••••$2');
  return `+${'•'.repeat(Math.max(number.length - VISIBLE_PHONE_DIGITS, 0))}${number.slice(-VISIBLE_PHONE_DIGITS)}`;
}

function searchCondition(term: string): SQL | undefined {
  const conditions: SQL[] = [ilike(customers.name, `%${escapeLike(term)}%`), ilike(customers.email, `%${escapeLike(term)}%`)];
  const phoneDigits = toPhoneSearchDigits(term);
  if (phoneDigits) {
    const documentDigits = term.replace(/\D/g, '');
    conditions.push(exists(sqlPhoneExists(phoneDigits)));
    conditions.push(exists(sqlDocumentExists(documentDigits)));
  }
  return or(...conditions);
}

// "Has reservations / conversations": the customer's phone (canonical, with or without the ninth digit) appears in them.
function hasCondition(kind: string): SQL | undefined {
  const phone = canonicalPhoneSql(customerPhones.number);
  if (kind === HAS.EMAIL) return sql`(${customers.email} is not null and ${customers.email} <> '')`;
  if (kind === HAS.RESERVATIONS) {
    return sql`exists (select 1 from ${customerPhones} where ${customerPhones.customerId} = ${customers.id} and exists
      (select 1 from ${reservations} where ${reservations.tenantId} = ${customers.companyId} and ${canonicalPhoneSql(reservations.guestPhone)} = ${phone}))`;
  }
  if (kind === HAS.CONVERSATIONS) {
    return sql`exists (select 1 from ${customerPhones} where ${customerPhones.customerId} = ${customers.id} and exists
      (select 1 from ${sessions} where ${sessions.companyId} = ${customers.companyId} and ${canonicalPhoneSql(sessions.whatsappNumber)} = ${phone}))`;
  }
  return undefined;
}

function reservationSituation(filter: string, today: string): SQL {
  const stay = sql`${reservations.kind} = 'lodging' and ${inArray(reservations.status, [...LIVE_RESERVATION_STATUSES])}`;
  const end = sql`coalesce(${reservations.checkOut}, ${reservations.checkIn})`;
  if (filter === RESERVATION_FILTER.PENDING) return sql`${reservations.status} = 'pending'`;
  if (filter === RESERVATION_FILTER.UPCOMING) return sql`${inArray(reservations.status, [...LIVE_RESERVATION_STATUSES])} and ${reservations.checkIn} > ${today}`;
  if (filter === RESERVATION_FILTER.STAYING_NOW) return sql`${stay} and ${reservations.checkIn} <= ${today} and ${end} >= ${today}`;
  if (filter === RESERVATION_FILTER.STAYED) return sql`${stay} and ${end} < ${today}`;
  return sql`true`;
}

// One `exists` per selected situation, joined by OR; "none" is the negation of any reservation.
export function reservationCondition(params: { readonly filters: readonly string[]; readonly today: string }): SQL | undefined {
  if (params.filters.length === 0) return undefined;
  const phone = canonicalPhoneSql(customerPhones.number);
  const matching = (situation: SQL): SQL => sql`exists (select 1 from ${customerPhones} where ${customerPhones.customerId} = ${customers.id} and exists
    (select 1 from ${reservations} where ${reservations.tenantId} = ${customers.companyId} and ${reservations.requestType} = 'reservation'
      and ${canonicalPhoneSql(reservations.guestPhone)} = ${phone} and ${situation}))`;
  const conditions = params.filters.map((filter) => (filter === RESERVATION_FILTER.NONE ? sql`not ${matching(sql`true`)}` : matching(reservationSituation(filter, params.today))));
  return or(...conditions);
}

function sqlPhoneExists(digits: string) {
  return sql`(select 1 from ${customerPhones} where ${customerPhones.customerId} = ${customers.id} and ${customerPhones.number} like ${`%${digits}%`})`;
}

function sqlDocumentExists(digits: string) {
  return sql`(select 1 from ${customerDocuments} where ${customerDocuments.customerId} = ${customers.id} and regexp_replace(${customerDocuments.value}, '\\D', '', 'g') like ${`%${digits}%`})`;
}

export function buildCustomerSearchRoutes(dependencies: { readonly database: Database; readonly customers: CustomerModule }): RouteDefinition[] {
  const { database } = dependencies;
  return [
    defineRoute({
      method: 'GET', path: `${CUSTOMERS_BASE_PATH}/list`, auth: ROUTE_AUTH.STAFF, permission: PERMISSION.CUSTOMERS_READ, tag: 'Clientes',
      summary: 'Lista clientes; a busca compara nome, e-mail, documento e telefone (só dígitos)',
      querySchema,
      handler: async (context) => {
        const { tenantId } = actorOf(context);
        const { search, page, perPage, sortBy, sortDirection, has, reservation } = context.query;
        const today = readLocalClock({ now: new Date(), timezone: BUSINESS_TIME_ZONE }).date;
        const term = search ?? '';
        const scope = and(eq(customers.companyId, tenantId), isNull(customers.deletedAt), term ? searchCondition(term) : undefined,
          ...(has ?? []).map(hasCondition), reservationCondition({ filters: reservation ?? [], today }));
        const [rows, [counted], settings] = await Promise.all([
          database.select({ id: customers.id, name: customers.name, email: customers.email, createdAt: customers.createdAt }).from(customers).where(scope)
            .orderBy(...buildOrderBy({ sortBy, sortDirection, columns: { name: customers.name, email: customers.email, createdAt: customers.createdAt }, fallback: [asc(customers.name), asc(customers.id)] })).limit(perPage).offset((page - 1) * perPage),
          database.select({ total: sql<number>`count(*)::int` }).from(customers).where(scope),
          dependencies.customers.useCases.getSettings.execute({ companyId: tenantId }),
        ]);
        const ids = rows.map((row) => row.id);
        const phoneRows = ids.length === 0 ? [] : await database.select({ customerId: customerPhones.customerId, number: customerPhones.number, isPrimary: customerPhones.isPrimary, isWhatsApp: customerPhones.isWhatsApp })
          .from(customerPhones).where(inArray(customerPhones.customerId, ids));
        const phoneOf = (customerId: string): string | undefined => {
          const own = phoneRows.filter((phone) => phone.customerId === customerId);
          return (own.find((phone) => phone.isWhatsApp) ?? own.find((phone) => phone.isPrimary) ?? own[0])?.number;
        };
        const data = rows.map((row) => {
          const number = phoneOf(row.id);
          return { ...row, phone: number ? (settings.maskPhoneInList ? maskedPhone(number) : formatPhone(number)) : null };
        });
        return { data, pagination: { total: counted?.total ?? 0, page, perPage } };
      },
    }),
  ];
}
