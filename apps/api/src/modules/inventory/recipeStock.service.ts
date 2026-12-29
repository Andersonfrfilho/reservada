// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { areUnitsCompatible, calculateIngredientNeedsExact, convertQuantity, formatDecimal, isRecipeUnit, rational, ROUNDING, roundToScale,
  type RecipeUnit, type StockLevelPort } from '@adatechnology/recipe-contracts';
import { createRecipeModule } from '@adatechnology/recipe-module';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { advanceOrderItems, stockItems, stockMovements } from '@/infra/database/schema';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { requireBalance, stockBalances } from './stock.service';

const STOCK_SCALE = 3;
const STOCK_MULTIPLIER = 1_000n;
const MAX_MOVEMENT = 2_147_483_647n;

function stockUnitOf(unit: string): RecipeUnit | undefined {
  const normalized = unit.trim().toLowerCase();
  return isRecipeUnit(normalized) ? normalized : undefined;
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const failure = error as { code?: string; cause?: { code?: string } };
  return failure.code === '23505' || failure.cause?.code === '23505';
}

export class RecipeStockService implements StockLevelPort {
  private readonly ingredients;

  constructor(private readonly database: Database) {
    this.ingredients = createRecipeModule({ db: database }).useCases.findIngredients;
  }

  async link(tenantId: string, itemId: string, ingredientId: string | null) {
    const filter = and(eq(stockItems.tenantId, tenantId), eq(stockItems.id, itemId));
    const [item] = await this.database.select().from(stockItems).where(filter);
    if (!item) throw new NotFoundError('Item do estoque');
    if (ingredientId) {
      const [ingredient] = await this.ingredients.execute({ companyId: tenantId, ingredientIds: [ingredientId] });
      if (!ingredient) throw new NotFoundError('Insumo da ficha técnica');
      const unit = stockUnitOf(item.unit);
      if (item.kind !== 'consumable' || !unit || !areUnitsCompatible(unit, ingredient.unit)) {
        throw new ValidationError(`Use um item consumível com unidade compatível com ${ingredient.unit}.`);
      }
    }
    try {
      const [updated] = await this.database.update(stockItems).set({ ingredientId }).where(filter).returning();
      if (!updated) throw new NotFoundError('Item do estoque');
      return updated;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ValidationError('Este insumo já está vinculado a outro item do estoque.');
      throw error;
    }
  }

  async getLevels({ companyId, ingredientIds }: Parameters<StockLevelPort['getLevels']>[0]) {
    if (!ingredientIds.length) return [];
    const links = await this.database.select().from(stockItems).where(and(eq(stockItems.tenantId, companyId), inArray(stockItems.ingredientId, ingredientIds)));
    if (!links.length) return [];
    const [ingredients, balances] = await Promise.all([
      this.ingredients.execute({ companyId, ingredientIds }), stockBalances(this.database, companyId),
    ]);
    const depot = new Map(balances.filter((row) => row.resourceId === null).map((row) => [row.itemId, row.quantity]));
    return links.flatMap((item) => {
      const ingredient = ingredients.find((entry) => entry.id === item.ingredientId);
      const unit = stockUnitOf(item.unit);
      if (!ingredient || !unit) return [];
      const converted = convertQuantity({ quantity: rational(BigInt(depot.get(item.id) ?? 0), STOCK_MULTIPLIER), from: unit, to: ingredient.unit });
      return converted ? [{ ingredientId: ingredient.id, quantity: formatDecimal(converted, 4, ROUNDING.DOWN) }] : [];
    });
  }

  // The caller locks the order first and commits the prepared marker with these movements.
  async debitOrder(executor: DatabaseExecutor, params: { tenantId: string; actorId: string; orderId: string; orderCode: string }): Promise<void> {
    const { tenantId, actorId, orderId, orderCode } = params;
    const rows = await executor.select({ productId: advanceOrderItems.menuItemId, quantity: advanceOrderItems.quantity }).from(advanceOrderItems)
      .where(eq(advanceOrderItems.orderId, orderId));
    const items = rows.flatMap((row) => row.productId === null ? [] : [{ productId: row.productId, quantity: row.quantity.toFixed(4) }]);
    if (!items.length) return;
    const recipes = createRecipeModule({ db: executor }).useCases.lookupRecipes;
    const snapshot = await recipes.execute({ companyId: tenantId, productIds: [...new Set(items.map((item) => item.productId))] });
    const { needs, skippedIngredientIds } = calculateIngredientNeedsExact({ items, ...snapshot });
    const ids = [...new Set([...needs.map((need) => need.ingredientId), ...skippedIngredientIds])];
    if (!ids.length) return;

    const links = await executor.select().from(stockItems).where(and(eq(stockItems.tenantId, tenantId), inArray(stockItems.ingredientId, ids)))
      .orderBy(stockItems.id).for('update');
    const movements: typeof stockMovements.$inferInsert[] = [];
    for (const item of links) {
      if (item.ingredientId && skippedIngredientIds.includes(item.ingredientId)) {
        throw new ValidationError(`Revise as fichas técnicas que usam ${item.name} antes de confirmar o preparo.`);
      }
      const need = needs.find((entry) => entry.ingredientId === item.ingredientId);
      if (!need) continue;
      const unit = stockUnitOf(item.unit);
      const converted = unit ? convertQuantity({ quantity: need.quantity, from: need.unit, to: unit }) : undefined;
      if (!converted) throw new ValidationError(`Revise a unidade do insumo vinculado a ${item.name}.`);
      const rounded = roundToScale(converted, STOCK_SCALE, ROUNDING.UP);
      const scaled = rounded.numerator * STOCK_MULTIPLIER / rounded.denominator;
      if (scaled > MAX_MOVEMENT) throw new ValidationError(`A quantidade de ${item.name} excede o limite de uma movimentação.`);
      if (scaled <= 0n) continue;
      const quantity = Number(scaled);
      await requireBalance(executor, tenantId, item.id, null, quantity, item.name);
      movements.push({ tenantId, actorId, orderId, itemId: item.id, kind: 'consumption', quantity, note: `Preparo do pedido ${orderCode}` });
    }
    if (movements.length) await executor.insert(stockMovements).values(movements);
  }
}
