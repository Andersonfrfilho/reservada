// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createCatalogModuleProductsApi, type ProductsApi, type Section } from '@adatechnology/products-ui';

import { authorizedFetch, request } from '@/api/http';

// products-ui over the catalog-module routes mounted by the API (/v1/products, /v1/catalogs, /v1/sections); only the
// photo upload is the Reservada's own (/v1/catalog/images, bytes in Postgres; no bucket needed).
const moduleProductsApi = createCatalogModuleProductsApi({ baseUrl: '/v1', fetch: authorizedFetch });

// The module's contract only accepts absolute image URLs, while uploads and imported photos are served from our own
// relative paths: without this the save is rejected (400) and the photo never reaches the product.
function withAbsoluteImageUrl<TInput extends { readonly imageUrl?: string | undefined }>(input: TInput): TInput {
  if (input.imageUrl === undefined || !input.imageUrl.startsWith('/')) return input;
  return { ...input, imageUrl: `${window.location.origin}${input.imageUrl}` };
}

export const productsApi: ProductsApi = {
  ...moduleProductsApi,
  createProduct: (input) => moduleProductsApi.createProduct(withAbsoluteImageUrl(input)),
  updateProduct: (productId, input) => moduleProductsApi.updateProduct(productId, withAbsoluteImageUrl(input)),
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ url: string; key: string }>('/catalog/images', { method: 'POST', formData });
  },
};

export function listSections(): Promise<readonly Section[]> {
  return request<readonly Section[]>('/sections');
}
