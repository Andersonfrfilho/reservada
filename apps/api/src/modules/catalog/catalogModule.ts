// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { Product, Section } from '@adatechnology/catalog-contracts';
import { createCatalogModule, type CatalogModule } from '@adatechnology/catalog-module';

import type { Database } from '@/infra/database/connection';
import { BUSINESS_TIME_ZONE } from '@/shared/time/dates';

// Three catalogs per tenant: the restaurant menu (sections = categories), the packages (sections = lodging/event) and the optional extras (sections = the company's own groups).
export const CATALOG_NAME = { MENU: 'Cardápio', PACKAGES: 'Pacotes', ADDONS: 'Opcionais' } as const;
export const PACKAGE_SECTION = { lodging: 'Hospedagem', event: 'Eventos' } as const;
const PAGE_SIZE = 100;

export function createReservadaCatalogModule(database: Database): CatalogModule {
  return createCatalogModule({ db: database, config: { currency: 'BRL', locale: 'pt-BR', defaultTimeZone: BUSINESS_TIME_ZONE } });
}

// Finds (or creates) the named catalog and its sections; the ids stay stable, so the bot and the panel agree.
export class CatalogDirectory {
  constructor(private readonly catalog: CatalogModule) {}

  async catalogId(params: { readonly tenantId: string; readonly name: string }): Promise<string> {
    const page = await this.catalog.useCases.listCatalogs.execute({ companyId: params.tenantId, page: 1, pageSize: PAGE_SIZE });
    const found = page.data.find((item) => item.name === params.name);
    if (found) return found.id;
    return (await this.catalog.useCases.createCatalog.execute({ companyId: params.tenantId, name: params.name })).id;
  }

  async sectionId(params: { readonly tenantId: string; readonly catalogId: string; readonly name: string }): Promise<string> {
    const sections = await this.sections(params);
    const found = sections.find((section) => section.name === params.name);
    if (found) return found.id;
    const created = await this.catalog.useCases.createSection.execute({ companyId: params.tenantId, catalogId: params.catalogId, name: params.name });
    return created.id;
  }

  sections(params: { readonly tenantId: string; readonly catalogId: string }): Promise<readonly Section[]> {
    return this.catalog.useCases.listSections.execute({ companyId: params.tenantId, catalogId: params.catalogId });
  }

  // Admin projection (section ids and names); callers map to their own views, cost price never leaves the server.
  async products(params: { readonly tenantId: string; readonly catalogId: string }): Promise<Product[]> {
    const sections = new Map((await this.sections(params)).map((section) => [section.id, section.name]));
    const products: Product[] = [];
    for (let page = 1; ; page += 1) {
      const result = await this.catalog.useCases.listProducts.execute({
        companyId: params.tenantId, catalogId: params.catalogId, page, pageSize: PAGE_SIZE,
      });
      products.push(...result.data.map((product) => ({ ...product, sectionName: product.sectionName ?? sections.get(product.sectionId ?? '') ?? '' })));
      if (page >= result.totalPages) return products;
    }
  }
}

export function readAttribute(product: Product, key: string): string {
  const value = product.attributes?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
