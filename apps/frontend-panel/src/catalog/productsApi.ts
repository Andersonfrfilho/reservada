// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createCatalogModuleProductsApi, type ProductsApi, type Section } from '@adatechnology/products-ui';

import { authorizedFetch, request } from '@/api/http';

// products-ui over the catalog-module routes mounted by the API (/v1/products, /v1/catalogs, /v1/sections); only the
// photo upload is the Reservada's own (/v1/catalog/images, bytes in Postgres; no bucket needed).
export const productsApi: ProductsApi = {
  ...createCatalogModuleProductsApi({ baseUrl: '/v1', fetch: authorizedFetch }),
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ url: string; key: string }>('/catalog/images', { method: 'POST', formData });
  },
};

export function listSections(): Promise<readonly Section[]> {
  return request<readonly Section[]>('/sections');
}
