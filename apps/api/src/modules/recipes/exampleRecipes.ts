// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import type { Database } from '@/infra/database/connection';

import { createBareRecipeModule } from './recipesModule';

type ExampleLine = { readonly ingredient: string; readonly quantity: string; readonly unit: 'g' | 'ml' | 'un' };

const EXAMPLE_INGREDIENTS = [
  { name: 'Café em pó', unit: 'kg', costPerUnit: '48' },
  { name: 'Leite integral', unit: 'l', costPerUnit: '5.2' },
  { name: 'Canela em pó', unit: 'kg', costPerUnit: '90' },
  { name: 'Açúcar', unit: 'kg', costPerUnit: '5' },
] as const;

const EXAMPLE_RECIPES: readonly { readonly dish: string; readonly yieldPortions: string; readonly lines: readonly ExampleLine[] }[] = [
  { dish: 'Café Coado', yieldPortions: '10', lines: [{ ingredient: 'Café em pó', quantity: '100', unit: 'g' }, { ingredient: 'Açúcar', quantity: '50', unit: 'g' }] },
  { dish: 'Cappuccino', yieldPortions: '1', lines: [{ ingredient: 'Café em pó', quantity: '10', unit: 'g' }, { ingredient: 'Leite integral', quantity: '150', unit: 'ml' }, { ingredient: 'Canela em pó', quantity: '1', unit: 'g' }] },
];

// Fictional ingredients and two recipes of the demo company, written through the module's use cases; running it again changes nothing.
export async function seedExampleRecipes(params: { readonly database: Database; readonly tenantId: string }): Promise<void> {
  const recipes = createBareRecipeModule(params.database);
  const companyId = params.tenantId;
  const existing = await recipes.useCases.listIngredients.execute({ companyId, query: { page: 1, pageSize: 100, sort: 'name', order: 'asc' } });
  const idByName = new Map(existing.data.map((ingredient) => [ingredient.name, ingredient.id]));
  for (const ingredient of EXAMPLE_INGREDIENTS) {
    if (idByName.has(ingredient.name)) continue;
    // eslint-disable-next-line no-await-in-loop -- few rows, one by one keeps the order stable
    const created = await recipes.useCases.createIngredient.execute({ companyId, input: { ...ingredient, supplier: null, notes: null } });
    idByName.set(created.name, created.id);
  }
  const dishes = await new MenuItemsService(createReservadaCatalogModule(params.database)).list({ tenantId: companyId });
  for (const recipe of EXAMPLE_RECIPES) {
    const dish = dishes.find((item) => item.name === recipe.dish);
    if (!dish) continue;
    // eslint-disable-next-line no-await-in-loop -- see above
    const has = await recipes.useCases.getRecipe.execute({ companyId, productId: dish.id }).then(() => true, () => false);
    if (has) continue;
    const lines = recipe.lines.map((line) => ({ ingredientId: idByName.get(line.ingredient) ?? '', quantity: line.quantity, unit: line.unit, notes: null }));
    // eslint-disable-next-line no-await-in-loop -- see above
    await recipes.useCases.saveRecipe.execute({ companyId, productId: dish.id, input: { yieldPortions: recipe.yieldPortions, preparationTimeMinutes: null, instructions: '', lines } });
  }
}
