// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq, sql } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import { canonicalPhone, canonicalPhoneSql } from '@/shared/text/formatters';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

type Context = Record<string, unknown>;

const logger = createLogger('whatsapp.conversation-summary');
const withoutDetails = (error: unknown): Context => { logger.warn('summary details not read', { error: describeError(error) }); return {}; };
type Profile = { readonly key?: unknown; readonly label?: unknown };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined);

async function findReservationDetails(params: { readonly database: Database; readonly tenantId: string; readonly code: string }): Promise<Context> {
  const [row] = await params.database.select({
    packageName: reservations.packageName, priceOptionLabel: reservations.priceOptionLabel, estimatedPriceCents: reservations.estimatedPriceCents,
    discountedPriceCents: reservations.discountedPriceCents, guestEmail: reservations.guestEmail, status: reservations.status,
  }).from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code))).limit(1);
  if (!row) return {};
  return Object.fromEntries(Object.entries({
    packageName: row.packageName, priceOptionLabel: row.priceOptionLabel, guestEmail: row.guestEmail, reservationStatus: row.status,
    estimatedPriceCents: row.discountedPriceCents ?? row.estimatedPriceCents,
  }).filter(([, value]) => value !== null && value !== undefined));
}

// A guest who came from the site (or a call by template) has no robot answers: the summary shows that phone's latest reservation.
async function findLatestReservationByPhone(params: { readonly database: Database; readonly tenantId: string; readonly phone: string }): Promise<Context> {
  const [row] = await params.database.select({
    code: reservations.code, kind: reservations.kind, checkIn: reservations.checkIn, checkOut: reservations.checkOut, adults: reservations.adults,
    children: reservations.children, childrenAges: reservations.childrenAges, guestName: reservations.guestName, notes: reservations.notes,
  }).from(reservations)
    .where(and(eq(reservations.tenantId, params.tenantId), sql`${canonicalPhoneSql(reservations.guestPhone)} = ${canonicalPhone(params.phone)}`))
    .orderBy(desc(reservations.createdAt)).limit(1);
  if (!row || row.kind === 'restaurant') return {};
  return Object.fromEntries(Object.entries({
    reservationCode: row.code, reservationKind: row.kind, checkIn: row.checkIn, checkOut: row.checkOut, adults: row.adults, children: row.children,
    childrenAges: row.childrenAges, guestName: row.guestName, notes: row.notes.trim() === '' ? null : row.notes,
  }).filter(([, value]) => value !== null && value !== undefined));
}

async function findPackageDetails(params: { readonly database: Database; readonly tenantId: string; readonly packageId: string; readonly priceOption: string | undefined }): Promise<Context> {
  const rows = await params.database.execute(sql`SELECT name, attributes->'details'->'pricing'->'profiles' AS profiles FROM catalog.products
    WHERE id = ${params.packageId} AND company_id = ${params.tenantId} LIMIT 1`);
  const row = rows[0] as { readonly name?: unknown; readonly profiles?: unknown } | undefined;
  if (!row) return {};
  const profiles = Array.isArray(row.profiles) ? (row.profiles as Profile[]) : [];
  const label = params.priceOption ? textOf(profiles.find((profile) => profile.key === params.priceOption)?.label) : undefined;
  return { ...(textOf(row.name) ? { packageName: row.name } : {}), ...(label ? { priceOptionLabel: label } : {}) };
}

// Each lookup is a refinement: one failing leaves the summary with what the robot collected.
// The robot keeps ids and codes as it goes; the summary shows names. What the context does not name is read from the package or the reservation.
export async function withSummaryDetails(params: {
  readonly database: Database; readonly tenantId: string; readonly context: Context; readonly whatsappNumber?: string | undefined;
}): Promise<Context> {
  const hasRobotAnswers = textOf(params.context['reservationKind']) !== undefined || textOf(params.context['reservationCode']) !== undefined;
  const fromPhone = !hasRobotAnswers && params.whatsappNumber
    ? await findLatestReservationByPhone({ database: params.database, tenantId: params.tenantId, phone: params.whatsappNumber }).catch(withoutDetails) : {};
  const context = { ...fromPhone, ...Object.fromEntries(Object.entries(params.context).filter(([, value]) => value !== null && value !== undefined && value !== '')) };
  const code = textOf(context['reservationCode']);
  const packageId = textOf(context['packageId']);
  const [fromReservation, fromPackage] = await Promise.all([
    code ? findReservationDetails({ database: params.database, tenantId: params.tenantId, code }).catch(withoutDetails) : {},
    packageId && UUID_PATTERN.test(packageId)
      ? findPackageDetails({ database: params.database, tenantId: params.tenantId, packageId, priceOption: textOf(context['priceOption']) }).catch(withoutDetails) : {},
  ]);
  const collected = Object.fromEntries(Object.entries(context).filter(([, value]) => value !== null && value !== undefined && value !== ''));
  return { ...fromPackage, ...fromReservation, ...collected };
}
