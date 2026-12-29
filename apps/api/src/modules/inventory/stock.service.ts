// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, asc, between, desc, eq, inArray, isNull, notExists, or, sql } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { bookableResources, reservationResourceClaims, reservations, stockChaletPlans, stockItems, stockMovements, stockStayChecks, type StockCheckOutLine, type StockPlanLine } from '@/infra/database/schema';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

type Actor = { readonly tenantId: string; readonly actorId: string };
type StockItemInput = Pick<typeof stockItems.$inferInsert, 'name' | 'unit' | 'kind' | 'minimum'>;
type Movement = typeof stockMovements.$inferInsert;
type ManualMovement = Pick<Movement, 'itemId' | 'quantity' | 'fromResourceId' | 'toResourceId' | 'note'> & {
  readonly requestId: string;
  readonly kind: Exclude<Movement['kind'], 'consumption' | 'damage' | 'missing'>;
};
type StayKey = Actor & { readonly reservationId: string; readonly resourceId: string };

const OUT_KINDS = ['exit', 'loss', 'adjust_out', 'transfer', 'consumption', 'damage', 'missing'] as const;
const IN_KINDS = ['entry', 'adjust_in', 'transfer'] as const;
const STOCK_PLACES = { depot: 'Depósito', chalet: 'chalé' } as const;

function atLocation(column: typeof stockMovements.fromResourceId | typeof stockMovements.toResourceId, resourceId: string | null) {
  return resourceId === null ? isNull(column) : eq(column, resourceId);
}

async function balanceAt(executor: DatabaseExecutor, tenantId: string, itemId: string, resourceId: string | null): Promise<number> {
  const [row] = await executor.select({ quantity: sql<number>`COALESCE(SUM(
    CASE WHEN ${inArray(stockMovements.kind, [...IN_KINDS])} AND ${atLocation(stockMovements.toResourceId, resourceId)} THEN ${stockMovements.quantity} ELSE 0 END -
    CASE WHEN ${inArray(stockMovements.kind, [...OUT_KINDS])} AND ${atLocation(stockMovements.fromResourceId, resourceId)} THEN ${stockMovements.quantity} ELSE 0 END
  ), 0)`.mapWith(Number) }).from(stockMovements).where(and(eq(stockMovements.tenantId, tenantId), eq(stockMovements.itemId, itemId)));
  return row?.quantity ?? 0;
}

export async function stockBalances(executor: DatabaseExecutor, tenantId: string) {
  const totals = await executor.select({ itemId: stockMovements.itemId, kind: stockMovements.kind, from: stockMovements.fromResourceId,
    to: stockMovements.toResourceId, quantity: sql<number>`sum(${stockMovements.quantity})`.mapWith(Number) })
    .from(stockMovements).where(eq(stockMovements.tenantId, tenantId))
    .groupBy(stockMovements.itemId, stockMovements.kind, stockMovements.fromResourceId, stockMovements.toResourceId);
  const balances = new Map<string, { itemId: string; resourceId: string | null; quantity: number }>();
  function add(itemId: string, resourceId: string | null, delta: number): void {
    const key = `${itemId}:${resourceId ?? 'depot'}`;
    balances.set(key, { itemId, resourceId, quantity: (balances.get(key)?.quantity ?? 0) + delta });
  }
  for (const total of totals) {
    if (IN_KINDS.some((kind) => kind === total.kind)) add(total.itemId, total.to, total.quantity);
    if (OUT_KINDS.some((kind) => kind === total.kind)) add(total.itemId, total.from, -total.quantity);
  }
  return [...balances.values()];
}

async function lockResources(executor: DatabaseExecutor, tenantId: string, ids: readonly string[]): Promise<void> {
  const distinct = [...new Set(ids)];
  if (!distinct.length) return;
  const rows = await executor.select({ id: bookableResources.id }).from(bookableResources)
    .where(and(eq(bookableResources.tenantId, tenantId), inArray(bookableResources.id, distinct))).orderBy(bookableResources.id).for('update');
  if (rows.length !== distinct.length) throw new NotFoundError('Chalé');
}

async function lockItems(executor: DatabaseExecutor, tenantId: string, ids: string[]) {
  if (!ids.length) return new Map<string, typeof stockItems.$inferSelect>();
  const items = await executor.select().from(stockItems)
    .where(and(eq(stockItems.tenantId, tenantId), inArray(stockItems.id, ids))).orderBy(stockItems.id).for('update');
  if (items.length !== ids.length) throw new ValidationError('Use cada item do estoque uma única vez.');
  return new Map(items.map((item) => [item.id, item]));
}

function stayFilter(key: StayKey) {
  return and(eq(stockStayChecks.tenantId, key.tenantId), eq(stockStayChecks.reservationId, key.reservationId), eq(stockStayChecks.resourceId, key.resourceId));
}

export class StockService {
  constructor(private readonly database: Database) {}

  async view(tenantId: string, from: string, to: string) {
    const owned = eq(stockMovements.tenantId, tenantId);
    const selection = { reservationId: reservations.id, code: reservations.code, guestName: reservations.guestName,
      checkIn: reservations.checkIn, checkOut: reservations.checkOut };
    const [items, resources, balances, history, plans, bookings, checks] = await Promise.all([
      this.database.select().from(stockItems).where(eq(stockItems.tenantId, tenantId)).orderBy(stockItems.name),
      this.database.select({ id: bookableResources.id, name: bookableResources.name }).from(bookableResources)
        .where(eq(bookableResources.tenantId, tenantId)).orderBy(bookableResources.name),
      stockBalances(this.database, tenantId),
      this.database.select().from(stockMovements).where(owned).orderBy(desc(stockMovements.createdAt), desc(stockMovements.id)).limit(100),
      this.database.select().from(stockChaletPlans).where(eq(stockChaletPlans.tenantId, tenantId)),
      this.database.select({ ...selection, resourceId: reservationResourceClaims.resourceId }).from(reservationResourceClaims)
        .innerJoin(reservations, eq(reservationResourceClaims.reservationId, reservations.id))
        .innerJoin(bookableResources, eq(reservationResourceClaims.resourceId, bookableResources.id))
        .where(and(eq(reservationResourceClaims.tenantId, tenantId), eq(reservations.tenantId, tenantId), eq(bookableResources.tenantId, tenantId),
          eq(reservations.kind, 'lodging'), eq(reservations.status, 'confirmed'),
          or(between(reservations.checkIn, from, to), between(reservations.checkOut, from, to),
            and(sql`${reservations.checkIn} <= ${from}`, sql`${reservations.checkOut} >= ${to}`))))
        .orderBy(asc(reservations.checkIn)),
      this.database.select({ ...selection, check: stockStayChecks }).from(stockStayChecks)
        .innerJoin(reservations, eq(stockStayChecks.reservationId, reservations.id))
        .where(and(eq(stockStayChecks.tenantId, tenantId), eq(reservations.tenantId, tenantId),
          or(isNull(stockStayChecks.checkedAt), between(reservations.checkIn, from, to), between(reservations.checkOut, from, to)))),
    ]);
    const stays = new Map(bookings.map((booking) => [`${booking.reservationId}:${booking.resourceId}`, { ...booking, check: null as typeof stockStayChecks.$inferSelect | null }]));
    for (const { check, ...booking } of checks) stays.set(`${booking.reservationId}:${check.resourceId}`, { ...booking, resourceId: check.resourceId, check });
    return { items, resources, balances, history, plans,
      stays: [...stays.values()].sort((a, b) => a.checkIn.localeCompare(b.checkIn)) };
  }

  async replenishmentSnapshot(tenantId: string, from: string, to: string) {
    return this.database.transaction(async (tx) => {
      const prepared = tx.select({ id: stockStayChecks.reservationId }).from(stockStayChecks).where(and(
        eq(stockStayChecks.tenantId, tenantId), eq(stockStayChecks.reservationId, reservations.id),
        eq(stockStayChecks.resourceId, bookableResources.id),
      ));
      const arrivals = await tx.select({ resourceId: bookableResources.id, chalet: bookableResources.name, day: reservations.checkIn })
        .from(reservationResourceClaims).innerJoin(reservations, eq(reservations.id, reservationResourceClaims.reservationId))
        .innerJoin(bookableResources, eq(bookableResources.id, reservationResourceClaims.resourceId))
        .where(and(eq(reservationResourceClaims.tenantId, tenantId), eq(reservations.tenantId, tenantId), eq(bookableResources.tenantId, tenantId),
          eq(reservations.kind, 'lodging'), eq(reservations.status, 'confirmed'), between(reservations.checkIn, from, to), notExists(prepared)))
        .orderBy(reservations.checkIn, bookableResources.name, bookableResources.id);
      const items = await tx.select().from(stockItems).where(eq(stockItems.tenantId, tenantId)).orderBy(stockItems.name, stockItems.id);
      const balances = await stockBalances(tx, tenantId);
      const plans = await tx.select().from(stockChaletPlans).where(eq(stockChaletPlans.tenantId, tenantId));
      const openChecks = await tx.select({ resourceId: stockStayChecks.resourceId }).from(stockStayChecks)
        .where(and(eq(stockStayChecks.tenantId, tenantId), isNull(stockStayChecks.checkedAt)));
      return { arrivals, items, balances, plans, openChecks };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  async create(tenantId: string, item: StockItemInput) {
    const [created] = await this.database.insert(stockItems).values({ tenantId, ...item }).onConflictDoNothing().returning();
    if (!created) throw new ValidationError('Já existe um item com esse nome.');
    return created;
  }

  async update(tenantId: string, itemId: string, minimum: number) {
    const [updated] = await this.database.update(stockItems).set({ minimum })
      .where(and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, itemId))).returning();
    if (!updated) throw new NotFoundError('Item do estoque');
    return updated;
  }

  async move(actor: Actor, movement: ManualMovement) {
    const { fromResourceId = null, toResourceId = null, kind, itemId } = movement;
    const isTransfer = kind === 'transfer';
    const isIncoming = kind === 'entry' || kind === 'adjust_in';
    if ((isTransfer && fromResourceId === toResourceId) || (!isTransfer && (isIncoming ? fromResourceId !== null : toResourceId !== null))) {
      throw new ValidationError('Selecione origem e destino válidos.');
    }
    return this.database.transaction(async (tx) => {
      await lockResources(tx, actor.tenantId, [fromResourceId, toResourceId].filter((id): id is string => id !== null));
      const items = await lockItems(tx, actor.tenantId, [itemId]);
      const [previous] = await tx.select().from(stockMovements).where(and(eq(stockMovements.tenantId, actor.tenantId), eq(stockMovements.requestId, movement.requestId)));
      if (previous) {
        if (previous.itemId !== itemId || previous.kind !== kind || previous.quantity !== movement.quantity
          || previous.fromResourceId !== fromResourceId || previous.toResourceId !== toResourceId || previous.note !== (movement.note ?? '')) {
          throw new ValidationError('Este envio já registrou outra movimentação.');
        }
        return previous;
      }
      if (!isIncoming) {
        await assertNoOpenStay(tx, actor.tenantId, fromResourceId);
        await requireBalance(tx, actor.tenantId, itemId, fromResourceId, movement.quantity, items.get(itemId)?.name);
      }
      await assertNoOpenStay(tx, actor.tenantId, toResourceId);
      const [created] = await tx.insert(stockMovements).values({ ...actor, ...movement, fromResourceId, toResourceId })
        .onConflictDoNothing().returning();
      if (!created) throw new ValidationError('Este envio já registrou outra movimentação.');
      return created;
    });
  }

  async savePlan(actor: Actor, resourceId: string, lines: StockPlanLine[]): Promise<void> {
    await this.database.transaction(async (tx) => {
      await lockResources(tx, actor.tenantId, [resourceId]);
      await lockItems(tx, actor.tenantId, lines.map((line) => line.itemId));
      await tx.insert(stockChaletPlans).values({ tenantId: actor.tenantId, resourceId, lines })
        .onConflictDoUpdate({ target: stockChaletPlans.resourceId, set: { lines } });
    });
  }

  async prepare(key: StayKey, supplied: StockPlanLine[]) {
    return this.database.transaction(async (tx) => {
      await lockResources(tx, key.tenantId, [key.resourceId]);
      const [existing] = await tx.select().from(stockStayChecks).where(stayFilter(key));
      if (existing) {
        if (!equalLines(existing.supplied, supplied)) throw new ValidationError('Já existe uma conferência de entrada para esta estadia. Atualize a página.');
        return existing;
      }
      await assertNoOpenStay(tx, key.tenantId, key.resourceId);
      const [reservation] = await tx.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.id, key.reservationId),
        eq(reservations.tenantId, key.tenantId), eq(reservations.kind, 'lodging'), eq(reservations.status, 'confirmed'))).for('update');
      if (!reservation) throw new NotFoundError('Reserva confirmada');
      const [claim] = await tx.select({ id: reservationResourceClaims.resourceId }).from(reservationResourceClaims)
        .where(and(eq(reservationResourceClaims.tenantId, key.tenantId), eq(reservationResourceClaims.reservationId, key.reservationId),
          eq(reservationResourceClaims.resourceId, key.resourceId)));
      if (!claim) throw new ValidationError('O chalé precisa estar vinculado à reserva.');
      const [plan] = await tx.select().from(stockChaletPlans).where(and(eq(stockChaletPlans.tenantId, key.tenantId), eq(stockChaletPlans.resourceId, key.resourceId)));
      if (!plan?.lines.length || !sameItems(plan.lines, supplied)) throw new ValidationError('Confira todos os itens da lista atual do chalé.');
      const items = await lockItems(tx, key.tenantId, supplied.map((line) => line.itemId));
      const movements: Movement[] = [];
      for (const line of supplied) {
        const current = await balanceAt(tx, key.tenantId, line.itemId, key.resourceId);
        const needed = line.quantity - current;
        if (needed < 0) throw new ValidationError(`O saldo do chalé para ${items.get(line.itemId)?.name ?? 'o item'} é maior que a quantidade informada. Ajuste o saldo antes do preparo.`);
        if (needed === 0) continue;
        await requireBalance(tx, key.tenantId, line.itemId, null, needed, items.get(line.itemId)?.name);
        movements.push({ tenantId: key.tenantId, actorId: key.actorId, reservationId: key.reservationId,
          itemId: line.itemId, kind: 'transfer', toResourceId: key.resourceId, quantity: needed, note: 'Preparo da estadia' });
      }
      if (movements.length) await tx.insert(stockMovements).values(movements);
      const [check] = await tx.insert(stockStayChecks).values({ tenantId: key.tenantId, reservationId: key.reservationId,
        resourceId: key.resourceId, preparedBy: key.actorId, supplied }).returning();
      return check;
    });
  }

  async checkOut(key: StayKey, returned: StockCheckOutLine[]) {
    return this.database.transaction(async (tx) => {
      await lockResources(tx, key.tenantId, [key.resourceId]);
      const [check] = await tx.select().from(stockStayChecks).where(stayFilter(key));
      if (!check) throw new NotFoundError('Conferência de entrada');
      if (check.checkedAt) {
        if (!check.returned || !equalLines(check.returned, returned)) throw new ValidationError('Já existe uma conferência de saída para esta estadia. Atualize a página.');
        return check;
      }
      if (!sameItems(check.supplied, returned)) throw new ValidationError('Confira todos os itens registrados na entrada.');
      const items = await lockItems(tx, key.tenantId, returned.map((line) => line.itemId));
      const movements: Movement[] = [];
      for (const line of returned) {
        const item = items.get(line.itemId);
        const supplied = check.supplied.find((entry) => entry.itemId === line.itemId)?.quantity ?? 0;
        const consumed = supplied - line.remaining - line.damaged - line.missing;
        if (consumed < 0 || (item?.kind === 'reusable' && consumed !== 0)) {
          throw new ValidationError(`Revise as quantidades de ${item?.name ?? 'um item'}.`);
        }
        await requireBalance(tx, key.tenantId, line.itemId, key.resourceId, consumed + line.damaged + line.missing, item?.name);
        for (const [kind, quantity] of [['consumption', consumed], ['damage', line.damaged], ['missing', line.missing]] as const) {
          if (quantity > 0) movements.push({ tenantId: key.tenantId, actorId: key.actorId, reservationId: key.reservationId,
            itemId: line.itemId, fromResourceId: key.resourceId, kind, quantity, note: 'Conferência de saída' });
        }
      }
      if (movements.length) await tx.insert(stockMovements).values(movements);
      const [updated] = await tx.update(stockStayChecks).set({ checkedAt: new Date(), checkedBy: key.actorId, returned }).where(stayFilter(key)).returning();
      return updated;
    });
  }
}

function sameItems(expected: readonly { itemId: string }[], actual: readonly { itemId: string }[]): boolean {
  const items = new Set(actual.map((line) => line.itemId));
  return items.size === expected.length && actual.length === expected.length && expected.every((line) => items.has(line.itemId));
}

function equalLines(expected: readonly { itemId: string }[], actual: readonly { itemId: string }[]): boolean {
  if (!sameItems(expected, actual)) return false;
  const byItem = new Map(actual.map((line) => [line.itemId, line]));
  // JSONB can return keys in a different order from the input.
  return expected.every((line) => {
    const candidate = byItem.get(line.itemId);
    return candidate !== undefined && Object.entries(line).every(([key, value]) => Object.entries(candidate).some(([field, current]) => field === key && current === value));
  });
}

async function assertNoOpenStay(executor: DatabaseExecutor, tenantId: string, resourceId: string | null): Promise<void> {
  if (resourceId === null) return;
  const [open] = await executor.select({ id: stockStayChecks.reservationId }).from(stockStayChecks)
    .where(and(eq(stockStayChecks.tenantId, tenantId), eq(stockStayChecks.resourceId, resourceId), isNull(stockStayChecks.checkedAt)));
  if (open) throw new ValidationError('Conclua a conferência de saída do chalé antes de alterar o estoque dele.');
}

export async function requireBalance(executor: DatabaseExecutor, tenantId: string, itemId: string, resourceId: string | null, quantity: number, name?: string): Promise<void> {
  if (quantity > 0 && (await balanceAt(executor, tenantId, itemId, resourceId)) < quantity) {
    throw new ValidationError(`Saldo insuficiente para ${name ?? 'o item'} (${resourceId ? STOCK_PLACES.chalet : STOCK_PLACES.depot}).`);
  }
}
