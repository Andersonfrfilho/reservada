// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Catalog, PaginatedResponse, Product, ProductsApi, Section } from '@adatechnology/products-ui';

import { ApiError, request, requestRaw } from '@/api/http';

type Envelope<TValue> = { readonly data: TValue };

// Single resources may come wrapped in `{ data }`; paginated lists come as they are.
async function single<TValue>(path: string, options: Parameters<typeof requestRaw>[1] = {}): Promise<TValue> {
  const body = await requestRaw<TValue | Envelope<TValue>>(path, options);
  return body && typeof body === 'object' && 'data' in body && !('total' in body) ? (body as Envelope<TValue>).data : (body as TValue);
}

const id = (value: string): string => encodeURIComponent(value);

type ModulePage<TItem> = { readonly data: readonly TItem[]; readonly pagination: { readonly total: number; readonly page: number; readonly perPage: number } };

// module-http answers `{ data, pagination }`; products-ui reads `{ data, total, page, pageSize, totalPages }`.
async function page<TItem>(path: string, query: Record<string, string | number | undefined>): Promise<PaginatedResponse<TItem>> {
  const body = await requestRaw<ModulePage<TItem>>(path, { query });
  const { total, page: current, perPage } = body.pagination;
  return { data: body.data, total, page: current, pageSize: perPage, totalPages: Math.max(1, Math.ceil(total / Math.max(1, perPage))) };
}

// The product list carries only `catalogId`; the screen shows `catalogName`.
async function withCatalogNames(products: PaginatedResponse<Product>): Promise<PaginatedResponse<Product>> {
  const catalogs = await page<Catalog>('/catalogs', { page: 1 });
  const names = new Map(catalogs.data.map((catalog) => [catalog.id, catalog.name]));
  return { ...products, data: products.data.map((product) => ({ ...product, catalogName: product.catalogName ?? names.get(product.catalogId ?? '') ?? '' })) };
}

// products-ui over the catalog-module routes mounted by the API (/v1/products, /v1/catalogs, /v1/sections) and the
// Reservada photo store (/v1/catalog/images, bytes in Postgres; no bucket needed).
export const productsApi: ProductsApi = {
  listProducts: async (params) => withCatalogNames(await page<Product>('/products', {
    page: params?.page ?? 1, search: params?.search, catalogId: params?.catalogId, active: params?.active === undefined ? undefined : String(params.active),
  })),
  getProduct: (productId) => single<Product>(`/products/${id(productId)}`),
  createProduct: (data) => single<Product>('/products', { method: 'POST', body: data }),
  updateProduct: (productId, data) => single<Product>(`/products/${id(productId)}`, { method: 'PUT', body: data }),
  deleteProduct: async (productId) => { await requestRaw(`/products/${id(productId)}`, { method: 'DELETE' }); },
  listCatalogs: (params) => page<Catalog>('/catalogs', { page: params?.page ?? 1, search: params?.search }),
  getCatalog: async (catalogId) => {
    const catalogs = await page<Catalog>('/catalogs', { page: 1 });
    const found = catalogs.data.find((catalog) => catalog.id === catalogId);
    if (!found) throw new ApiError(404, { code: 'NOT_FOUND', message: 'Catálogo não encontrado' });
    return found;
  },
  createCatalog: (data) => single<Catalog>('/catalogs', { method: 'POST', body: data }),
  updateCatalog: (catalogId, data) => single<Catalog>(`/catalogs/${id(catalogId)}`, { method: 'PUT', body: data }),
  deleteCatalog: async (catalogId) => { await requestRaw(`/catalogs/${id(catalogId)}`, { method: 'DELETE' }); },
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ url: string; key: string }>('/catalog/images', { method: 'POST', formData });
  },
  bulkImportProducts: () => Promise.reject(new ApiError(501, { code: 'NOT_AVAILABLE', message: 'Importação por planilha ainda não está ligada.' })),
};

export async function listSections(): Promise<readonly Section[]> {
  return single<readonly Section[]>('/sections');
}
