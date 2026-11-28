// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { RecipesApi } from '@adatechnology/recipes-ui';

import { authorizedFetch } from '@/api/http';

const BASE_URL = '/v1/recipes';
const NOT_FOUND = 404;
const GENERIC_ERROR_MESSAGE = 'Algo deu errado. Tente de novo.';

type ErrorBody = { readonly error?: { readonly code?: string; readonly message?: string; readonly details?: Record<string, unknown> } };

// The SDK reads `code` and `details` off the error to say why (insumo em ficha, unidade sem conversão).
class RecipesRequestError extends Error {
  constructor(message: string, readonly code: string | undefined, readonly details: Record<string, unknown> | undefined, readonly status: number) {
    super(message);
  }
}

async function send(params: { readonly path: string; readonly init?: RequestInit }): Promise<Response> {
  const response = await authorizedFetch(`${BASE_URL}${params.path}`, params.init);
  if (response.ok) return response;
  const body = (await response.json().catch(() => undefined)) as ErrorBody | undefined;
  throw new RecipesRequestError(body?.error?.message ?? GENERIC_ERROR_MESSAGE, body?.error?.code, body?.error?.details, response.status);
}

// Every route wraps the use case result in `{ data }` (a list's result is `{ data, pagination }` inside it).
async function readData<TData>(response: Response): Promise<TData> {
  return ((await response.json()) as { data: TData }).data;
}

function jsonInit(params: { readonly method: string; readonly body?: unknown }): RequestInit {
  if (params.body === undefined) return { method: params.method };
  return { method: params.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params.body) };
}

function toQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}

function filterQuery(filters: { readonly search?: string | undefined; readonly units?: readonly string[] | undefined; readonly sort?: string | undefined; readonly order?: string | undefined }) {
  return { search: filters.search, unit: filters.units?.join(','), sort: filters.sort, order: filters.order };
}

// recipes-ui over the recipe-module routes mounted by the API (/v1/recipes/*), with the panel's bearer and session renewal.
export const recipesApi: RecipesApi = {
  listIngredients: async (params) => readData(await send({ path: `/ingredients${toQuery({ ...filterQuery(params), page: params.page, pageSize: params.pageSize })}` })),
  createIngredient: async (input) => readData(await send({ path: '/ingredients', init: jsonInit({ method: 'POST', body: input }) })),
  updateIngredient: async (id, input) => readData(await send({ path: `/ingredients/${id}`, init: jsonInit({ method: 'PATCH', body: input }) })),
  removeIngredient: async (id) => { await send({ path: `/ingredients/${id}`, init: jsonInit({ method: 'DELETE' }) }); },
  exportIngredients: async ({ filters, format }) => (await send({ path: `/ingredients/export${toQuery({ ...filterQuery(filters), format })}` })).blob(),
  getRecipe: async (productId, options) => {
    try {
      return await readData(await send({ path: `/recipes/${productId}${toQuery({ salePriceCents: options?.salePriceCents })}` }));
    } catch (error) {
      if (error instanceof RecipesRequestError && error.status === NOT_FOUND) return null;
      throw error;
    }
  },
  saveRecipe: async (productId, input, options) => readData(await send({ path: `/recipes/${productId}${toQuery({ salePriceCents: options?.salePriceCents })}`, init: jsonInit({ method: 'PUT', body: input }) })),
  removeRecipe: async (productId) => { await send({ path: `/recipes/${productId}`, init: jsonInit({ method: 'DELETE' }) }); },
  buildShoppingList: async (items) => readData(await send({ path: '/shopping-lists', init: jsonInit({ method: 'POST', body: { items } }) })),
  exportShoppingList: async (items, format) => (await send({ path: '/shopping-lists/export', init: jsonInit({ method: 'POST', body: { items, format } }) })).blob(),
};

export type DishCost = { readonly productId: string; readonly totalCostCents: number; readonly costPerPortionCents: number; readonly marginBasisPoints: number | null };

// Cost and margin of many dishes in one call (the dishes without a recipe are simply absent).
export async function fetchDishCosts(products: readonly { readonly productId: string; readonly salePriceCents: number | undefined }[]): Promise<readonly DishCost[]> {
  if (products.length === 0) return [];
  const body = { products: products.map((product) => ({ productId: product.productId, ...(product.salePriceCents === undefined ? {} : { salePriceCents: product.salePriceCents }) })) };
  const result = await readData<{ readonly costs: readonly DishCost[] }>(await send({ path: '/recipe-costs', init: jsonInit({ method: 'POST', body }) }));
  return result.costs;
}
