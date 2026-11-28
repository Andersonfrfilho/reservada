// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, count, eq, inArray } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { reservationCompanions } from '@/infra/database/schema';

import { slotOfPosition, maskCompanionDocument, toCompanionView, type CompanionDocumentKind, type CompanionRow, type CompanionView } from './reservationCompanion.types';

export async function listCompanionRows(params: { readonly executor: DatabaseExecutor; readonly reservationId: string }): Promise<CompanionRow[]> {
  return params.executor.select().from(reservationCompanions)
    .where(eq(reservationCompanions.reservationId, params.reservationId)).orderBy(asc(reservationCompanions.position));
}

export async function listCompanionViews(params: { readonly executor: DatabaseExecutor; readonly reservationId: string }): Promise<CompanionView[]> {
  return (await listCompanionRows(params)).map(toCompanionView);
}

export async function countCompanionsByReservation(params: { readonly executor: DatabaseExecutor; readonly reservationIds: readonly string[] }): Promise<Map<string, number>> {
  if (params.reservationIds.length === 0) return new Map();
  const rows = await params.executor.select({ reservationId: reservationCompanions.reservationId, total: count() }).from(reservationCompanions)
    .where(inArray(reservationCompanions.reservationId, [...params.reservationIds])).groupBy(reservationCompanions.reservationId);
  return new Map(rows.map((row) => [row.reservationId, row.total]));
}

// Masked documents only, in the companions' order: what a list or an export may carry.
export async function listMaskedDocumentsByReservation(params: { readonly executor: DatabaseExecutor; readonly reservationIds: readonly string[] }): Promise<Map<string, string[]>> {
  const documentsByReservation = new Map<string, string[]>();
  if (params.reservationIds.length === 0) return documentsByReservation;
  const rows = await params.executor.select({ reservationId: reservationCompanions.reservationId, kind: reservationCompanions.documentKind, value: reservationCompanions.documentValue })
    .from(reservationCompanions).where(inArray(reservationCompanions.reservationId, [...params.reservationIds]))
    .orderBy(asc(reservationCompanions.reservationId), asc(reservationCompanions.position));
  for (const row of rows) {
    if (!row.kind || !row.value) continue;
    const masked = maskCompanionDocument({ kind: row.kind as CompanionDocumentKind, value: row.value });
    documentsByReservation.set(row.reservationId, [...(documentsByReservation.get(row.reservationId) ?? []), masked]);
  }
  return documentsByReservation;
}

// Name and birth date of the companions that gave one; staff-only surprise data, never part of a list view or an export.
export async function listCompanionBirthdays(params: { readonly executor: DatabaseExecutor; readonly reservationIds: readonly string[] }): Promise<Map<string, { readonly name: string; readonly birthDate: string }[]>> {
  const birthdays = new Map<string, { readonly name: string; readonly birthDate: string }[]>();
  if (params.reservationIds.length === 0) return birthdays;
  const rows = await params.executor.select({ reservationId: reservationCompanions.reservationId, name: reservationCompanions.name, birthDate: reservationCompanions.birthDate })
    .from(reservationCompanions).where(inArray(reservationCompanions.reservationId, [...params.reservationIds])).orderBy(asc(reservationCompanions.reservationId), asc(reservationCompanions.position));
  for (const row of rows) {
    if (row.birthDate) birthdays.set(row.reservationId, [...(birthdays.get(row.reservationId) ?? []), { name: row.name, birthDate: row.birthDate }]);
  }
  return birthdays;
}

// The age of a child companion is the one of the same child slot in the booking: rewritten whenever the ages change.
export async function syncChildAges(params: { readonly executor: DatabaseExecutor; readonly reservationId: string; readonly childrenAges: readonly number[] }): Promise<void> {
  const rows = (await listCompanionRows(params)).filter((row) => row.ageGroup === 'child');
  for (const row of rows) {
    const age = params.childrenAges[slotOfPosition(row)] ?? null;
    if (age !== row.childAge) await params.executor.update(reservationCompanions).set({ childAge: age, updatedAt: new Date() }).where(and(eq(reservationCompanions.id, row.id)));
  }
}
