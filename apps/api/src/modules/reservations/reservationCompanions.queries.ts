// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { asc, count, eq, inArray } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { reservationCompanions } from '@/infra/database/schema';

import { toCompanionView, type CompanionView } from './reservationCompanion.types';

export async function listCompanionViews(params: { readonly executor: DatabaseExecutor; readonly reservationId: string }): Promise<CompanionView[]> {
  const rows = await params.executor.select().from(reservationCompanions)
    .where(eq(reservationCompanions.reservationId, params.reservationId)).orderBy(asc(reservationCompanions.position));
  return rows.map(toCompanionView);
}

export async function countCompanionsByReservation(params: { readonly executor: DatabaseExecutor; readonly reservationIds: readonly string[] }): Promise<Map<string, number>> {
  if (params.reservationIds.length === 0) return new Map();
  const rows = await params.executor.select({ reservationId: reservationCompanions.reservationId, total: count() }).from(reservationCompanions)
    .where(inArray(reservationCompanions.reservationId, [...params.reservationIds])).groupBy(reservationCompanions.reservationId);
  return new Map(rows.map((row) => [row.reservationId, row.total]));
}
