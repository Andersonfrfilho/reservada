// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, eq, inArray } from 'drizzle-orm';

import type { DatabaseExecutor } from '@/infra/database/connection';
import { reservationAddons } from '@/infra/database/schema';
import type { AddonView } from '@/shared/booking/addons';

import type { ReservationAddonView } from './reservation.types';

export async function listAddonsByReservation(params: { readonly executor: DatabaseExecutor; readonly reservationIds: readonly string[] }): Promise<Map<string, ReservationAddonView[]>> {
  const addonsByReservation = new Map<string, ReservationAddonView[]>();
  if (params.reservationIds.length === 0) return addonsByReservation;
  const rows = await params.executor.select().from(reservationAddons)
    .where(inArray(reservationAddons.reservationId, [...params.reservationIds])).orderBy(asc(reservationAddons.createdAt), asc(reservationAddons.label));
  for (const row of rows) {
    const list = addonsByReservation.get(row.reservationId) ?? [];
    list.push({ productId: row.productId, label: row.label, priceCents: row.priceCents });
    addonsByReservation.set(row.reservationId, list);
  }
  return addonsByReservation;
}

export type AddonChange = { readonly keptIds: readonly string[]; readonly added: readonly AddonView[] };

// Keeps the rows (and their snapshots) of the add-ons still chosen, adds the new ones from today's catalog and removes the rest.
export async function replaceReservationAddons(params: {
  readonly executor: DatabaseExecutor; readonly tenantId: string; readonly reservationId: string; readonly change: AddonChange;
}): Promise<void> {
  const { executor, reservationId, change } = params;
  const stored = await executor.select({ productId: reservationAddons.productId }).from(reservationAddons).where(eq(reservationAddons.reservationId, reservationId));
  const wanted = new Set([...change.keptIds, ...change.added.map((addon) => addon.id)]);
  const removed = stored.map((row) => row.productId).filter((id) => !wanted.has(id));
  if (removed.length > 0) await executor.delete(reservationAddons).where(and(eq(reservationAddons.reservationId, reservationId), inArray(reservationAddons.productId, removed)));
  const storedIds = new Set(stored.map((row) => row.productId));
  const fresh = change.added.filter((addon) => !storedIds.has(addon.id));
  if (fresh.length > 0) {
    await executor.insert(reservationAddons).values(fresh.map((addon) => ({
      tenantId: params.tenantId, reservationId, productId: addon.id, label: addon.name, priceCents: addon.priceCents,
    })));
  }
}
